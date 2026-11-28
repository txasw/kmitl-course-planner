// One upstream exchange and what it came to. The address is fetched through the egress
// allowlist under the route's timeout, and the answer is classified: a body that
// passes its route's check is served and kept, a field error the upstream sent is
// passed on, and every other outcome is a failure the handler remembers for the
// search. A failure says whether it feeds the breaker's failure count, which only an
// upstream 5xx, a network error, and an upstream timeout do, and whether the upstream
// asked for a wait that opens the breaker at once, as a 429 or a 503 does. The
// upstream's own headers are dropped. The Worker never retries; a first upstream
// failure is a 502 the client retries, and an upstream that asked to wait or timed out
// is a 429 the client does not.

import { askedWaitSeconds } from './breaker';
import { passesCheck, readCapped } from './body';
import { NEGATIVE_TTL_SECONDS } from './edgeCache';
import { EgressRefusedError, type Egress } from './egress';
import {
  egressRefused,
  unavailable,
  upstreamFailed,
  upstreamRejected,
} from './errors';
import type { Route } from './routes';

/** The cap on an upstream field error body, which holds a few short messages. */
const ERROR_BODY_CAP_BYTES = 16 * 1024;

export type Outcome =
  | { readonly kind: 'copy'; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly kind: 'answer'; readonly response: Response }
  | {
      readonly kind: 'failure';
      readonly response: Response;
      /** Whether the failure feeds the breaker's failure count. */
      readonly counts: boolean;
      /** The seconds the upstream asked the breaker to stay open, if it asked. */
      readonly openSeconds: number | null;
    };

function failure(
  response: Response,
  counts: boolean,
  openSeconds: number | null = null,
): Outcome {
  return { kind: 'failure', response, counts, openSeconds };
}

// A timeout is told by the handler's own signal, not by the shape of the error, because
// the runtime may reject the fetch or error the body stream with a reason that is not an
// Error, and a timeout answered as a 502 would be retried by the client. A client that
// went away leaves nothing behind: no copy, no remembered failure, no count.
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
  return timeout.aborted
    ? failure(unavailable(NEGATIVE_TTL_SECONDS), true)
    : failure(upstreamFailed(), true);
}

async function classify(
  route: Route,
  fieldKeys: ReadonlySet<string>,
  response: Response,
  nowMs: number,
): Promise<Outcome> {
  const { status } = response;
  if (status === 200) {
    const bytes = await readCapped(response, route.capBytes);
    return bytes !== null && passesCheck(route, bytes)
      ? { kind: 'copy', bytes }
      : failure(upstreamFailed(), false);
  }
  if (status === 400) {
    const bytes = await readCapped(response, ERROR_BODY_CAP_BYTES);
    const rejected = bytes === null ? null : upstreamRejected(bytes, fieldKeys);
    return rejected === null
      ? failure(upstreamFailed(), false)
      : { kind: 'answer', response: rejected };
  }
  await response.body?.cancel();
  if (status === 429 || status === 503) {
    const asked = askedWaitSeconds(response.headers.get('Retry-After'), nowMs);
    return status === 429
      ? failure(unavailable(asked), false, asked)
      : failure(upstreamFailed(), true, asked);
  }
  return failure(upstreamFailed(), status >= 500 && status <= 599);
}

/** Fetch one upstream address and classify the answer. */
export async function exchange(
  route: Route,
  address: string,
  fieldKeys: ReadonlySet<string>,
  egress: Egress,
  client: AbortSignal,
  now: () => number,
): Promise<Outcome> {
  const timeout = AbortSignal.timeout(route.timeoutMs);
  try {
    const response = await egress(address, AbortSignal.any([timeout, client]));
    return await classify(route, fieldKeys, response, now());
  } catch (error) {
    return thrownOutcome(error, timeout, client);
  }
}
