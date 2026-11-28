// The JSON answers the Worker sends in place of a course payload. A body reflects
// nothing the request or the upstream made up: a refused query names its field with the
// fixed text invalid, and an upstream field error passes on only the keys the search
// mode takes and only the two messages the registrar is known to send, so the subject
// id length message still reaches the search form. Every other message reads rejected.

import { z } from 'zod';
import {
  PROXY_ANSWERS,
  type ProxyErrorCode,
} from '../src/lib/api/proxyContract';
import { parsedJson } from './body';
import { apiHeaders } from './headers';

interface Answer {
  readonly status: number;
  readonly error: ProxyErrorCode;
}

type FieldErrors = Record<string, string[]>;

/** How long a client waits after a try later answer that came from the upstream. */
const UPSTREAM_RETRY_AFTER_SECONDS = 15;

const KNOWN_MESSAGES: ReadonlySet<string> = new Set([
  'length is not equal 8',
  'not integer',
]);
const OTHER_MESSAGE = 'rejected';

function answer(
  { status, error }: Answer,
  headers: Readonly<Record<string, string>> = {},
  message?: FieldErrors,
): Response {
  const body = message === undefined ? { error } : { error, message };
  return new Response(JSON.stringify(body), {
    status,
    headers: apiHeaders(headers),
  });
}

export function notFound(): Response {
  return answer(PROXY_ANSWERS.notFound);
}

export function methodNotAllowed(): Response {
  return answer(PROXY_ANSWERS.methodNotAllowed, { Allow: 'GET' });
}

export function forbidden(): Response {
  return answer(PROXY_ANSWERS.forbidden);
}

export function badRequest(field: string): Response {
  return answer(PROXY_ANSWERS.badRequest, {}, { [field]: ['invalid'] });
}

export function egressRefused(): Response {
  return answer(PROXY_ANSWERS.egressRefused);
}

/** A first upstream failure, which the client retries. */
export function upstreamFailed(): Response {
  return answer(PROXY_ANSWERS.upstreamFailed);
}

/** An upstream that asked to wait or did not answer in time, which the client does not retry. */
export function upstreamUnavailable(): Response {
  return answer(PROXY_ANSWERS.unavailableLater, {
    'Retry-After': String(UPSTREAM_RETRY_AFTER_SECONDS),
  });
}

const fieldErrorsSchema = z.record(z.string(), z.array(z.string()));

// The registrar sends a field error either wrapped in message, as for the subject id
// length, or bare, as for the class year.
const upstreamErrorBodySchema = z.union([
  z.object({ message: fieldErrorsSchema }).transform((body) => body.message),
  fieldErrorsSchema,
]);

/**
 * The 400 answer for an upstream field error body, or null when the body names no
 * field the search mode takes, which the caller treats as an upstream failure.
 */
export function upstreamRejected(
  body: Uint8Array,
  fieldKeys: ReadonlySet<string>,
): Response | null {
  const parsed = upstreamErrorBodySchema.safeParse(parsedJson(body));
  if (!parsed.success) {
    return null;
  }
  const message: FieldErrors = {};
  for (const [field, messages] of Object.entries(parsed.data)) {
    if (fieldKeys.has(field)) {
      message[field] = messages.map((text) =>
        KNOWN_MESSAGES.has(text) ? text : OTHER_MESSAGE,
      );
    }
  }
  return Object.keys(message).length === 0
    ? null
    : answer(PROXY_ANSWERS.upstreamRejected, {}, message);
}
