import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryStorage } from '../../../tests/support/memoryStorage';
import { everyPage } from '../regis/buildVerdict';
import type { RecordedBuilds } from '../regis/fingerprint/fingerprint';
import { createHostCheckRepository } from '../storage/hostChecks';
import { REPLICA_BUILD } from './debug/replicaBuild';
import { HOST_CHECK_RETRY_MS, createHostCheck } from './hostCheck';

const REPLICA = readFileSync(
  resolve(process.cwd(), 'tests/fixtures/host-fingerprint/app.replica.js'),
  'utf8',
);
// A script body the mocked reader faults on, as a bug in the reader would.
const READER_FAULT = 'kcp reader fault';

vi.mock('../regis/fingerprint/fingerprint', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../regis/fingerprint/fingerprint')>();
  return {
    ...actual,
    fingerprintScript: (source: string) =>
      source === 'kcp reader fault'
        ? Promise.reject(new RangeError('reader fault'))
        : actual.fingerprintScript(source),
  };
});

const VENDORS = 'chunk-vendors.7ab4925e.js';
const REPLICA_RECORDED: RecordedBuilds = {
  preRegistration: [REPLICA_BUILD.preRegistration],
  registration: [REPLICA_BUILD.registration],
};
const NOTHING_RECORDED: RecordedBuilds = {
  preRegistration: [],
  registration: [],
};
const NEW_APP = 'app.c0ffee01.js';
const JS = { 'content-type': 'text/javascript' };

