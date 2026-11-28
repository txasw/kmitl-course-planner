import { describe, expect, it } from 'vitest';
import { readApiEnv, upstreamModeOf } from './env';
import { fakeApiEnv } from './fakes';

describe('upstreamModeOf', () => {
  it.each<[string | undefined, string]>([
    [undefined, 'on'],
    ['on', 'on'],
    ['cache-only', 'cache-only'],
    ['off', 'off'],
    ['', 'off'],
    ['Cache-Only', 'off'],
    ['true', 'off'],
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
    ['a mode that is not text', { UPSTREAM_MODE: 1 }],
  ])('refuses %s', (_name, change) => {
    expect(() => readApiEnv({ ...fakeApiEnv(Date.now), ...change })).toThrow();
  });
});
