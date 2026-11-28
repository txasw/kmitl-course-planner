// The /api handler, version 1 of the proxy contract. It refuses in a fixed order: a
// method other than GET, a path that is not a route, a request without the client
// header or from another site, and a query the contract refuses. The owner's kill
// switch then stops every call when it is off. A fresh edge copy is served as it was
// stored; past that point every request is a miss. In cache only mode a miss answers
// busy, an open breaker and a failure remembered for the search answer unavailable,
// and a miss must fit the per client limit, then the location budget, then the per
// search limit. A miss over the per search limit reads the cache at growing intervals
// for the copy another request is fetching, until the route's upstream timeout, and
// then answers busy; it stops early with unavailable once that request has opened the
// breaker or remembered a failure for the search. Only a miss that passes all of this
// reaches the upstream.

import { CLIENT_HEADER, CLIENT_ID } from '../src/lib/api/proxyContract';
import {
  breakerOpenSeconds,
  countFailure,
  FAILURE_OPEN_SECONDS,
  openBreaker,
} from './breaker';
import {
  cacheKeyOf,
  freshEntry,
  hasFreshEntry,
  NEGATIVE_TTL_SECONDS,
  negativeKeyOf,
  servedCopy,
  storeEntry,
  type EdgeCache,
} from './edgeCache';
import type { Egress } from './egress';
import { upstreamModeOf, type ApiEnv } from './env';
import {
  badRequest,
  busy,
  forbidden,
  methodNotAllowed,
  notFound,
  unavailable,
} from './errors';
import { exchange, type Outcome } from './exchange';
import { apiHeaders } from './headers';
import {
  KEY_RETRY_AFTER_SECONDS,
  LIMIT_RETRY_AFTER_SECONDS,
  pollWaits,
  withinKeyLimit,
  withinMissLimits,
} from './limits';
import { upstreamFor } from './params';
import { routeFor, type Route } from './routes';

/** The only origin a browser request may name, the site that serves the web app. */
const SITE_ORIGIN = 'https://kcp.cecs.sh';

/** How long a client waits while the owner keeps upstream traffic off. */
const OFF_RETRY_AFTER_SECONDS = 60;

export interface HandlerDeps {
  readonly egress: Egress;
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}

/** What one request runs with: its environment, the edge cache, and late work. */
export interface RequestContext {
  readonly env: ApiEnv;
  readonly cache: EdgeCache;
  readonly waitUntil: (promise: Promise<unknown>) => void;
}

// The custom header cannot be sent cross site without a preflight the Worker never
// approves, and the fetch metadata and origin checks refuse a browser request made by
// another site. This is friction against embedding, not authentication.
function isOwnClient(headers: Headers): boolean {
  const site = headers.get('Sec-Fetch-Site');
  const origin = headers.get('Origin');
  return (
    headers.get(CLIENT_HEADER) === CLIENT_ID &&
    (site === null || site === 'same-origin') &&
    (origin === null || origin === SITE_ORIGIN)
  );
}

// A failure feeds the count only while no failure is remembered for its search, so
// the client's own retries never count. The negative entry may have been written by
// another request while this one waited on the upstream, so it is read again here.
// The read and the later write are not atomic: fetches of one search that fail at the
// same moment can each count, about two per window under the per search limit.
async function rememberFailure(
  outcome: Extract<Outcome, { kind: 'failure' }>,
  cacheKey: string,
  deps: HandlerDeps,
  context: RequestContext,
): Promise<void> {
  const negativeKey = negativeKeyOf(cacheKey);
  if (
    outcome.counts &&
    !(await hasFreshEntry(context.cache, negativeKey, deps.now())) &&
    (await countFailure(context.env))
  ) {
    await openBreaker(context.cache, FAILURE_OPEN_SECONDS, deps.now());
  }
  if (outcome.openSeconds !== null) {
    await openBreaker(context.cache, outcome.openSeconds, deps.now());
  }
  await storeEntry(
    context.cache,
    negativeKey,
    null,
    NEGATIVE_TTL_SECONDS,
    deps.now(),
  );
}

