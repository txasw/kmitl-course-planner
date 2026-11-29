// Reading and checking an upstream body. A body is read under a byte cap: a declared
// length over the cap is refused before any byte is read. A plain body whose declared
// length is within the cap is read natively in one call, because a JavaScript loop over
// a body of megabytes reads hundreds of small chunks and alone costs most of the Workers
// Free CPU limit. That read passes through the runtime's fixed length stream, which
// errors as soon as more bytes arrive than were declared, so the declared length bounds
// the memory the read can take however the upstream frames the body. Any other body is
// counted chunk by chunk and cancelled as soon as it passes the cap, so an oversized or
// endless body never fills the isolate's memory.
// The teach table body is then checked by its bytes alone, never decoded, because the
// Workers Free CPU limit cannot parse a payload of megabytes; the browser validates it in
// full. A reference body is small and is parsed and checked with the shared schema the
// extension uses.

import type { Route } from './routes';

const BYTE_ORDER_MARK = [0xef, 0xbb, 0xbf];
const OPEN_BRACKET = 0x5b;
const CLOSE_BRACKET = 0x5d;
const WHITESPACE: ReadonlySet<number> = new Set([0x20, 0x09, 0x0a, 0x0d]);

const DECIMAL_DIGITS = /^[0-9]+$/;

/** The declared length, or null when the header is absent or not a plain count. */
function declaredLength(response: Response): number | null {
  const value = response.headers.get('Content-Length');
  return value !== null && DECIMAL_DIGITS.test(value) ? Number(value) : null;
}

/**
 * Whether the body arrives as sent. The runtime decodes a compressed body on read, so
 * a declared length then counts the compressed bytes and the decoded body can be far
 * larger.
 */
function isUnencoded(response: Response): boolean {
  const encoding = response.headers.get('Content-Encoding');
  return encoding === null || encoding.toLowerCase() === 'identity';
}

/** Read the stream counting its bytes, and cancel it once it passes the cap. */
async function readCounted(
  body: ReadableStream<Uint8Array>,
  capBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > capBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Read exactly the declared number of bytes natively. A body longer or shorter than
 * declared errors the read, as a broken stream does, so it is never kept.
 */
async function readDeclared(
  body: ReadableStream<Uint8Array>,
  declared: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const bounded = body.pipeThrough(new FixedLengthStream(declared));
  return new Uint8Array(await new Response(bounded).arrayBuffer());
}

/** The body bytes, or null when the body is over the cap. */
export async function readCapped(
  response: Response,
  capBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = declaredLength(response);
  if (declared !== null && declared > capBytes) {
    await response.body?.cancel();
    return null;
  }
  if (response.body === null) {
    return new Uint8Array(0);
  }
  if (declared === null || !isUnencoded(response)) {
    return readCounted(response.body, capBytes);
  }
  // The stream already holds the read to the declared length; the size is checked once
  // more so the cap holds on its own.
  const bytes = await readDeclared(response.body, declared);
  return bytes.byteLength > capBytes ? null : bytes;
}

function startsWithByteOrderMark(bytes: Uint8Array): boolean {
  return BYTE_ORDER_MARK.every((byte, index) => bytes[index] === byte);
}

/**
 * Whether the bytes look like one JSON array: after an optional byte order mark and
 * whitespace the first byte is an opening bracket, and the last byte that is not
 * whitespace is a closing bracket.
 */
export function looksLikeJsonArray(bytes: Uint8Array): boolean {
  let start = startsWithByteOrderMark(bytes) ? BYTE_ORDER_MARK.length : 0;
  while (start < bytes.length && WHITESPACE.has(bytes[start] ?? 0)) {
    start += 1;
  }
  let end = bytes.length - 1;
  while (end > start && WHITESPACE.has(bytes[end] ?? 0)) {
    end -= 1;
  }
  return (
    end > start && bytes[start] === OPEN_BRACKET && bytes[end] === CLOSE_BRACKET
  );
}

/** The JSON value of a body, or undefined when it is not JSON. */
export function parsedJson(bytes: Uint8Array): unknown {
  try {
    // The decoder drops a leading byte order mark, as the browser's text reader does.
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

/** Whether an upstream 200 body may be served on its route. */
export function passesCheck(route: Route, bytes: Uint8Array): boolean {
  return route.kind === 'teachTable'
    ? looksLikeJsonArray(bytes)
    : route.schema.safeParse(parsedJson(bytes)).success;
}
