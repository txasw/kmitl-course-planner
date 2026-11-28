// Version 1 of the contract between the web app and the site proxy that forwards the
// public course endpoints: the proxy paths, the client header, the error codes and
// their statuses, and the teach table parameters the proxy accepts. The contract only
// grows. A route or a field may be added, nothing is renamed or narrowed, and the
// client id stays accepted, because a tab opened before a deploy keeps sending it; a
// breaking change takes a new path prefix and a record amendment.
//
// The parameter schema is derived from the protocol's teach table query, so the key
// set of each mode cannot fork from what the search forms build. Each key carries a
// format, and the record below must name every key, which the typecheck enforces. A
// format only bounds the characters a value may hold: cross rules between the flags
// and their sentinels stay with the upstream, so older plans keep replaying.

import { z } from 'zod';
import {
  teachTableQuerySchema,
  type TeachTableQuery,
} from '../messaging/protocol';
import {
  EARLIEST_BUDDHIST_YEAR,
  toBuddhistYear,
} from '../routing/academicTerms';
import type { ReferenceName } from './upstream';

/** The header every proxy request carries, and the one client id version 1 accepts. */
export const CLIENT_HEADER = 'KCP-Client';
export const CLIENT_ID = 'web-1';

export const TEACH_TABLE_PROXY_PATH = '/api/teach-table';

export const REFERENCE_PROXY_PATHS: Readonly<Record<ReferenceName, string>> =
  Object.freeze({
    faculty: '/api/ref/faculty',
    department: '/api/ref/department',
    curriculum: '/api/ref/curriculum',
    subjectOwner: '/api/ref/subject-owner',
    currentTerm: '/api/ref/current-term',
  });

/** The longest raw teach table query the proxy reads, without its question mark. */
export const MAX_QUERY_LENGTH = 512;

/** The error field of every JSON body the proxy sends in place of a course payload. */
export const PROXY_ERROR_CODES = [
  'bad_request',
  'upstream_rejected',
  'forbidden',
  'not_found',
  'method_not_allowed',
  'busy',
  'unavailable',
  'egress_refused',
] as const;
export type ProxyErrorCode = (typeof PROXY_ERROR_CODES)[number];

interface ProxyAnswer {
  status: number;
  error: ProxyErrorCode;
}

/**
 * Every answer the proxy gives in place of a course payload. Each answer that means
 * try later is a 429 with a Retry-After header, which the shared fetch policy never
 * retries, so it costs one request; only a first upstream failure is a 502, which
 * the client retries.
 */
export const PROXY_ANSWERS = Object.freeze({
  badRequest: { status: 400, error: 'bad_request' },
  upstreamRejected: { status: 400, error: 'upstream_rejected' },
  forbidden: { status: 403, error: 'forbidden' },
  notFound: { status: 404, error: 'not_found' },
  methodNotAllowed: { status: 405, error: 'method_not_allowed' },
  busy: { status: 429, error: 'busy' },
  unavailableLater: { status: 429, error: 'unavailable' },
  egressRefused: { status: 500, error: 'egress_refused' },
  upstreamFailed: { status: 502, error: 'unavailable' },
} satisfies Record<string, ProxyAnswer>);

type KeysOf<T> = T extends unknown ? keyof T : never;
type TeachTableKey = Exclude<KeysOf<TeachTableQuery>, 'mode'>;

const FLAG = /^(true|false)$/;

const FORMATS: Readonly<Record<TeachTableKey, RegExp>> = {
  selected_year: /^25[6-9][0-9]$/,
  selected_semester: /^[123]$/,
  selected_faculty: /^[0-9]{2}$/,
  selected_department: /^[0-9]{2}$/,
  selected_curriculum: /^([0-9]{1,3}|x)$/,
  selected_class_year: /^[0-8]$/,
  selected_subject_id: /^[0-9]{8}$/,
  selected_subject_owner_id: /^[0-9]{1,3}$/,
  search_all_faculty: FLAG,
  search_all_department: FLAG,
  search_all_curriculum: FLAG,
  search_all_class_year: FLAG,
};

const FORMAT_BY_KEY: ReadonlyMap<string, RegExp> = new Map(
  Object.entries(FORMATS),
);