function setup(body: string | Error = REPLICA) {
  let now = 1_000;
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    body instanceof Error
      ? Promise.reject(body)
      : Promise.resolve(new Response(body, { headers: JS })),
  );
  const storage = createMemoryStorage();
  const check = createHostCheck({
    env: { fetch, now: () => now },
    repo: createHostCheckRepository(storage),
    recorded: () => REPLICA_RECORDED,
  });
  return {
    check,
    fetch,
    storage,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('the host check', () => {
  it('trusts a pair tested on both pages without a request', async () => {
    const { check, fetch } = setup();
    expect(
      await check.check({ app: 'app.007fff85.js', vendors: VENDORS }),
    ).toEqual(everyPage({ status: 'tested' }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads a pair tested on pre registration alone for regular registration', async () => {
    const { check, fetch } = setup();
    expect(
      await check.check({ app: 'app.ba450963.js', vendors: VENDORS }),
    ).toEqual({
      preRegistration: { status: 'tested' },
      registration: { status: 'verified' },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps an untested vendor script off without a request', async () => {
    const { check, fetch } = setup();
    expect(
      await check.check({ app: NEW_APP, vendors: 'chunk-vendors.00000000.js' }),
    ).toEqual(everyPage({ status: 'untestedVendor' }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses names that are not the two script patterns', async () => {
    const { check, fetch } = setup();
    expect(
      await check.check({ app: '../app.c0ffee01.js', vendors: VENDORS }),
    ).toEqual(everyPage({ status: 'unreadable' }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('verifies a new app script whose parts match a recorded build, once per name', async () => {
    const { check, fetch } = setup();
    const pair = { app: NEW_APP, vendors: VENDORS };
    const [first, second] = await Promise.all([
      check.check(pair),
      check.check(pair),
    ]);
    expect(first).toEqual(everyPage({ status: 'verified' }));
    expect(second).toEqual(everyPage({ status: 'verified' }));
    expect(await check.check(pair)).toEqual(everyPage({ status: 'verified' }));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe(
      'https://regis.reg.kmitl.ac.th/js/app.c0ffee01.js',
    );
  });

  it('reads a kept fingerprint in a new worker without a request', async () => {
    const first = setup();
    await first.check.check({ app: NEW_APP, vendors: VENDORS });
    const fetch = vi.fn<typeof globalThis.fetch>();
    const again = createHostCheck({
      env: { fetch, now: () => 2_000 },
      repo: createHostCheckRepository(first.storage),
      recorded: () => REPLICA_RECORDED,
    });
    expect(await again.check({ app: NEW_APP, vendors: VENDORS })).toEqual(
      everyPage({ status: 'verified' }),
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('names the parts that differ and keeps the mismatch', async () => {
    const changed = REPLICA.replace(
      'continuous:"Continue"',
      'continuous:"Next"',
    );
    const { check, fetch } = setup(changed);
    const pair = { app: NEW_APP, vendors: VENDORS };
    expect(await check.check(pair)).toEqual(
      everyPage({ status: 'mismatch', parts: ['labels'] }),
    );
    expect(await check.check(pair)).toEqual(
      everyPage({ status: 'mismatch', parts: ['labels'] }),
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps a script it cannot read off and does not read it again', async () => {
    const { check, fetch } = setup('var a="');
    const pair = { app: NEW_APP, vendors: VENDORS };
    expect(await check.check(pair)).toEqual(
      everyPage({ status: 'unreadable' }),
    );
    expect(await check.check(pair)).toEqual(
      everyPage({ status: 'unreadable' }),
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps a script the reader faults on as unreadable, never read again', async () => {
    const { check, fetch, advance } = setup(READER_FAULT);
    const pair = { app: NEW_APP, vendors: VENDORS };
    expect(await check.check(pair)).toEqual(
      everyPage({ status: 'unreadable' }),
    );
    advance(HOST_CHECK_RETRY_MS * 3);
    expect(await check.check(pair)).toEqual(
      everyPage({ status: 'unreadable' }),
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('tries a failed request again only an hour later', async () => {
    const { check, fetch, advance } = setup(new TypeError('offline'));
    const pair = { app: NEW_APP, vendors: VENDORS };
    expect(await check.check(pair)).toEqual(everyPage({ status: 'failed' }));
    advance(HOST_CHECK_RETRY_MS - 1);
    expect(await check.check(pair)).toEqual(everyPage({ status: 'failed' }));
    expect(fetch).toHaveBeenCalledTimes(1);
    advance(1);
    await check.check(pair);
    expect(fetch).toHaveBeenCalledTimes(2);
    // The first read takes a cached copy; the retry asks the host past it.
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ cache: 'force-cache' });
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({ cache: 'no-cache' });
  });

  it('answers even when storage fails', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response(REPLICA, { headers: JS })),
    );
    const broken = {
      get: () => Promise.reject(new Error('quota')),
      set: () => Promise.reject(new Error('quota')),
      remove: () => Promise.resolve(),
    };
    const check = createHostCheck({
      env: { fetch, now: () => 0 },
      repo: createHostCheckRepository(broken),
      recorded: () => REPLICA_RECORDED,
    });
    expect(await check.check({ app: NEW_APP, vendors: VENDORS })).toEqual(
      everyPage({ status: 'verified' }),
    );
  });

  it('keeps a new build off when nothing recorded matches it', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response(REPLICA, { headers: JS })),
    );
    const check = createHostCheck({
      env: { fetch, now: () => 0 },
      repo: createHostCheckRepository(createMemoryStorage()),
      recorded: () => NOTHING_RECORDED,
    });
    const verdict = await check.check({ app: NEW_APP, vendors: VENDORS });
    expect(verdict.preRegistration.status).toBe('mismatch');
    expect(verdict.registration.status).toBe('mismatch');
  });

  it('verifies regular registration and not pre registration when only a pre registration part changed', async () => {
    const changed = REPLICA.replace(
      'name:"PreRegisConfirmConsent"',
      'name:"PreRegisConfirmConsent",kcpChange:1',
    );
    expect(changed).not.toBe(REPLICA);
    const { check } = setup(changed);
    expect(await check.check({ app: NEW_APP, vendors: VENDORS })).toEqual({
      preRegistration: { status: 'mismatch', parts: ['consent'] },
      registration: { status: 'verified' },
    });
  });

  it('verifies pre registration and not regular registration when only a registration part changed', async () => {
    const changed = REPLICA.replace(
      'name:"RegisComplete"',
      'name:"RegisComplete",kcpChange:1',
    );
    expect(changed).not.toBe(REPLICA);
    const { check } = setup(changed);
    expect(await check.check({ app: NEW_APP, vendors: VENDORS })).toEqual({
      preRegistration: { status: 'verified' },
      registration: { status: 'mismatch', parts: ['complete'] },
    });
  });

  it('compares each page only with the builds recorded for that page', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response(REPLICA, { headers: JS })),
    );
    const check = createHostCheck({
      env: { fetch, now: () => 0 },
      repo: createHostCheckRepository(createMemoryStorage()),
      // The pre registration record under the registration page, and the reverse.
      recorded: () => ({
        preRegistration: [REPLICA_BUILD.registration],
        registration: [REPLICA_BUILD.preRegistration],
      }),
    });
    const verdict = await check.check({ app: NEW_APP, vendors: VENDORS });
    expect(verdict.preRegistration.status).toBe('mismatch');
    expect(verdict.registration.status).toBe('mismatch');
  });

  it('names a component one page lost and keeps the other page verified', async () => {
    const without = REPLICA.replace('name:"Registration"', 'name:"Other"');
    const { check } = setup(without);
    // The route takes the period check, routes the page in the setup, and names labels.
    expect(await check.check({ app: NEW_APP, vendors: VENDORS })).toEqual({
      preRegistration: { status: 'verified' },
      registration: {
        status: 'mismatch',
        parts: ['route', 'periodCheck', 'setup', 'labels'],
      },
    });
  });

  it('reads a page it cannot place at all as unreadable for that page alone', async () => {
    const without = REPLICA.replace(
      'name:"Registration"',
      'name:"Other"',
    ).replace('name:"RegisAddSubject"', 'name:"OtherCard"');
    const { check } = setup(without);
    expect(await check.check({ app: NEW_APP, vendors: VENDORS })).toEqual({
      preRegistration: { status: 'verified' },
      registration: { status: 'unreadable' },
    });
  });
});
