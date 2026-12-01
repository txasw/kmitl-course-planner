import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { TypedSend } from '@/lib/messaging/sendTyped';
import { everyPage } from '@/lib/regis/buildVerdict';
import { buildCheckStore } from './host/buildCheckStore';
import {
  HOST_CHECK_REPLY_MS,
  checkHostBuild,
  useHostBuildCheck,
} from './useHostBuildCheck';

const VENDORS = 'chunk-vendors.7ab4925e.js';
const NEW = ['app.c0ffee01.js', VENDORS];
const PAGE = '#/pre_registration';
const REGULAR_PAGE = '#/registration';
const VERIFIED = everyPage({ status: 'verified' });

function sender(reply: unknown) {
  const send = vi.fn(() => Promise.resolve(reply));
  // Test only: the fake answers every message the same way.
  return { send, typed: send as unknown as TypedSend };
}

function navigate(hash: string): void {
  window.history.replaceState(null, '', hash);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** The page's scripts, named as the host build names them. */
function loadScripts(names: readonly string[]): void {
  for (const name of names) {
    const script = document.createElement('script');
    script.setAttribute('src', `/js/${name}`);
    script.type = 'application/json';
    document.head.append(script);
  }
}

afterEach(() => {
  cleanup();
  buildCheckStore.setState({ check: null });
  for (const script of [...document.head.querySelectorAll('script')]) {
    script.remove();
  }
  window.history.replaceState(null, '', '#');
});

describe('checkHostBuild', () => {
  it('sends only the two public names, once per build, and keeps the verdict', async () => {
    const { send, typed } = sender({ ok: true, value: VERIFIED });
    const pending = checkHostBuild(typed, NEW, PAGE);
    expect(buildCheckStore.getState().check).toEqual({
      key: 'app.c0ffee01.js chunk-vendors.7ab4925e.js',
      verdict: null,
    });
    await pending;
    await checkHostBuild(typed, NEW, PAGE);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      type: 'regis/hostBuild',
      app: 'app.c0ffee01.js',
      vendors: VENDORS,
    });
    expect(buildCheckStore.getState().check?.verdict).toEqual(VERIFIED);
  });

  it('asks nothing for a tested pair or an untested vendor script', async () => {
    const { send, typed } = sender({ ok: true, value: VERIFIED });
    await checkHostBuild(typed, ['app.ba450963.js', VENDORS], PAGE);
    await checkHostBuild(
      typed,
      ['app.c0ffee01.js', 'chunk-vendors.00000000.js'],
      PAGE,
    );
    expect(send).not.toHaveBeenCalled();
    expect(buildCheckStore.getState().check).toBeNull();
  });

  it('asks nothing on any page but the two companion pages', async () => {
    const { send, typed } = sender({ ok: true, value: VERIFIED });
    for (const hash of [
      '',
      '#/',
      '#/teach_table_selector',
      '#/teach_table?mode=by_class&selected_year=2569',
      '#/registration_for_officer',
      '#/registration_x',
      '#/pre_registration_x',
    ]) {
      await checkHostBuild(typed, NEW, hash);
    }
    expect(send).not.toHaveBeenCalled();
    expect(buildCheckStore.getState().check).toBeNull();
  });

  it('asks on regular registration with the same two public names', async () => {
    const { send, typed } = sender({ ok: true, value: VERIFIED });
    await checkHostBuild(typed, NEW, REGULAR_PAGE);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      type: 'regis/hostBuild',
      app: 'app.c0ffee01.js',
      vendors: VENDORS,
    });
    expect(buildCheckStore.getState().check?.verdict).toEqual(VERIFIED);
  });

  it('asks nothing on regular registration for the pair tested there', async () => {
    const { send, typed } = sender({ ok: true, value: VERIFIED });
    await checkHostBuild(typed, ['app.007fff85.js', VENDORS], REGULAR_PAGE);
    expect(send).not.toHaveBeenCalled();
  });

  it('asks on regular registration for a pair tested on pre registration alone', async () => {
    const { send, typed } = sender({ ok: true, value: VERIFIED });
    const names = ['app.ba450963.js', VENDORS];
    await checkHostBuild(typed, names, PAGE);
    expect(send).not.toHaveBeenCalled();
    await checkHostBuild(typed, names, REGULAR_PAGE);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('reads a reply that does not arrive in time as a check that could not run', async () => {
    vi.useFakeTimers();
    try {
      // The fake never answers, as a worker that stopped would not.
      const send = vi.fn(() => new Promise<never>(() => undefined));
      const pending = checkHostBuild(send, NEW, REGULAR_PAGE);
      expect(buildCheckStore.getState().check?.verdict).toBeNull();
      await vi.advanceTimersByTimeAsync(HOST_CHECK_REPLY_MS);
      await pending;
      expect(buildCheckStore.getState().check?.verdict).toEqual(
        everyPage({ status: 'failed' }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads a send that throws as a check that could not run', async () => {
    // The fake rejects, which the real send never does.
    const send = vi.fn(() => Promise.reject(new Error('gone')));
    await checkHostBuild(send, NEW, REGULAR_PAGE);
    expect(buildCheckStore.getState().check?.verdict).toEqual(
      everyPage({ status: 'failed' }),
    );
  });

  it.each([
    ['an error reply', { ok: false, error: { kind: 'network', message: 'x' } }],
    ['a malformed verdict', { ok: true, value: { status: 'trusted' } }],
    ['no reply', undefined],
  ])('reads %s as a check that could not run', async (_name, reply) => {
    await checkHostBuild(sender(reply).typed, NEW, PAGE);
    expect(buildCheckStore.getState().check?.verdict).toEqual(
      everyPage({ status: 'failed' }),
    );
  });
});

describe('useHostBuildCheck', () => {
  it('sends nothing while the host is on another route, and asks once on a companion page', async () => {
    loadScripts(NEW);
    const { send, typed } = sender({ ok: true, value: VERIFIED });
    navigate('#/teach_table_selector');
    renderHook(() => {
      useHostBuildCheck(typed);
    });
    await act(async () => {
      navigate('#/registration_for_officer');
      await Promise.resolve();
    });
    expect(send).not.toHaveBeenCalled();
    await act(async () => {
      navigate(PAGE);
      await Promise.resolve();
    });
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {
      navigate('#/teach_table_selector');
      await Promise.resolve();
    });
    await act(async () => {
      navigate(PAGE);
      await Promise.resolve();
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('asks once on regular registration and not again on pre registration', async () => {
    loadScripts(NEW);
    const { send, typed } = sender({ ok: true, value: VERIFIED });
    navigate(REGULAR_PAGE);
    renderHook(() => {
      useHostBuildCheck(typed);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(buildCheckStore.getState().check?.verdict).toEqual(VERIFIED);
    await act(async () => {
      navigate(PAGE);
      await Promise.resolve();
    });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