// A key of the protocol query with no format would mean the two had drifted, which
// the typecheck already refuses, so this throw only fires on a broken build.
function formatOf(key: string): z.ZodString {
  const format = FORMAT_BY_KEY.get(key);
  if (format === undefined) {
    throw new Error(`no proxy format for the query key ${key}`);
  }
  return z.string().regex(format);
}

function paramsShape(
  shape: Readonly<Record<string, z.ZodType>>,
): Record<string, z.ZodType> {
  const params: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(shape)) {
    if (key === 'mode') {
      params[key] = field;
      continue;
    }
    const format = formatOf(key);
    params[key] = field instanceof z.ZodOptional ? format.optional() : format;
  }
  return params;
}

const MODE_KEYS: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  teachTableQuerySchema.options.map((option) => [
    option.shape.mode.value,
    new Set(Object.keys(option.shape)),
  ]),
);

const NO_KEYS: ReadonlySet<string> = new Set();

/**
 * Every key a mode's query may carry, the mode itself included, or none for a name
 * that is not a mode. The proxy passes on an upstream field error only for these
 * keys, so its answer never repeats a field name the upstream made up.
 */
export function teachTableModeKeys(mode: string): ReadonlySet<string> {
  return MODE_KEYS.get(mode) ?? NO_KEYS;
}

/** The strict parameter schema of each mode, keyed by the mode name. */
const MODE_SCHEMAS: ReadonlyMap<string, z.ZodType> = new Map(
  teachTableQuerySchema.options.map((option) => [
    option.shape.mode.value,
    z.strictObject(paramsShape(option.shape)),
  ]),
);

// The forms offer up to the next year of the device's own calendar, and a device may
// keep any time zone. The newest year any zone can offer turns first at UTC+14, the
// earliest New Year on Earth, so the bound follows that calendar and no form is
// refused the year it offers, in whatever time zone it runs.
const EARLIEST_ZONE_OFFSET_MS = 14 * 60 * 60 * 1000;

function newestOfferedYear(nowMs: number): number {
  return (
    toBuddhistYear(new Date(nowMs + EARLIEST_ZONE_OFFSET_MS).getUTCFullYear()) +
    1
  );
}

/** A refused teach table query names the one field at fault, or the whole query. */
export type TeachTableParamsResult =
  { ok: true; params: Record<string, string> } | { ok: false; field: string };

const REFUSED_QUERY: TeachTableParamsResult = { ok: false, field: 'query' };

// A refusal names a field only when it is a key the contract defines, so the answer
// never repeats a name the request made up.
function refusedField(path: readonly PropertyKey[]): TeachTableParamsResult {
  const [key] = path;
  return typeof key === 'string' && (key === 'mode' || FORMAT_BY_KEY.has(key))
    ? { ok: false, field: key }
    : REFUSED_QUERY;
}

/**
 * Read a raw teach table query string, with or without its question mark, into the
 * flat parameters the upstream takes. It refuses a query over the length cap, a
 * repeated key, an empty value, an unknown mode or key, a value outside its format,
 * and a year outside the span the search forms offer at the given time.
 */
export function parseTeachTableQuery(
  search: string,
  nowMs: number,
): TeachTableParamsResult {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  // URLSearchParams drops one more leading question mark, so a second one is refused
  // here rather than read as the start of the query.
  if (raw.length > MAX_QUERY_LENGTH || raw.startsWith('?')) {
    return REFUSED_QUERY;
  }
  // A Map holds every key as data, so a key such as __proto__ is never swallowed by
  // the prototype setter and reaches the strict schema, which refuses it.
  const entries = new Map<string, string>();
  for (const [key, value] of new URLSearchParams(raw)) {
    if (entries.has(key) || value === '') {
      return REFUSED_QUERY;
    }
    entries.set(key, value);
  }
  const params: Record<string, string> = Object.fromEntries(entries);
  const schema = MODE_SCHEMAS.get(entries.get('mode') ?? '');
  if (schema === undefined) {
    return { ok: false, field: 'mode' };
  }
  const parsed = schema.safeParse(params);
  if (!parsed.success) {
    return refusedField(parsed.error.issues[0]?.path ?? []);
  }
  const year = Number(params.selected_year);
  if (year < EARLIEST_BUDDHIST_YEAR || year > newestOfferedYear(nowMs)) {
    return { ok: false, field: 'selected_year' };
  }
  return { ok: true, params };
}
