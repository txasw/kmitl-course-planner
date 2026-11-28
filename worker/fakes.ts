// Stand ins for the runtime services the handler uses, for the Worker tests that run in
// Node. The cache keeps a copy of each stored answer by key, as the runtime cache does,
// and leaves freshness to the handler, which reads the time each entry was written. The
// late work list collects what the handler hands to the runtime's wait for late work, so
// a test can run it to the end or leave it pending.

import type { EdgeCache } from './edgeCache';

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
