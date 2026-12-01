// Whether the observer and fill may run on the host build this page loaded (ADR-0078,
// ADR-0079, ADR-0081). The answer is per companion page, and each page trusts a build
// only for itself. A build is tested on a page when its script names are an exact tested
// pair of that page, or when the worker's host check found every part that page depends
// on equal to a build tested there, beside a tested vendor script. Until the check
// answers for this build, the build is checking: the observer waits and fill stays off
// with a sentence of its own, since the answer may turn it on in a moment. The verdict
// carries one result per page, so a build the check verified for pre registration in the
// same document is read for regular registration by that page's own result, and the
// reverse. Any other build is untested, since structure and labels alone cannot see a
// host change in what a button means. An actuator refusal latches fill off for the build
// it happened on, kept by the build's script names, which are public, until an
// extension update ships a newer allowlist.

import type { CompanionRoute } from '../routing/registrationRoute';
import { isTrusted, type HostBuildVerdict } from './buildVerdict';
import {
  SCRIPT_NAME,
  hostPair,
  isTestedBuild,
  isTestedRegistrationBuild,
  isTestedVendor,
} from './hostContract';

export type FillGate = 'ok' | 'checking' | 'untestedBuild' | 'latched';

export type BuildTrust = 'tested' | 'checking' | 'untested';

/** The host check's answer for one build, by its key, or null while it runs. */
export interface BuildCheck {
  key: string;
  verdict: HostBuildVerdict | null;
}

/** The latch key of the page's build: its host script names, sorted, or null. */
export function buildKey(names: readonly string[]): string | null {
  const own = [...new Set(names.filter((name) => SCRIPT_NAME.test(name)))];
  return own.length === 0 ? null : own.sort().join(' ');
}

/** Whether the build's names are an exact pair tested on this page. */
function isTestedOn(names: readonly string[], page: CompanionRoute): boolean {
  return page === 'registration'
    ? isTestedRegistrationBuild(names)
    : isTestedBuild(names);
}

/** Whether the page's build needs the worker's host check, and for which pair. */
export function checkablePair(
  names: readonly string[],
  page: CompanionRoute,
): { app: string; vendors: string } | null {
  if (isTestedOn(names, page)) return null;
  const pair = hostPair(names);
  return pair !== null && isTestedVendor(pair.vendors) ? pair : null;
}

/** How far the build on a page is trusted; a page that is no companion page has none. */
export function buildTrust(
  names: readonly string[],
  check: BuildCheck | null,
  page: CompanionRoute | null,
): BuildTrust {
  if (page === null) return 'untested';
  if (isTestedOn(names, page)) return 'tested';
  if (checkablePair(names, page) === null) return 'untested';
  if (check?.key !== buildKey(names) || check.verdict === null) {
    return 'checking';
  }
  return isTrusted(check.verdict[page]) ? 'tested' : 'untested';
}

export function fillGate(
  names: readonly string[],
  latched: readonly string[],
  check: BuildCheck | null,
  page: CompanionRoute | null,
): FillGate {
  const trust = buildTrust(names, check, page);
  if (trust === 'checking') return 'checking';
  if (trust !== 'tested') return 'untestedBuild';
  const key = buildKey(names);
  return key !== null && latched.includes(key) ? 'latched' : 'ok';
}
