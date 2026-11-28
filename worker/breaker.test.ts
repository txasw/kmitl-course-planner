import { describe, expect, it } from 'vitest';
import { askedWaitSeconds, breakerOpenSeconds, openBreaker } from './breaker';
import { FakeCache } from './fakes';

const NOW_MS = Date.UTC(2026, 10, 28, 12);

describe('askedWaitSeconds', () => {
  it.each<[string | null, number]>([
    [null, 60],
    ['', 60],
    ['soon', 60],
    ['0', 60],
    ['90', 90],
    [' 120 ', 120],
    ['86400', 300],
    [new Date(NOW_MS + 200_000).toUTCString(), 200],
    [new Date(NOW_MS - 5_000).toUTCString(), 60],
  ])('holds a Retry-After of %j at %i seconds', (header, seconds) => {
    expect(askedWaitSeconds(header, NOW_MS)).toBe(seconds);
  });
});

describe('the breaker entry', () => {
  it('is closed until opened and closes after its wait', async () => {
    const cache = new FakeCache();
    expect(await breakerOpenSeconds(cache, NOW_MS)).toBeNull();
    await openBreaker(cache, 60, NOW_MS);
    expect(await breakerOpenSeconds(cache, NOW_MS + 500)).toBe(60);
    expect(await breakerOpenSeconds(cache, NOW_MS + 59_001)).toBe(1);
    expect(await breakerOpenSeconds(cache, NOW_MS + 60_000)).toBeNull();
  });

  it('is never shortened by a shorter wait', async () => {
    const cache = new FakeCache();
    await openBreaker(cache, 300, NOW_MS);
    await openBreaker(cache, 60, NOW_MS);
    expect(await breakerOpenSeconds(cache, NOW_MS)).toBe(300);
    await openBreaker(cache, 300, NOW_MS + 100_000);
    expect(await breakerOpenSeconds(cache, NOW_MS + 100_000)).toBe(300);
  });
});
