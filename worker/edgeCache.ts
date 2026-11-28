// The copies the Worker keeps in the Cloudflare cache of the data centre that served
// the request. A course copy holds the original upstream bytes for its route's time to
// live; a negative entry remembers an upstream failure for one search for 15 seconds;
// and the breaker entry holds the upstream closed for every search for a while. Keys
// are built from the route path and the checked parameters, never from the request
// address, under a version segment that changes when the contract or the meaning of a
// check does. Each entry records when it was written, and an entry past its time to
// live is not served even if the cache still holds it. The served copy carries the API
// headers only: no age or fill time, which on a cache shared between visitors would
// tell one visitor that someone else made the same search.

import { apiHeaders } from './headers';

/** The part of the runtime cache the Worker uses. */
export interface EdgeCache {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
}

const KEY_BASE = 'https://kcp.cecs.sh/__edge-cache/v1';
const FETCHED_AT = 'KCP-Fetched-At';

/** How long an upstream failure for one search is remembered. */
export const NEGATIVE_TTL_SECONDS = 15;

/** The cache key of a checked request: its route path past /api, and its query. */
export function cacheKeyOf(pathname: string, query: string): string {
  return `${KEY_BASE}${pathname.slice('/api'.length)}${query === '' ? '' : `?${query}`}`;
}

/** The negative entry key of a cache key. */
export function negativeKeyOf(cacheKey: string): string {
  return `${KEY_BASE}/negative${cacheKey.slice(KEY_BASE.length)}`;
}

function maxAgeOf(response: Response): number | null {
  const match = /^public, max-age=(\d+)$/.exec(
    response.headers.get('Cache-Control') ?? '',
  );
  return match === null ? null : Number(match[1]);
}

export const BREAKER_KEY = `${KEY_BASE}/breaker`;

/** Write an entry that the Worker treats as fresh for the given seconds. */
export function storeEntry(
  cache: EdgeCache,
  key: string,
  body: BodyInit | null,
  ttlSeconds: number,
  nowMs: number,
): Promise<void> {
  return cache.put(
    key,
    new Response(body, {
      status: 200,
      headers: {
        'Cache-Control': `public, max-age=${String(ttlSeconds)}`,
        [FETCHED_AT]: String(nowMs),
      },
    }),
  );
}

/** A fresh entry and the milliseconds it has left, or null when none is fresh. */
export async function freshEntry(
  cache: EdgeCache,
  key: string,
  nowMs: number,
): Promise<{ response: Response; remainingMs: number } | null> {
  const response = await cache.match(key);
  if (response === undefined) {
    return null;
  }
  const maxAge = maxAgeOf(response);
  const fetchedAt = Number(response.headers.get(FETCHED_AT) ?? Number.NaN);
  const remainingMs =
    maxAge === null || !Number.isFinite(fetchedAt)
      ? 0
      : fetchedAt + maxAge * 1000 - nowMs;
  if (remainingMs <= 0) {
    await response.body?.cancel();
    return null;
  }
  return { response, remainingMs };
}

/** The served answer of a stored course copy, with the API headers and nothing else. */
export function servedCopy(stored: Response): Response {
  return new Response(stored.body, { status: 200, headers: apiHeaders() });
}

/** Whether a fresh entry exists, with its body released. */
export async function hasFreshEntry(
  cache: EdgeCache,
  key: string,
  nowMs: number,
): Promise<boolean> {
  const entry = await freshEntry(cache, key, nowMs);
  await entry?.response.body?.cancel();
  return entry !== null;
}

function isCache(value: unknown): value is Cache {
  return (
    typeof value === 'object' &&
    value !== null &&
    'match' in value &&
    'put' in value &&
    typeof value.match === 'function' &&
    typeof value.put === 'function'
  );
}

/** The runtime's default cache, checked so a missing one is a clear fault. */
export function defaultCache(): EdgeCache {
  const storage: unknown = caches;
  const cache =
    typeof storage === 'object' && storage !== null && 'default' in storage
      ? storage.default
      : undefined;
  if (!isCache(cache)) {
    throw new Error('the runtime has no default cache');
  }
  return {
    match: (key) => cache.match(key),
    put: (key, response) => cache.put(key, response),
  };
}
