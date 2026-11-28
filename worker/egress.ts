// The one module that reaches the network. Before any call it checks the address
// against a frozen allowlist: the five reference addresses exactly, and for the teach
// table the registrar origin, the path /api/, the one teach table function, and a query
// that passes the contract again and is in the canonical sorted form the Worker builds.
// Anything else is refused with no network call. The request is new: a GET with only
// an Accept header, no redirect following, no cache, and a timeout, so no header of the
// browser's request, its cookies, referrer, origin, or address, is ever passed on.

import { parseTeachTableQuery } from '../src/lib/api/proxyContract';
import {
  REFERENCE_NAMES,
  REFERENCE_UPSTREAMS,
  teachTableUpstreamParams,
  teachTableUpstreamUrl,
} from '../src/lib/api/upstream';
import { sortedParams } from './params';

/** Fetch one allowlisted upstream address, waiting at most the given time. */
export type Egress = (address: string, timeoutMs: number) => Promise<Response>;

export class EgressRefusedError extends Error {
  override readonly name = 'EgressRefusedError';
}

const REFERENCE_URLS: ReadonlySet<string> = new Set(
  REFERENCE_NAMES.map((name) => REFERENCE_UPSTREAMS[name].url),
);

/** Whether the Worker may send a request to this address at the given time. */
export function isAllowedUpstream(address: string, nowMs: number): boolean {
  if (REFERENCE_URLS.has(address)) {
    return true;
  }
  const params = teachTableUpstreamParams(address);
  if (params === null) {
    return false;
  }
  const parsed = parseTeachTableQuery(params.toString(), nowMs);
  return (
    parsed.ok && teachTableUpstreamUrl(sortedParams(parsed.params)) === address
  );
}

/** An egress over the given fetch that refuses every address off the allowlist. */
export function createEgress(inner: typeof fetch, now: () => number): Egress {
  return (address, timeoutMs) => {
    if (!isAllowedUpstream(address, now())) {
      return Promise.reject(new EgressRefusedError(address));
    }
    return inner(
      new Request(address, {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Accept: 'application/json' },
      }),
    );
  };
}

/** The egress the deployed Worker uses, over the runtime's own fetch. */
export const egress: Egress = createEgress(
  (input, init) => fetch(input, init),
  Date.now,
);
