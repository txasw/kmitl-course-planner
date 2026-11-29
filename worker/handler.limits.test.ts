import { describe, expect, it, vi } from 'vitest';
import faculty from '../tests/fixtures/faculty.capture.json?raw';
import { cacheKeyOf, storeEntry } from './edgeCache';
import {
  apiRequest,
  createHarness,
  NOW_MS,
  recordingFetch,
  type Answer,
} from './harness';
import { clientKeyOf } from './limits';

const FACULTY = '/api/ref/faculty';

function setup(
  answer: Answer = () => new Response('[]'),
  options: Parameters<typeof createHarness>[1] = {},
) {
  const recording = recordingFetch(answer);
  return { ...createHarness(recording.fetch, options), sent: recording.sent };
}

/** A distinct teach table search for each index, so each one is its own miss. */
function searchPath(index: number): string {
  const subject = String(90_640_000 + index);
  return (
    '/api/teach-table?mode=by_subject_id&selected_year=2569' +
    '&selected_semester=1&search_all_faculty=true&search_all_department=true' +
    '&search_all_curriculum=true&search_all_class_year=true' +
    `&selected_subject_id=${subject}`
  );
}

function fromAddress(path: string, address: string): Request {
  return apiRequest(path, { headers: { 'CF-Connecting-IP': address } });
}

