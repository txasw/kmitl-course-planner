// The counters a cache miss passes before it may reach the upstream. Each is a rate
// limit binding, which Cloudflare documents as approximate and local to each location.
// The per client counter runs first, so one client cannot spend the location budget
// past its own limit; then the budget every client at the location shares. The per
// search counter is checked by the handler, which waits for the cache instead of
// answering at once. The client key is a salted hash of the address, cut to its /64
// prefix for IPv6, computed per request and used only as a counter key: the Worker
// stores no address.

import type { ApiEnv } from './env';

/** The seconds a client waits after a per client or budget refusal. */
export const LIMIT_RETRY_AFTER_SECONDS = 60;

/** The seconds a client waits after a per search refusal. */
export const KEY_RETRY_AFTER_SECONDS = 10;

const BUDGET_KEY = 'upstream';
const CLIENT_KEY_HEX_LENGTH = 16;

// The first four groups of an IPv6 address, expanded from its :: shorthand, or null
// when the text is not one.
function ipv6Prefix(address: string): string | null {
  const halves = address.split('::');
  if (halves.length > 2) {
    return null;
  }
  const head = halves[0] === '' ? [] : (halves[0] ?? '').split(':');
  const tail =
    halves.length === 2 && halves[1] !== '' ? (halves[1] ?? '').split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (
    (halves.length === 2 && missing < 1) ||
    (halves.length === 1 && missing !== 0)
  ) {
    return null;
  }
  const groups = [...head, ...Array<string>(missing).fill('0'), ...tail];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) {
    return null;
  }
  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':');
}

/**
 * The address a client counts under: an IPv4 address in full, the /64 prefix of an
 * IPv6 address, and the IPv4 address inside an IPv4 mapped IPv6 address. Any other
 * text counts as itself, and a request without the header counts under one shared key.
 */
export function normalizedClientAddress(header: string | null): string {
  const address = (header ?? '').trim().toLowerCase();
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) {
    return address;
  }
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(address);
  if (mapped?.[1] !== undefined) {
    return mapped[1];
  }
  const prefix = ipv6Prefix(address);
  return prefix === null ? address : `${prefix}::/64`;
}

/** The first 16 hex digits of the SHA-256 of the salt and the normalized address. */
export async function clientKeyOf(
  salt: string,
  header: string | null,
): Promise<string> {
  const text = `${salt}\n${normalizedClientAddress(header)}`;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, CLIENT_KEY_HEX_LENGTH);
}

/** Whether a miss fits the per client limit and then the location budget. */
export async function withinMissLimits(
  env: ApiEnv,
  clientAddress: string | null,
): Promise<boolean> {
  const key = await clientKeyOf(env.CLIENT_KEY_SALT, clientAddress);
  if (!(await env.UPSTREAM_CLIENT.limit({ key })).success) {
    return false;
  }
  return (await env.UPSTREAM_BUDGET.limit({ key: BUDGET_KEY })).success;
}

/** Whether a miss fits the per search limit of its cache key. */
export async function withinKeyLimit(
  env: ApiEnv,
  cacheKey: string,
): Promise<boolean> {
  return (await env.UPSTREAM_KEY.limit({ key: cacheKey })).success;
}

// The waits between cache reads of a miss over the per search limit, in milliseconds.
const POLL_STEPS_MS = [300, 1000, 2000];
const POLL_REPEAT_MS = 4000;

/**
 * The waits before each cache read of a miss over the per search limit: 300 ms, 1 s,
 * 2 s, then every 4 s, with the last wait cut so the reads end at the route's upstream
 * timeout. A teach table miss reads the cache at most 13 times in its 43 seconds.
 */
export function pollWaits(timeoutMs: number): number[] {
  const waits: number[] = [];
  let elapsed = 0;
  while (elapsed < timeoutMs) {
    const step = POLL_STEPS_MS[waits.length] ?? POLL_REPEAT_MS;
    const wait = Math.min(step, timeoutMs - elapsed);
    waits.push(wait);
    elapsed += wait;
  }
  return waits;
}
