// The /api handler, version 1 of the proxy contract. It refuses in a fixed order: a
// method other than GET, a path that is not a route, a request without the client
// header or from another site, and a query the contract refuses. Only then does it build
// the upstream address from constants and checked values, fetch it through the egress
// allowlist, and classify the answer. The upstream's own headers are dropped, the body
// is served only when it passes its route's check, and every other outcome is one of
// the contract's JSON answers. The Worker never retries; a first upstream failure is a
// 502 the client retries, and an upstream that asked to wait or timed out is a 429 the
// client does not.

import { CLIENT_HEADER, CLIENT_ID } from '../src/lib/api/proxyContract';
import { passesCheck, readCapped } from './body';
import { EgressRefusedError, type Egress } from './egress';
import {
  badRequest,
  egressRefused,
  forbidden,
  methodNotAllowed,
  notFound,
  upstreamFailed,
  upstreamRejected,
  upstreamUnavailable,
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

// A timeout is told by the handler's own signal, not by the shape of the error, because
// the runtime may reject the fetch or error the body stream with a reason that is not an
// Error, and a timeout answered as a 502 would be retried by the client.
function failureFor(error: unknown, timeout: AbortSignal): Response {
  if (error instanceof EgressRefusedError) {
    return egressRefused();
  }
  return timeout.aborted ? upstreamUnavailable() : upstreamFailed();
}

async function classify(
  route: Route,
  fieldKeys: ReadonlySet<string>,
  response: Response,
): Promise<Response> {
  if (response.status === 200) {
    const bytes = await readCapped(response, route.capBytes);
    return bytes !== null && passesCheck(route, bytes)
      ? new Response(bytes, { status: 200, headers: apiHeaders() })
      : upstreamFailed();
  }
  if (response.status === 400) {
    const bytes = await readCapped(response, ERROR_BODY_CAP_BYTES);
    return (
      (bytes === null ? null : upstreamRejected(bytes, fieldKeys)) ??
      upstreamFailed()
    );
  }
  await response.body?.cancel();
  return response.status === 429 ? upstreamUnavailable() : upstreamFailed();
}

async function forward(
  route: Route,
  address: string,
  fieldKeys: ReadonlySet<string>,
  egress: Egress,
): Promise<Response> {
  const timeout = AbortSignal.timeout(route.timeoutMs);
  try {
    const response = await egress(address, timeout);
    return await classify(route, fieldKeys, response);
  } catch (error) {
    return failureFor(error, timeout);
  }
}

/** The handler for every request under /api. */
export function createHandler(
  deps: HandlerDeps,
): (request: Request) => Promise<Response> {
  return async (request) => {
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
    return forward(route, upstream.url, upstream.fieldKeys, deps.egress);
  };
}