// A copy is kept after the answer is sent, under the runtime's wait for late work. A
// failure is remembered before the answer is sent, so the client's own retries of a
// 502 already meet it.
async function settle(
  outcome: Outcome,
  route: Route,
  cacheKey: string,
  deps: HandlerDeps,
  context: RequestContext,
): Promise<Response> {
  switch (outcome.kind) {
    case 'copy':
      context.waitUntil(
        storeEntry(
          context.cache,
          cacheKey,
          outcome.bytes.slice(),
          route.ttlSeconds,
          deps.now(),
        ),
      );
      return new Response(outcome.bytes, {
        status: 200,
        headers: apiHeaders(),
      });
    case 'answer':
      return outcome.response;
    case 'failure':
      await rememberFailure(outcome, cacheKey, deps, context);
      return outcome.response;
  }
}

// The unavailable answer of a miss while the breaker is open or a failure is
// remembered for its search, or null when neither holds.
async function knownFailure(
  cache: EdgeCache,
  cacheKey: string,
  nowMs: number,
): Promise<Response | null> {
  const openSeconds = await breakerOpenSeconds(cache, nowMs);
  if (openSeconds !== null) {
    return unavailable(openSeconds);
  }
  return (await hasFreshEntry(cache, negativeKeyOf(cacheKey), nowMs))
    ? unavailable(NEGATIVE_TTL_SECONDS)
    : null;
}

// No request waits on a promise another request made, which the runtime forbids, so a
// miss over the per search limit reads the cache for the copy instead. That costs
// wait time, not CPU. A fetching request that fails writes its negative entry, and
// may open the breaker, before it answers, so a waiting miss that finds either stops
// at once rather than waiting out the timeout for a failure already known.
async function awaitCopy(
  route: Route,
  cacheKey: string,
  deps: HandlerDeps,
  cache: EdgeCache,
): Promise<Response> {
  for (const wait of pollWaits(route.timeoutMs)) {
    await deps.sleep(wait);
    const copy = await freshEntry(cache, cacheKey, deps.now());
    if (copy !== null) {
      return servedCopy(copy.response);
    }
    const failed = await knownFailure(cache, cacheKey, deps.now());
    if (failed !== null) {
      return failed;
    }
  }
  return busy(KEY_RETRY_AFTER_SECONDS);
}

/** The handler for every request under /api. */
export function createHandler(
  deps: HandlerDeps,
): (request: Request, context: RequestContext) => Promise<Response> {
  return async (request, context) => {
    if (request.method !== 'GET') {
      return methodNotAllowed();
    }
    const url = new URL(request.url);
    const route = routeFor(url.pathname);
    if (route === undefined) {
      return notFound();
    }
    if (!isOwnClient(request.headers)) {
      return forbidden();
    }
    const upstream = upstreamFor(route, url, deps.now());
    if (!upstream.ok) {
      return badRequest(upstream.field);
    }
    const { env, cache } = context;
    const mode = upstreamModeOf(env.UPSTREAM_MODE);
    if (mode === 'off') {
      return unavailable(OFF_RETRY_AFTER_SECONDS);
    }
    const cacheKey = cacheKeyOf(url.pathname, upstream.query);
    const copy = await freshEntry(cache, cacheKey, deps.now());
    if (copy !== null) {
      return servedCopy(copy.response);
    }
    if (mode === 'cache-only') {
      return busy(LIMIT_RETRY_AFTER_SECONDS);
    }
    const failed = await knownFailure(cache, cacheKey, deps.now());
    if (failed !== null) {
      return failed;
    }
    if (
      !(await withinMissLimits(env, request.headers.get('CF-Connecting-IP')))
    ) {
      return busy(LIMIT_RETRY_AFTER_SECONDS);
    }
    if (!(await withinKeyLimit(env, cacheKey))) {
      return awaitCopy(route, cacheKey, deps, cache);
    }
    const outcome = await exchange(
      route,
      upstream.url,
      upstream.fieldKeys,
      deps.egress,
      request.signal,
      deps.now,
    );
    return settle(outcome, route, cacheKey, deps, context);
  };
}
