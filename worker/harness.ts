// The handler as the Node tests drive it: over a recording upstream fetch, the stand in
// cache and rate limits, and a clock the test moves. The handler's waits advance that
// clock at once rather than taking real time, each wait is recorded, and a test may run
// its own step during each wait.

import { createEgress } from './egress';
import { FakeCache, fakeApiEnv, LateWork } from './fakes';
import { createHandler } from './handler';

// 2026-11-28 in UTC, inside Buddhist year 2569.
export const NOW_MS = Date.UTC(2026, 10, 28, 12);
export const SITE = 'https://kcp.cecs.sh';
const OWN_CLIENT = { 'KCP-Client': 'web-1', 'Sec-Fetch-Site': 'same-origin' };

export const SUBJECT_QUERY =
  '?mode=by_subject_id&selected_year=2569&selected_semester=1' +
  '&search_all_faculty=true&search_all_department=true' +
  '&search_all_curriculum=true&search_all_class_year=true' +
  '&selected_subject_id=90641007';
export const OWNER_QUERY =
  '?mode=by_subject_owner_id&selected_year=2569&selected_semester=1' +
  '&selected_faculty=01&search_all_faculty=false&selected_subject_owner_id=32';

export type Answer = (request: Request) => Response | Promise<Response>;

/** An upstream fetch that records each request the egress sends and answers it. */
export function recordingFetch(answer: Answer): {
  fetch: typeof fetch;
  sent: Request[];
} {
  const sent: Request[] = [];
  return {
    sent,
    fetch: (input) => {
      if (!(input instanceof Request)) {
        return Promise.reject(new Error('the egress sends a Request'));
      }
      sent.push(input);
      return Promise.resolve(answer(input));
    },
  };
}

/** The handler over the given upstream fetch, with its stand ins and clock. */
export function createHarness(
  inner: typeof fetch,
  options: { mode?: unknown; onWait?: () => Promise<void> } = {},
) {
  const cache = new FakeCache();
  const late = new LateWork();
  const clock = { now: NOW_MS };
  const now = () => clock.now;
  const env = fakeApiEnv(now, options.mode);
  const waits: number[] = [];
  const run = createHandler({
    egress: createEgress(inner, now),
    now,
    sleep: async (ms) => {
      waits.push(ms);
      clock.now += ms;
      await options.onWait?.();
    },
  });
  const handler = (request: Request) =>
    run(request, { env, cache, waitUntil: late.waitUntil });
  return { handler, cache, late, clock, env, waits };
}

/** A request from the web app, with the client header and same origin metadata. */
export function apiRequest(
  path: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  } = {},
): Request {
  return new Request(`${SITE}${path}`, {
    method: init.method ?? 'GET',
    headers: { ...OWN_CLIENT, ...init.headers },
    ...(init.signal === undefined ? {} : { signal: init.signal }),
  });
}
