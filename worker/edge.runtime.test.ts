// The handler in workerd, over the data centre cache and the local rate limit bindings
// of worker/wrangler.test.jsonc. Every upstream fetch is a stub, and the test project's
// outbound service refuses anything that would leave the runtime. The local bindings
// count in windows aligned to the wall clock, so a test that relies on one window
// starts early in it. What these tests show is how the local binding behaves, not a
// bound on production, where the bindings are approximate and local to each location.

import {
  createExecutionContext,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import faculty from '../tests/fixtures/faculty.capture.json?raw';
import { cacheKeyOf, defaultCache, negativeKeyOf } from './edgeCache';
import { createEgress } from './egress';
import { readApiEnv } from './env';
import { createHandler, type HandlerDeps } from './handler';
import worker from './index';

const SITE = 'https://kcp.cecs.sh';
const OWN_CLIENT = { 'KCP-Client': 'web-1', 'Sec-Fetch-Site': 'same-origin' };

/** A teach table search of its own for each subject, so no two tests share a key. */
function searchQuery(subject: string): string {
  return (
    'mode=by_subject_id&search_all_class_year=true&search_all_curriculum=true' +
    '&search_all_department=true&search_all_faculty=true&selected_semester=1' +
    `&selected_subject_id=${subject}&selected_year=2569`
  );
}

function apiRequest(
  path: string,
  init: { address?: string; signal?: AbortSignal } = {},
): Request {
  return new Request(`${SITE}${path}`, {
    headers: {
      ...OWN_CLIENT,
      ...(init.address === undefined
        ? {}
        : { 'CF-Connecting-IP': init.address }),
    },
    ...(init.signal === undefined ? {} : { signal: init.signal }),
  });
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Wait for the next window when less than the margin is left in this one. */
async function earlyInWindow(periodSeconds: number, marginMs: number) {
  const periodMs = periodSeconds * 1000;
  const left = periodMs - (Date.now() % periodMs);
  if (left < marginMs) {
    await pause(left + 50);
  }
}

/** A promise held open until the test opens it, to hold an upstream answer back. */
function gate(): { opened: Promise<void>; open: () => void } {
  let open = (): void => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/**
 * A promise that resolves once the given number of upstream fetches have started, so a
 * test sends its next request only after the earlier ones passed every limit.
 */
function arrivals(count: number): { arrive: () => void; all: Promise<void> } {
  let arrived = 0;
  let done = (): void => undefined;
  const all = new Promise<void>((resolve) => {
    done = resolve;
  });
  return {
    all,
    arrive: () => {
      arrived += 1;
      if (arrived === count) {
        done();
      }
    },
  };
}

type Upstream = (request: Request) => Promise<Response>;

/** The handler over a stub upstream, with the runtime's cache and bindings. */
function runtimeHandler(
  upstream: Upstream,
  sleep: HandlerDeps['sleep'] = pause,
) {
  const sent: Request[] = [];
  const handler = createHandler({
    egress: createEgress((input) => {
      if (!(input instanceof Request)) {
        return Promise.reject(new Error('the egress sends a Request'));
      }
      sent.push(input);
      return upstream(input);
    }, Date.now),
    now: Date.now,
    sleep,
  });
  const run = async (request: Request): Promise<Response> => {
    const ctx = createExecutionContext();
    const response = await handler(request, {
      env: readApiEnv(env),
      cache: defaultCache(),
      waitUntil: (promise) => {
        ctx.waitUntil(promise);
      },
    });
    await waitOnExecutionContext(ctx);
    return response;
  };
  return { run, sent };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the Worker in workerd', () => {
  it('reads the four bindings and the salt from the test configuration', () => {
    const checked = readApiEnv(env);
    expect(checked.CLIENT_KEY_SALT).toBe('runtime-test-salt');
    expect(checked.UPSTREAM_MODE).toBeUndefined();
  });

  it('keeps a copy under the wait for late work and serves it next', async () => {
    const runtimeFetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(faculty)));
    const first = createExecutionContext();
    const response = await worker.fetch(
      apiRequest('/api/ref/faculty'),
      env,
      first,
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(faculty);
    await waitOnExecutionContext(first);
    const stored = await defaultCache().match(
      cacheKeyOf('/api/ref/faculty', ''),
    );
    expect(stored?.headers.get('Cache-Control')).toBe('public, max-age=86400');
    await stored?.body?.cancel();
    const second = createExecutionContext();
    const hit = await worker.fetch(apiRequest('/api/ref/faculty'), env, second);
    await waitOnExecutionContext(second);
    expect(await hit.text()).toBe(faculty);
    expect(hit.headers.has('KCP-Fetched-At')).toBe(false);
    expect(runtimeFetch).toHaveBeenCalledOnce();
  });

  it('lets a miss over the per search limit read the copy another request keeps', async () => {
    await earlyInWindow(10, 3000);
    const held = gate();
    const leaders = arrivals(2);
    const waits: number[] = [];
    const { run, sent } = runtimeHandler(
      async () => {
        leaders.arrive();
        await held.opened;
        return new Response('[]');
      },
      async (ms) => {
        waits.push(ms);
        if (waits.length === 2) {
          held.open();
        }
        await pause(50);
      },
    );
    const path = `/api/teach-table?${searchQuery('90649000')}`;
    const fetching = [run(apiRequest(path)), run(apiRequest(path))];
    // The two misses within the limit have reached the upstream before the third.
    await leaders.all;
    const follower = await run(apiRequest(path));
    expect(follower.status).toBe(200);
    expect(await follower.text()).toBe('[]');
    expect(waits.length).toBeGreaterThanOrEqual(2);
    await Promise.all(fetching);
    expect(sent).toHaveLength(2);
  });

  it('answers busy to a follower whose wait passes the route timeout', async () => {
    await earlyInWindow(10, 3000);
    const held = gate();
    const leaders = arrivals(2);
    const waits: number[] = [];
    const { run, sent } = runtimeHandler(
      async () => {
        leaders.arrive();
        await held.opened;
        return new Response('[]');
      },
      (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    );
    const path = `/api/teach-table?${searchQuery('90649001')}`;
    const fetching = [run(apiRequest(path)), run(apiRequest(path))];
    await leaders.all;
    const follower = await run(apiRequest(path));
    expect(follower.status).toBe(429);
    expect(follower.headers.get('Retry-After')).toBe('10');
    expect(await follower.json()).toEqual({ error: 'busy' });
    expect(waits.reduce((sum, wait) => sum + wait, 0)).toBe(43_000);
    held.open();
    await Promise.all(fetching);
    expect(sent).toHaveLength(2);
  });

  it('keeps nothing when the client goes away, and serves the next request', async () => {
    const client = new AbortController();
    const path = `/api/teach-table?${searchQuery('90649002')}`;
    const away = runtimeHandler(async (request) => {
      client.abort();
      if (!request.signal.aborted) {
        await new Promise((resolve) => {
          request.signal.addEventListener('abort', resolve);
        });
      }
      throw new Error('the client went away');
    });
    await away.run(apiRequest(path, { signal: client.signal }));
    const cache = defaultCache();
    const key = cacheKeyOf('/api/teach-table', searchQuery('90649002'));
    expect(await cache.match(key)).toBeUndefined();
    expect(await cache.match(negativeKeyOf(key))).toBeUndefined();
    const next = runtimeHandler(() => Promise.resolve(new Response('[]')));
    const response = await next.run(apiRequest(path));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('[]');
  });

  it('answers a client past 40 misses a minute busy', async () => {
    await earlyInWindow(60, 10_000);
    const { run, sent } = runtimeHandler(() =>
      Promise.resolve(new Response('[]')),
    );
    for (let index = 0; index < 40; index += 1) {
      const path = `/api/teach-table?${searchQuery(String(90_648_000 + index))}`;
      const response = await run(apiRequest(path, { address: '203.0.113.9' }));
      expect(response.status).toBe(200);
    }
    const over = await run(
      apiRequest(`/api/teach-table?${searchQuery('90648040')}`, {
        address: '203.0.113.9',
      }),
    );
    expect(over.status).toBe(429);
    expect(over.headers.get('Retry-After')).toBe('60');
    expect(await over.json()).toEqual({ error: 'busy' });
    expect(sent).toHaveLength(40);
  }, 30_000);
});
