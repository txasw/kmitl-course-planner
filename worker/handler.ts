// The /api handler, version 1 of the proxy contract. It refuses in a fixed order: a
// method other than GET, a path that is not a route, a request without the client
// header or from another site, and a query the contract refuses. A fresh edge copy is
// then served as it was stored, and a search whose upstream failed in the last 15
// seconds answers unavailable at once. Only then does it build the upstream address from
// constants and checked values, fetch it through the egress allowlist, and classify the
// answer. The upstream's own headers are dropped, the body is served and kept only when
// it passes its route's check, and every other outcome is one of the contract's JSON
// answers. The Worker never retries; a first upstream failure is a 502 the client
// retries, which then meets the remembered failure, and an upstream that asked to wait
// or timed out is a 429 the client does not retry.

import { CLIENT_HEADER, CLIENT_ID } from '../src/lib/api/proxyContract';
import { passesCheck, readCapped } from './body';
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
import { EgressRefusedError, type Egress } from './egress';
import {
  badRequest,
  egressRefused,
  forbidden,
  methodNotAllowed,
  notFound,
  unavailable,
  upstreamFailed,
  upstreamRejected,
} from './errors';
import { apiHeaders } from './headers';
import { upstreamFor } from './params';
import { routeFor, type Route } from './routes';

/** The only origin a browser request may name, the site that serves the web app. */
const SITE_ORIGIN = 'https://kcp.cecs.sh';

/** The cap on an upstream field error body, which holds a few short messages. */
const ERROR_BODY_CAP_BYTES = 16 * 1024;

export interface HandlerDeps {
  readonly egress: Egress;
  readonly now: () => number;
}

/** What one request runs with: the edge cache and the runtime's wait for late work. */
export interface RequestContext {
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

// What an upstream exchange came to: a body to serve and keep, an answer to pass on
// as it is, or a failure that is remembered for the search before it is answered.
type Outcome =
  | { readonly kind: 'copy'; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly kind: 'answer'; readonly response: Response }
  | { readonly kind: 'failure'; readonly response: Response };

function failure(response: Response): Outcome {
  return { kind: 'failure', response };
}

// A timeout is told by the handler's own signal, not by the shape of the error, because
// the runtime may reject the fetch or error the body stream with a reason that is not an
// Error, and a timeout answered as a 502 would be retried by the client. A client that
// went away leaves nothing behind: no copy, no remembered failure.
function thrownOutcome(
  error: unknown,
  timeout: AbortSignal,
  client: AbortSignal,
): Outcome {
  if (error instanceof EgressRefusedError) {
    return { kind: 'answer', response: egressRefused() };
  }
  if (client.aborted && !timeout.aborted) {
    return { kind: 'answer', response: upstreamFailed() };
  }
  return failure(
    timeout.aborted ? unavailable(NEGATIVE_TTL_SECONDS) : upstreamFailed(),
  );
}

async function classify(
  route: Route,
  fieldKeys: ReadonlySet<string>,
  response: Response,
): Promise<Outcome> {
  if (response.status === 200) {
    const bytes = await readCapped(response, route.capBytes);
    return bytes !== null && passesCheck(route, bytes)
      ? { kind: 'copy', bytes }
      : failure(upstreamFailed());
  }
  if (response.status === 400) {
    const bytes = await readCapped(response, ERROR_BODY_CAP_BYTES);
    const rejected = bytes === null ? null : upstreamRejected(bytes, fieldKeys);
    return rejected === null
      ? failure(upstreamFailed())
      : { kind: 'answer', response: rejected };
  }
  await response.body?.cancel();
  return failure(
    response.status === 429
      ? unavailable(NEGATIVE_TTL_SECONDS)
      : upstreamFailed(),
  );
}

async function exchange(
  route: Route,
  address: string,
  fieldKeys: ReadonlySet<string>,
  egress: Egress,
  client: AbortSignal,
): Promise<Outcome> {
  const timeout = AbortSignal.timeout(route.timeoutMs);
  try {
    const response = await egress(address, AbortSignal.any([timeout, client]));
    return await classify(route, fieldKeys, response);
  } catch (error) {
    return thrownOutcome(error, timeout, client);
  }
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
      await storeEntry(
        context.cache,
        negativeKeyOf(cacheKey),
        null,
        NEGATIVE_TTL_SECONDS,
        deps.now(),
      );
      return outcome.response;
  }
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
    const cacheKey = cacheKeyOf(url.pathname, upstream.query);
    const copy = await freshEntry(context.cache, cacheKey, deps.now());
    if (copy !== null) {
      return servedCopy(copy.response);
    }
    if (
      await hasFreshEntry(context.cache, negativeKeyOf(cacheKey), deps.now())
    ) {
      return unavailable(NEGATIVE_TTL_SECONDS);
    }
    const outcome = await exchange(
      route,
      upstream.url,
      upstream.fieldKeys,
      deps.egress,
      request.signal,
    );
    return settle(outcome, route, cacheKey, deps, context);
  };
}
