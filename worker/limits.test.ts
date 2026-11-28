import { describe, expect, it } from 'vitest';
import { clientKeyOf, normalizedClientAddress, pollWaits } from './limits';

describe('normalizedClientAddress', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    [' 203.0.113.7 ', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002::9', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['fe80::1:2:3:4', 'fe80:0:0:0::/64'],
  ])('reads %j as %j', (header, expected) => {
    expect(normalizedClientAddress(header)).toBe(expected);
  });

  it.each([
    ['', ''],
    ['not an address', 'not an address'],
    ['2001:db8::1::2', '2001:db8::1::2'],
    ['2001:db8:1:2:3:4:5', '2001:db8:1:2:3:4:5'],
    ['2001:db8:1:2:3:4:5:6:7', '2001:db8:1:2:3:4:5:6:7'],
    ['2001:db8:12345::1', '2001:db8:12345::1'],
  ])('counts %j that is not an address as itself', (header, expected) => {
    expect(normalizedClientAddress(header)).toBe(expected);
  });

  it('counts every request without the header under one key', () => {
    expect(normalizedClientAddress(null)).toBe('');
  });
});

describe('clientKeyOf', () => {
  it('gives 16 hex digits that change with the salt for one IPv4 address', async () => {
    const key = await clientKeyOf('salt', '203.0.113.7');
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(await clientKeyOf('salt', '203.0.113.7')).toBe(key);
    expect(await clientKeyOf('pepper', '203.0.113.7')).not.toBe(key);
    expect(await clientKeyOf('salt', '203.0.113.8')).not.toBe(key);
  });

  it('gives one key for one /64 and another for another salt', async () => {
    const one = await clientKeyOf('salt', '2001:db8:1:2::1');
    expect(await clientKeyOf('salt', '2001:db8:1:2::ffff')).toBe(one);
    expect(await clientKeyOf('pepper', '2001:db8:1:2::1')).not.toBe(one);
  });
});

describe('pollWaits', () => {
  it('reads the teach table copy 13 times in 43 seconds', () => {
    const waits = pollWaits(43_000);
    expect(waits).toHaveLength(13);
    expect(waits.slice(0, 4)).toEqual([300, 1000, 2000, 4000]);
    expect(waits.reduce((sum, wait) => sum + wait, 0)).toBe(43_000);
  });

  it('cuts the last wait at a reference timeout', () => {
    expect(pollWaits(13_000)).toEqual([300, 1000, 2000, 4000, 4000, 1700]);
  });
});
