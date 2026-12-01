// The host check (ADR-0079, ADR-0081): whether the host build a registration page loaded
// is one KCP may treat as tested, answered for each companion page on its own. On a page
// where the pair is an exact tested pair of that page it is tested at once. Otherwise
// the pair needs a tested vendor script, since the Vue and Vuetify runtime the actuator
// relies on stays exact, and then the worker reads the app script once by its exact
// name, fingerprints each page's parts, and compares each page with the builds recorded
// for that page alone, so a build verified for one page is never taken for the other.
//
// What was read for an app script is kept by its name, in worker memory and in
// storage.local, so each new build costs one request per browser and is never read again
// while kept; a mismatch is kept as well, since the same name serves the same file, and
// so is a script the reader could not read or faulted on. A request that did not
// complete is kept with its time and tried again only on a visit an hour later, so
// nothing polls the host; that read bypasses the browser's cached copy (hostScript.ts). Any failure answers with a verdict that keeps
// fill off. The page's names reach the worker only as these two public file names.

import {
  everyPage,
  type HostBuildVerdict,
  type PageVerdict,
} from '../regis/buildVerdict';
import {
  compareFingerprint,
  fingerprintScript,
  type RecordedBuilds,
} from '../regis/fingerprint/fingerprint';
import {
  FINGERPRINT_PAGES,
  pageParts,
  type FingerprintPage,
} from '../regis/fingerprint/partIds';
import {
  APP_SCRIPT_NAME,
  VENDOR_SCRIPT_NAME,
  isTestedBuild,
  isTestedRegistrationBuild,
  isTestedVendor,
} from '../regis/hostContract';
import type {
  HostCheckRepository,
  HostCheckResult,
} from '../storage/hostChecks';
import { fetchHostScript } from './hostScript';
import type { GatewayEnv } from './types';

/** How long a check that did not complete waits before a later visit tries again. */
export const HOST_CHECK_RETRY_MS = 60 * 60 * 1000;

export interface HostCheckDeps {
  env: Pick<GatewayEnv, 'fetch' | 'now'>;
  repo: HostCheckRepository;
  /** The recorded tested builds of each page; the debug build adds the replica's. */
  recorded: () => RecordedBuilds;
}

export interface HostPair {
  app: string;
  vendors: string;
}

export interface HostCheck {
  check: (pair: HostPair) => Promise<HostBuildVerdict>;
}

export function createHostCheck(deps: HostCheckDeps): HostCheck {
  const memory = new Map<string, HostCheckResult>();
  const inFlight = new Map<string, Promise<HostCheckResult>>();

  async function stored(app: string): Promise<HostCheckResult | null> {
    try {
      return await deps.repo.load(app);
    } catch {
      return null;
    }
  }

  async function readScript(
    app: string,
    retry: boolean,
  ): Promise<HostCheckResult> {
    const outcome = await fetchHostScript(app, deps.env, { retry });
    if (outcome.kind === 'unreadable') return { kind: 'unreadable' };
    if (outcome.kind === 'failed')
      return { kind: 'failed', at: deps.env.now() };
    try {
      const pages = await fingerprintScript(outcome.source);
      return pages === null ? { kind: 'unreadable' } : { kind: 'read', pages };
    } catch {
      // A fault in the reading repeats for this script, whose name names its content,
      // so it is kept as unreadable rather than read again every hour. A release that
      // changes the reader moves the fingerprint version, which drops what was kept.
      return { kind: 'unreadable' };
    }
  }

  async function resultFor(app: string): Promise<HostCheckResult> {
    const kept = memory.get(app) ?? (await stored(app));
    const fresh =
      kept !== null &&
      (kept.kind !== 'failed' ||
        deps.env.now() - kept.at < HOST_CHECK_RETRY_MS);
    if (kept !== null && fresh) {
      memory.set(app, kept);
      return kept;
    }
    const result = await readScript(app, kept?.kind === 'failed');
    memory.set(app, result);
    await deps.repo.save(app, result).catch(() => undefined);
    return result;
  }

  /** The verdict of one page on what was read for the app script. */
  function pageVerdict(
    result: HostCheckResult,
    page: FingerprintPage,
  ): PageVerdict {
    if (result.kind !== 'read') return { status: result.kind };
    const fingerprint = result.pages[page];
    if (fingerprint === undefined) return { status: 'unreadable' };
    const verdict = compareFingerprint(
      fingerprint,
      deps.recorded()[page],
      pageParts(page),
    );
    return verdict.status === 'verified'
      ? { status: 'verified' }
      : { status: 'mismatch', parts: verdict.parts };
  }

  return {
    check: async ({ app, vendors }) => {
      if (!APP_SCRIPT_NAME.test(app) || !VENDOR_SCRIPT_NAME.test(vendors)) {
        return everyPage({ status: 'unreadable' });
      }
      const exact: Record<FingerprintPage, boolean> = {
        preRegistration: isTestedBuild([app, vendors]),
        registration: isTestedRegistrationBuild([app, vendors]),
      };
      if (FINGERPRINT_PAGES.every((page) => exact[page])) {
        return everyPage({ status: 'tested' });
      }
      if (!isTestedVendor(vendors))
        return everyPage({ status: 'untestedVendor' });
      let pending = inFlight.get(app);
      if (pending === undefined) {
        pending = resultFor(app).finally(() => {
          inFlight.delete(app);
        });
        inFlight.set(app, pending);
      }
      const result = await pending;
      return {
        preRegistration: exact.preRegistration
          ? { status: 'tested' }
          : pageVerdict(result, 'preRegistration'),
        registration: exact.registration
          ? { status: 'tested' }
          : pageVerdict(result, 'registration'),
      };
    },
  };
}
