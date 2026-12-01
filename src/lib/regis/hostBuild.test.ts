import { describe, expect, it } from 'vitest';
import { everyPage, type PageVerdict } from './buildVerdict';
import {
  buildKey,
  buildTrust,
  checkablePair,
  fillGate,
  type BuildCheck,
} from './hostBuild';

const VENDORS = 'chunk-vendors.7ab4925e.js';
const TESTED = [VENDORS, 'app.454d9e95.js'];
const NEW = [VENDORS, 'app.c0ffee01.js'];
const NEW_KEY = buildKey(NEW) ?? '';

function answered(verdict: PageVerdict, key = NEW_KEY): BuildCheck {
  return { key, verdict: everyPage(verdict) };
}

describe('fillGate', () => {
  it('lets fill run on each tested build by name, with no check', () => {
    for (const app of [
      'app.454d9e95.js',
      'app.020e81ed.js',
      'app.a1e43722.js',
      'app.ba450963.js',
      'app.2ef67281.js',
      'app.007fff85.js',
    ]) {
      expect(fillGate([VENDORS, app], [], null, 'preRegistration'), app).toBe(
        'ok',
      );
    }
  });

  it('lets fill run on a new build the host check verified', () => {
    expect(
      fillGate(NEW, [], answered({ status: 'verified' }), 'preRegistration'),
    ).toBe('ok');
  });

  it('keeps fill off on a new build as checking until the check answers', () => {
    expect(fillGate(NEW, [], null, 'preRegistration')).toBe('checking');
    expect(
      fillGate(NEW, [], { key: NEW_KEY, verdict: null }, 'preRegistration'),
    ).toBe('checking');
  });

  const OFF: PageVerdict[] = [
    { status: 'mismatch', parts: ['labels'] },
    { status: 'unreadable' },
    { status: 'failed' },
    { status: 'untestedVendor' },
  ];

  it.each(OFF)(
    'keeps fill off on a new build the check found %o',
    (verdict) => {
      expect(fillGate(NEW, [], answered(verdict), 'preRegistration')).toBe(
        'untestedBuild',
      );
    },
  );

  it('reads a verdict only for the build it was given for', () => {
    const other = answered({ status: 'verified' }, 'app.00000000.js x');
    expect(fillGate(NEW, [], other, 'preRegistration')).toBe('checking');
  });

  it('turns fill off on a build missing a script or with an untested vendor', () => {
    expect(fillGate(['app.454d9e95.js'], [], null, 'preRegistration')).toBe(
      'untestedBuild',
    );
    expect(
      fillGate(
        ['app.c0ffee01.js', 'chunk-vendors.00000000.js'],
        [],
        answered({ status: 'verified' }),
        'preRegistration',
      ),
    ).toBe('untestedBuild');
  });

  it('keeps fill off on a build an actuator refusal latched', () => {
    const key = buildKey(TESTED);
    expect(key).toBe('app.454d9e95.js chunk-vendors.7ab4925e.js');
    expect(fillGate(TESTED, [key ?? ''], null, 'preRegistration')).toBe(
      'latched',
    );
    expect(fillGate(TESTED, ['app.11111111.js'], null, 'preRegistration')).toBe(
      'ok',
    );
    expect(
      fillGate(
        NEW,
        [NEW_KEY],
        answered({ status: 'verified' }),
        'preRegistration',
      ),
    ).toBe('latched');
  });

  it('keys only host script names', () => {
    expect(buildKey(['main.js'])).toBeNull();
  });
});

describe('buildTrust', () => {
  it('is checking only for a new app beside a tested vendor script', () => {
    expect(buildTrust(NEW, null, 'preRegistration')).toBe('checking');
    expect(buildTrust(TESTED, null, 'preRegistration')).toBe('tested');
    expect(
      buildTrust(
        ['app.c0ffee01.js', 'chunk-vendors.00000000.js'],
        null,
        'preRegistration',
      ),
    ).toBe('untested');
    expect(
      buildTrust([...NEW, 'app.c0ffee02.js'], null, 'preRegistration'),
    ).toBe('untested');
  });

  it('names the pair the worker checks, and none for a tested build', () => {
    expect(checkablePair(NEW)).toEqual({
      app: 'app.c0ffee01.js',
      vendors: VENDORS,
    });
    expect(checkablePair(TESTED)).toBeNull();
  });
});

describe('the gate on regular registration', () => {
  const REGULAR = [VENDORS, 'app.007fff85.js'];

  it('lets fill run on the pair tested on that page, with no check', () => {
    expect(fillGate(REGULAR, [], null, 'registration')).toBe('ok');
    expect(buildTrust(REGULAR, null, 'registration')).toBe('tested');
  });

  it('keeps every other build untested, a pre registration one included', () => {
    for (const names of [
      TESTED,
      NEW,
      ['app.007fff85.js'],
      ['app.007fff85.js', 'chunk-vendors.00000000.js'],
      [...REGULAR, 'app.c0ffee02.js'],
    ]) {
      expect(fillGate(names, [], null, 'registration'), names.join()).toBe(
        'untestedBuild',
      );
      expect(buildTrust(names, null, 'registration')).toBe('untested');
    }
  });

  it('is never checking, and a host check verdict does not carry to it', () => {
    for (const check of [
      null,
      { key: NEW_KEY, verdict: null },
      answered({ status: 'verified' }),
    ]) {
      expect(buildTrust(NEW, check, 'registration')).toBe('untested');
      expect(fillGate(NEW, [], check, 'registration')).toBe('untestedBuild');
    }
  });

  it('keeps the latch of a refusal on that page', () => {
    const key = buildKey(REGULAR) ?? '';
    expect(fillGate(REGULAR, [key], null, 'registration')).toBe('latched');
  });

  it('trusts no build on a page that is no companion page', () => {
    expect(buildTrust(TESTED, null, null)).toBe('untested');
    expect(fillGate(REGULAR, [], null, null)).toBe('untestedBuild');
  });
});
