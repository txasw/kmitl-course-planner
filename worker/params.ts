// The upstream address of one request, built only from constants and checked values.
// A reference route takes no query at all, so its frozen address is used as is. A teach
// table query passes the contract's strict schema for its mode, and the address is then
// rebuilt from the checked values in sorted key order through URLSearchParams, so every
// value is percent encoded and no request text is ever joined into the address.

import {
  parseTeachTableQuery,
  teachTableModeKeys,
} from '../src/lib/api/proxyContract';
import { teachTableUpstreamUrl } from '../src/lib/api/upstream';
import type { Route } from './routes';

const NO_FIELDS: ReadonlySet<string> = new Set();

export type UpstreamResult =
  | {
      readonly ok: true;
      readonly url: string;
      /** The keys an upstream field error may name in the answer. */
      readonly fieldKeys: ReadonlySet<string>;
    }
  | { readonly ok: false; readonly field: string };

/** The checked parameters in the code unit order URLSearchParams sorts by. */
export function sortedParams(
  params: Readonly<Record<string, string>>,
): Record<string, string> {
  const sorted = new URLSearchParams(params);
  sorted.sort();
  return Object.fromEntries(sorted);
}

/** The upstream address for a request on a route, or the field that refused it. */
export function upstreamFor(
  route: Route,
  url: URL,
  nowMs: number,
): UpstreamResult {
  if (route.kind === 'reference') {
    return url.search === ''
      ? { ok: true, url: route.upstreamUrl, fieldKeys: NO_FIELDS }
      : { ok: false, field: 'query' };
  }
  const parsed = parseTeachTableQuery(url.search, nowMs);
  if (!parsed.ok) {
    return parsed;
  }
  return {
    ok: true,
    url: teachTableUpstreamUrl(sortedParams(parsed.params)),
    fieldKeys: teachTableModeKeys(parsed.params.mode ?? ''),
  };
}
