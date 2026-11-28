// The six exact /api paths the Worker answers, version 1 of the proxy contract. A path
// is looked up as the runtime hands it over, with no decoding, trimming, or prefix
// rule, so an encoded, doubled, or suffixed path is simply not a route. Each reference
// route names its frozen upstream address, which no request value ever reaches, and the
// schema its body must pass before it is served. The teach table route builds its
// address from the checked query and is held to a byte check instead, since parsing a
// payload of megabytes would overrun the Worker's CPU limit.

import type { z } from 'zod';
import {
  REFERENCE_PROXY_PATHS,
  TEACH_TABLE_PROXY_PATH,
} from '../src/lib/api/proxyContract';
import {
  REFERENCE_NAMES,
  REFERENCE_UPSTREAMS,
  type ReferenceName,
} from '../src/lib/api/upstream';
import {
  currentTermSchema,
  curriculumListSchema,
  departmentListSchema,
  facultyListSchema,
  subjectOwnerListSchema,
} from '../src/lib/domain/schemas';

const KIB = 1024;
const MIB = 1024 * KIB;

// Each upstream wait sits under the client's own timeout for that request, so the
// client always reads the Worker's answer rather than timing out first.
const TEACH_TABLE_TIMEOUT_MS = 43_000;
const REFERENCE_TIMEOUT_MS = 13_000;

// A teach table copy lives a minute, short enough for seat counts to stay current. A
// reference list changes a few times a year, and it was checked against its schema,
// so its copy lives a day.
const TEACH_TABLE_TTL_SECONDS = 60;
const REFERENCE_TTL_SECONDS = 24 * 60 * 60;

export interface ReferenceRoute {
  readonly kind: 'reference';
  readonly upstreamUrl: string;
  readonly timeoutMs: number;
  readonly capBytes: number;
  readonly ttlSeconds: number;
  readonly schema: z.ZodType;
}

export interface TeachTableRoute {
  readonly kind: 'teachTable';
  readonly timeoutMs: number;
  readonly capBytes: number;
  readonly ttlSeconds: number;
}

export type Route = ReferenceRoute | TeachTableRoute;

// The largest reference list, the curriculum list, is about 207 KB, and the current
// term is one small object, so each cap leaves room without admitting a bloated body.
const REFERENCE_CHECKS: Readonly<
  Record<
    ReferenceName,
    { readonly schema: z.ZodType; readonly capBytes: number }
  >
> = {
  faculty: { schema: facultyListSchema, capBytes: MIB },
  department: { schema: departmentListSchema, capBytes: MIB },
  curriculum: { schema: curriculumListSchema, capBytes: MIB },
  subjectOwner: { schema: subjectOwnerListSchema, capBytes: MIB },
  currentTerm: { schema: currentTermSchema, capBytes: 16 * KIB },
};

const TEACH_TABLE_ROUTE: TeachTableRoute = Object.freeze({
  kind: 'teachTable',
  timeoutMs: TEACH_TABLE_TIMEOUT_MS,
  capBytes: 8 * MIB,
  ttlSeconds: TEACH_TABLE_TTL_SECONDS,
});

const ROUTES: ReadonlyMap<string, Route> = new Map<string, Route>([
  [TEACH_TABLE_PROXY_PATH, TEACH_TABLE_ROUTE],
  ...REFERENCE_NAMES.map((name): [string, Route] => [
    REFERENCE_PROXY_PATHS[name],
    Object.freeze({
      kind: 'reference',
      upstreamUrl: REFERENCE_UPSTREAMS[name].url,
      timeoutMs: REFERENCE_TIMEOUT_MS,
      ttlSeconds: REFERENCE_TTL_SECONDS,
      ...REFERENCE_CHECKS[name],
    }),
  ]),
]);

/** The route of an exact request path, or undefined when the path is not one. */
export function routeFor(pathname: string): Route | undefined {
  return ROUTES.get(pathname);
}
