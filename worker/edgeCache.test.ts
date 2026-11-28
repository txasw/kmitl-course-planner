import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cacheKeyOf,
  defaultCache,
  freshEntry,
  negativeKeyOf,
  servedCopy,
  storeEntry,
} from './edgeCache';
import { FakeCache } from './fakes';

const NOW_MS = Date.UTC(2026, 10, 28, 12);
const EDGE = 'https://kcp.cecs.sh/__edge-cache/v1';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the cache keys', () => {
  it('builds a key from the route path and the sorted query only', () => {
    expect(cacheKeyOf('/api/ref/subject-owner', '')).toBe(
      `${EDGE}/ref/subject-owner`,
    );
    expect(cacheKeyOf('/api/teach-table', 'mode=by_subject_id&b=2')).toBe(
      `${EDGE}/teach-table?mode=by_subject_id&b=2`,
    );
  });

  it('keeps negative entries apart from every copy', () => {
    expect(negativeKeyOf(`${EDGE}/ref/faculty`)).toBe(
      `${EDGE}/negative/ref/faculty`,
    );
    expect(negativeKeyOf(`${EDGE}/teach-table?a=1`)).toBe(
      `${EDGE}/negative/teach-table?a=1`,
    );
  });
});

describe('an entry', () => {
  it('is fresh for its time to live and gone after it', async () => {
    const cache = new FakeCache();
    await storeEntry(cache, 'https://k.test/a', '[]', 15, NOW_MS);
    const fresh = await freshEntry(cache, 'https://k.test/a', NOW_MS + 14_000);
    expect(fresh?.remainingMs).toBe(1000);
    expect(await fresh?.response.text()).toBe('[]');
    expect(
      await freshEntry(cache, 'https://k.test/a', NOW_MS + 15_000),
    ).toBeNull();
  });

  it('is not fresh without the time it was written', async () => {
    const cache = new FakeCache();
    await cache.put(
      'https://k.test/a',
      new Response('[]', {
        headers: { 'Cache-Control': 'public, max-age=60' },
      }),
    );
    expect(await freshEntry(cache, 'https://k.test/a', NOW_MS)).toBeNull();
  });

  it('is served with the API headers and none of the stored ones', async () => {
    const cache = new FakeCache();
    await storeEntry(cache, 'https://k.test/a', '[1]', 60, NOW_MS);
    const fresh = await freshEntry(cache, 'https://k.test/a', NOW_MS);
    if (fresh === null) throw new Error('no entry');
    const served = servedCopy(fresh.response);
    expect(served.headers.get('Cache-Control')).toBe('no-store');
    expect(served.headers.has('KCP-Fetched-At')).toBe(false);
    expect(await served.text()).toBe('[1]');
  });
});

describe('the default cache', () => {
  it('reads the runtime default cache', async () => {
    const cache = new FakeCache();
    vi.stubGlobal('caches', { default: cache });
    await defaultCache().put('https://k.test/a', new Response('x'));
    expect(cache.stored.has('https://k.test/a')).toBe(true);
  });

  it('throws when the runtime has none', () => {
    vi.stubGlobal('caches', {});
    expect(() => defaultCache()).toThrow();
  });
});
