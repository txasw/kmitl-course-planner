import { describe, expect, it } from 'vitest';
import { readApiEnv, upstreamModeOf } from './env';
import { fakeApiEnv } from './fakes';

describe('upstreamModeOf', () => {
  it.each<[unknown, string]>([
    [undefined, 'on'],
    ['on', 'on'],
    ['cache-only', 'cache-only'],
    ['off', 'off'],
    ['', 'off'],
    ['Cache-Only', 'off'],
    ['true', 'off'],
    [false, 'off'],
    [0, 'off'],
    [null, 'off'],
    [{ mode: 'on' }, 'off'],
  ])('reads %j as %s', (value, mode) => {
    expect(upstreamModeOf(value)).toBe(mode);
  });
});

describe('readApiEnv', () => {
  it('keeps each binding object itself', () => {
    const env = fakeApiEnv(Date.now);
    expect(readApiEnv(env).UPSTREAM_KEY).toBe(env.UPSTREAM_KEY);
  });

  it.each([
    ['a missing binding', { UPSTREAM_CLIENT: undefined }],
    ['a binding without a limit method', { UPSTREAM_BUDGET: {} }],
    ['an empty salt', { CLIENT_KEY_SALT: '' }],
  ])('refuses %s', (_name, change) => {
    expect(() => readApiEnv({ ...fakeApiEnv(Date.now), ...change })).toThrow();
  });

  it.each([false, 1, { mode: 'on' }])(
    'reads a mode of %j that is not text, for the handler to treat as off',
    (mode) => {
      const checked = readApiEnv({
        ...fakeApiEnv(Date.now),
        UPSTREAM_MODE: mode,
      });
      expect(upstreamModeOf(checked.UPSTREAM_MODE)).toBe('off');
    },
  );
});
