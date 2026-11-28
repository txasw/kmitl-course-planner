// Stand ins for the runtime services the handler uses, for the Worker tests that run in
// Node. The cache keeps a copy of each stored answer by key, as the runtime cache does,
// and leaves freshness to the handler, which reads the time each entry was written. The
// late work list collects what the handler hands to the runtime's wait for late work, so
// a test can run it to the end or leave it pending. The rate limits count calls per key
// in fixed windows of the test's clock.

import type { EdgeCache } from './edgeCache';
import type { ApiEnv, RateLimit } from './env';

interface StoredEntry {
  readonly body: ArrayBuffer;
  readonly headers: Headers;
}

export class FakeCache implements EdgeCache {
  readonly stored = new Map<string, StoredEntry>();

  // Each read builds a new answer, as the runtime cache does, rather than a clone,
  // whose cancel would wait for the stored original to be read.
  match(key: string): Promise<Response | undefined> {
    const entry = this.stored.get(key);
    return Promise.resolve(
      entry === undefined
        ? undefined
        : new Response(entry.body, { headers: entry.headers }),
    );
  }

  async put(key: string, response: Response): Promise<void> {
    const body = await response.arrayBuffer();
    this.stored.set(key, { body, headers: new Headers(response.headers) });
  }
}

export class LateWork {
  readonly pending: Promise<unknown>[] = [];

  readonly waitUntil = (promise: Promise<unknown>): void => {
    this.pending.push(promise);
  };

  async settle(): Promise<void> {
    await Promise.all(this.pending.splice(0));
  }
}

/** A rate limit binding over fixed windows of the injected clock, as the local one is. */
export class FakeRateLimit implements RateLimit {
  readonly keys: string[] = [];
  readonly #counts = new Map<string, number>();
  readonly #limit: number;
  readonly #periodMs: number;
  readonly #now: () => number;

  constructor(limit: number, periodSeconds: number, now: () => number) {
    this.#limit = limit;
    this.#periodMs = periodSeconds * 1000;
    this.#now = now;
  }

  limit({ key }: { key: string }): Promise<{ success: boolean }> {
    this.keys.push(key);
    const bucket = `${String(Math.floor(this.#now() / this.#periodMs))} ${key}`;
    const count = this.#counts.get(bucket) ?? 0;
    if (count >= this.#limit) {
      return Promise.resolve({ success: false });
    }
    this.#counts.set(bucket, count + 1);
    return Promise.resolve({ success: true });
  }
}

/** The /api environment with the four bindings at their configured limits. */
export function fakeApiEnv(
  now: () => number,
  mode?: unknown,
): ApiEnv & {
  UPSTREAM_CLIENT: FakeRateLimit;
  UPSTREAM_BUDGET: FakeRateLimit;
  UPSTREAM_KEY: FakeRateLimit;
  UPSTREAM_FAILURES: FakeRateLimit;
} {
  return {
    UPSTREAM_CLIENT: new FakeRateLimit(40, 60, now),
    UPSTREAM_BUDGET: new FakeRateLimit(120, 60, now),
    UPSTREAM_KEY: new FakeRateLimit(2, 10, now),
    UPSTREAM_FAILURES: new FakeRateLimit(10, 60, now),
    CLIENT_KEY_SALT: 'test-salt',
    ...(mode === undefined ? {} : { UPSTREAM_MODE: mode }),
  };
}
