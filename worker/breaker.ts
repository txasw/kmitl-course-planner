// The breaker toward the registrar. While it is open every miss answers unavailable
// and no request reaches the upstream. Two things open it: an upstream 429 or 503, at
// once and for the wait that answer asked for, held between one and five minutes; and
// more than 10 counted failures in a minute at the location, for one minute. Only an
// upstream 5xx, a network error, and an upstream timeout count, and one search counts
// once while its negative entry exists, apart from fetches of it that fail at the same
// moment, so the client's own retries never count and the breaker needs failures on
// more than one search. A redirect, another 4xx, an oversized body, or a failed byte
// check never counts, since a client can provoke those on purpose.

import {
  BREAKER_KEY,
  freshEntry,
  storeEntry,
  type EdgeCache,
} from './edgeCache';
import type { ApiEnv } from './env';

const FAILURES_KEY = 'failures';

/** How long the breaker stays open after too many failures. */
export const FAILURE_OPEN_SECONDS = 60;

const MIN_ASKED_SECONDS = 60;
const MAX_ASKED_SECONDS = 300;

/**
 * The seconds an upstream asked the Worker to wait, held between 60 and 300. The
 * header may give seconds or a date; an absent or unreadable one asks for the least.
 */
export function askedWaitSeconds(
  retryAfter: string | null,
  nowMs: number,
): number {
  const value = (retryAfter ?? '').trim();
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - nowMs) / 1000);
  return Number.isFinite(seconds)
    ? Math.min(MAX_ASKED_SECONDS, Math.max(MIN_ASKED_SECONDS, seconds))
    : MIN_ASKED_SECONDS;
}

/** The whole seconds the breaker stays open, or null when it is closed. */
export async function breakerOpenSeconds(
  cache: EdgeCache,
  nowMs: number,
): Promise<number | null> {
  const entry = await freshEntry(cache, BREAKER_KEY, nowMs);
  if (entry === null) {
    return null;
  }
  await entry.response.body?.cancel();
  return Math.ceil(entry.remainingMs / 1000);
}

/**
 * Open the breaker for the given seconds. A breaker already open for longer stays as
 * it is, so a short wait never shortens a long one.
 */
export async function openBreaker(
  cache: EdgeCache,
  seconds: number,
  nowMs: number,
): Promise<void> {
  const open = await breakerOpenSeconds(cache, nowMs);
  if (open === null || open < seconds) {
    await storeEntry(cache, BREAKER_KEY, null, seconds, nowMs);
  }
}

/** Count one failure, and say whether the count has passed its limit. */
export async function countFailure(env: ApiEnv): Promise<boolean> {
  return !(await env.UPSTREAM_FAILURES.limit({ key: FAILURES_KEY })).success;
}