async function bodyOf(response: Response): Promise<unknown> {
  return response.json();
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
 * Wait until the condition holds. The client key is a digest the runtime computes off
 * the main thread, so requests started together can reach the upstream in any order;
 * a test that needs an order starts the next request only once the condition shows the
 * earlier ones got there.
 */
async function until(condition: () => boolean): Promise<void> {
  while (!condition()) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe('the kill switch', () => {
  it.each<unknown>(['off', 'yes', '', 'ON', false, 0])(
    'answers every call unavailable when it reads %j',
    async (mode) => {
      const { handler, sent, cache } = setup(undefined, { mode });
      await storeEntry(cache, cacheKeyOf(FACULTY, ''), faculty, 86_400, NOW_MS);
      const response = await handler(apiRequest(FACULTY));
      expect(response.status).toBe(429);
      expect(response.headers.get('Retry-After')).toBe('60');
      expect(await bodyOf(response)).toEqual({ error: 'unavailable' });
      expect(sent).toHaveLength(0);
    },
  );

  it('still refuses a bad query first when it is off', async () => {
    const { handler } = setup(undefined, { mode: 'off' });
    expect((await handler(apiRequest(`${FACULTY}?x=1`))).status).toBe(400);
  });

  it('reaches the upstream when it reads on', async () => {
    const { handler, sent } = setup(() => new Response(faculty), {
      mode: 'on',
    });
    expect((await handler(apiRequest(FACULTY))).status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it('serves copies only in cache only mode', async () => {
    const { handler, sent, cache, env } = setup(undefined, {
      mode: 'cache-only',
    });
    await storeEntry(cache, cacheKeyOf(FACULTY, ''), faculty, 86_400, NOW_MS);
    const hit = await handler(apiRequest(FACULTY));
    expect(hit.status).toBe(200);
    expect(await hit.text()).toBe(faculty);
    const miss = await handler(apiRequest('/api/ref/department'));
    expect(miss.status).toBe(429);
    expect(miss.headers.get('Retry-After')).toBe('60');
    expect(await bodyOf(miss)).toEqual({ error: 'busy' });
    expect(sent).toHaveLength(0);
    expect(env.UPSTREAM_CLIENT.keys).toEqual([]);
  });
});

describe('the miss limits', () => {
  it('counts no hit against any limit', async () => {
    const { handler, env, late } = setup(() => new Response(faculty));
    await handler(apiRequest(FACULTY));
    await late.settle();
    await handler(apiRequest(FACULTY));
    expect(env.UPSTREAM_CLIENT.keys).toHaveLength(1);
    expect(env.UPSTREAM_BUDGET.keys).toHaveLength(1);
    expect(env.UPSTREAM_KEY.keys).toHaveLength(1);
  });

  it('counts a client by a salted hash, never by its address', async () => {
    const { handler, env } = setup();
    await handler(fromAddress(searchPath(0), '203.0.113.7'));
    expect(env.UPSTREAM_CLIENT.keys).toEqual([
      await clientKeyOf('test-salt', '203.0.113.7'),
    ]);
    expect(env.UPSTREAM_BUDGET.keys).toEqual(['upstream']);
    const counted = [
      env.UPSTREAM_CLIENT,
      env.UPSTREAM_BUDGET,
      env.UPSTREAM_KEY,
      env.UPSTREAM_FAILURES,
    ].flatMap((binding) => binding.keys);
    expect(counted.join(' ')).not.toContain('203.0.113.7');
  });

  it('answers a client past 40 misses a minute busy, and no other', async () => {
    const { handler, sent, env } = setup();
    for (let index = 0; index < 40; index += 1) {
      await handler(fromAddress(searchPath(index), '203.0.113.7'));
    }
    const over = await handler(fromAddress(searchPath(40), '203.0.113.7'));
    expect(over.status).toBe(429);
    expect(over.headers.get('Retry-After')).toBe('60');
    expect(await bodyOf(over)).toEqual({ error: 'busy' });
    expect(sent).toHaveLength(40);
    expect(env.UPSTREAM_BUDGET.keys).toHaveLength(40);
    const other = await handler(fromAddress(searchPath(41), '203.0.113.8'));
    expect(other.status).toBe(200);
  });

  it('counts every address of one IPv6 /64 as one client', async () => {
    const { handler, env } = setup();
    await handler(fromAddress(searchPath(0), '2001:db8:1:2::1'));
    await handler(fromAddress(searchPath(1), '2001:0db8:0001:0002:ffff::9'));
    await handler(fromAddress(searchPath(2), '2001:db8:1:3::1'));
    const [first, second, third] = env.UPSTREAM_CLIENT.keys;
    expect(first).toBe(second);
    expect(third).not.toBe(first);
  });

  it('answers past 120 misses a minute at the location busy', async () => {
    const { handler, sent } = setup();
    for (let index = 0; index < 120; index += 1) {
      const address = `198.51.100.${String(index % 100)}`;
      await handler(fromAddress(searchPath(index), address));
    }
    const over = await handler(fromAddress(searchPath(120), '192.0.2.1'));
    expect(over.status).toBe(429);
    expect(await bodyOf(over)).toEqual({ error: 'busy' });
    expect(sent).toHaveLength(120);
  });
});

describe('a miss over the per search limit', () => {
  it('reads the cache until another request keeps the copy', async () => {
    const held = gate();
    const recording = recordingFetch(async () => {
      await held.opened;
      return new Response(faculty);
    });
    const fetching: Promise<Response>[] = [];
    // On its second wait the follower lets both upstream fetches finish and their
    // copies be kept, so its next cache read finds one.
    const harness = createHarness(recording.fetch, {
      onWait: async () => {
        if (harness.waits.length === 2) {
          held.open();
          await Promise.all(fetching);
          await harness.late.settle();
        }
      },
    });
    fetching.push(
      harness.handler(apiRequest(FACULTY)),
      harness.handler(apiRequest(FACULTY)),
    );
    await until(() => recording.sent.length === 2);
    const follower = await harness.handler(apiRequest(FACULTY));
    expect(follower.status).toBe(200);
    expect(await follower.text()).toBe(faculty);
    expect(harness.waits).toEqual([300, 1000]);
    expect(recording.sent).toHaveLength(2);
  });

  it('answers busy once the route timeout has passed', async () => {
    const held = gate();
    const { handler, sent, waits } = setup(async () => {
      await held.opened;
      return new Response('[]');
    });
    const path = searchPath(0);
    const pending = [handler(apiRequest(path)), handler(apiRequest(path))];
    await until(() => sent.length === 2);
    const follower = await handler(apiRequest(path));
    expect(follower.status).toBe(429);
    expect(follower.headers.get('Retry-After')).toBe('10');
    expect(await bodyOf(follower)).toEqual({ error: 'busy' });
    expect(waits).toEqual([
      300, 1000, 2000, 4000, 4000, 4000, 4000, 4000, 4000, 4000, 4000, 4000,
      3700,
    ]);
    expect(waits.reduce((sum, wait) => sum + wait, 0)).toBe(43_000);
    held.open();
    await Promise.all(pending);
    expect(sent).toHaveLength(2);
  });
});

describe('a miss waiting on a fetch that fails', () => {
  /** Two misses that reach the upstream and a third that waits for their copy. */
  async function follow(answer: () => Response) {
    const held = gate();
    const recording = recordingFetch(async () => {
      await held.opened;
      return answer();
    });
    const fetching: Promise<Response>[] = [];
    // On its first wait the follower lets both upstream fetches fail and answer.
    const harness = createHarness(recording.fetch, {
      onWait: async () => {
        if (harness.waits.length === 1) {
          held.open();
          await Promise.all(fetching);
        }
      },
    });
    const path = searchPath(0);
    fetching.push(
      harness.handler(apiRequest(path)),
      harness.handler(apiRequest(path)),
    );
    await until(() => recording.sent.length === 2);
    const follower = await harness.handler(apiRequest(path));
    return { follower, waits: harness.waits, sent: recording.sent };
  }

  it('answers unavailable at its next read once the failure is remembered', async () => {
    const { follower, waits, sent } = await follow(
      () => new Response('', { status: 500 }),
    );
    expect(follower.status).toBe(429);
    expect(follower.headers.get('Retry-After')).toBe('15');
    expect(await bodyOf(follower)).toEqual({ error: 'unavailable' });
    expect(waits).toEqual([300]);
    expect(sent).toHaveLength(2);
  });

  it('answers the breaker wait once an upstream 429 has opened it', async () => {
    const { follower, waits } = await follow(
      () =>
        new Response('', { status: 429, headers: { 'Retry-After': '120' } }),
    );
    expect(follower.status).toBe(429);
    expect(follower.headers.get('Retry-After')).toBe('120');
    expect(await bodyOf(follower)).toEqual({ error: 'unavailable' });
    expect(waits).toEqual([300]);
  });
});

describe('the breaker', () => {
  it.each([
    ['a 429', 429, '120', 429],
    ['a 503', 503, '120', 502],
  ])(
    'opens at once on %s for the wait it asked',
    async (_name, status, asked, answered) => {
      const { handler, sent, clock } = setup(
        () => new Response('', { status, headers: { 'Retry-After': asked } }),
      );
      expect((await handler(apiRequest(FACULTY))).status).toBe(answered);
      const open = await handler(apiRequest('/api/ref/department'));
      expect(open.status).toBe(429);
      expect(open.headers.get('Retry-After')).toBe('120');
      expect(await bodyOf(open)).toEqual({ error: 'unavailable' });
      expect(sent).toHaveLength(1);
      clock.now += 120_000;
      await handler(apiRequest('/api/ref/department'));
      expect(sent).toHaveLength(2);
    },
  );

  it('opens for a minute past 10 counted failures, on several searches', async () => {
    const { handler, sent, env, clock } = setup(
      () => new Response('', { status: 500 }),
    );
    for (let index = 0; index < 11; index += 1) {
      expect((await handler(apiRequest(searchPath(index)))).status).toBe(502);
    }
    expect(env.UPSTREAM_FAILURES.keys).toHaveLength(11);
    const open = await handler(apiRequest(searchPath(11)));
    expect(open.status).toBe(429);
    expect(open.headers.get('Retry-After')).toBe('60');
    expect(sent).toHaveLength(11);
    clock.now += 60_000;
    await handler(apiRequest(searchPath(12)));
    expect(sent).toHaveLength(12);
  });

  it('stays closed at 10 counted failures', async () => {
    const { handler, sent } = setup(() => new Response('', { status: 500 }));
    for (let index = 0; index < 10; index += 1) {
      await handler(apiRequest(searchPath(index)));
    }
    await handler(apiRequest(searchPath(10)));
    expect(sent).toHaveLength(11);
  });

  it('still serves a copy while it is open', async () => {
    const { handler, cache } = setup(() => new Response('', { status: 429 }));
    await storeEntry(cache, cacheKeyOf(FACULTY, ''), faculty, 86_400, NOW_MS);
    await handler(apiRequest('/api/ref/department'));
    expect((await handler(apiRequest(FACULTY))).status).toBe(200);
  });

  it.each<[string, Answer]>([
    ['a 500', () => new Response('', { status: 500 })],
    [
      'a network error',
      () => {
        throw new TypeError('fetch failed');
      },
    ],
  ])('counts %s', async (_name, answer) => {
    const { handler, env } = setup(answer);
    await handler(apiRequest(FACULTY));
    expect(env.UPSTREAM_FAILURES.keys).toEqual(['failures']);
  });

  it('counts an upstream timeout', async () => {
    const timer = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(timer.signal);
    try {
      const { handler, env } = setup((request) => {
        const failed = new Promise<Response>((_resolve, reject) => {
          request.signal.addEventListener('abort', () => {
            reject(new Error('the wait ran out'));
          });
        });
        timer.abort();
        return failed;
      });
      expect((await handler(apiRequest(FACULTY))).status).toBe(429);
      expect(env.UPSTREAM_FAILURES.keys).toEqual(['failures']);
    } finally {
      timeout.mockRestore();
    }
  });

  it.each<[string, Answer]>([
    ['a failed check', () => new Response('[{"FACULTY_ID":1}]')],
    ['a redirect', () => new Response('', { status: 302 })],
    ['another 4xx', () => new Response('', { status: 404 })],
    ['a 400 without a field error', () => new Response('', { status: 400 })],
    ['an upstream 429', () => new Response('', { status: 429 })],
  ])('never counts %s', async (_name, answer) => {
    const { handler, env } = setup(answer);
    await handler(apiRequest(FACULTY));
    expect(env.UPSTREAM_FAILURES.keys).toEqual([]);
  });

  it('counts one search once while its failure is remembered', async () => {
    const held = gate();
    let calls = 0;
    const { handler, env } = setup(async () => {
      calls += 1;
      if (calls === 2) {
        await held.opened;
      }
      return new Response('', { status: 500 });
    });
    const first = handler(apiRequest(FACULTY));
    const second = handler(apiRequest(FACULTY));
    // Either request can reach the upstream second and be held, so the one that fails
    // first is whichever answers first.
    await until(() => calls === 2);
    expect((await Promise.race([first, second])).status).toBe(502);
    held.open();
    expect((await first).status).toBe(502);
    expect((await second).status).toBe(502);
    expect(env.UPSTREAM_FAILURES.keys).toHaveLength(1);
  });
});
