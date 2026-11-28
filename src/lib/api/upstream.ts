// The KMITL address of every public course endpoint, built in this one module so the
// extension gateway and the site proxy request exactly the same upstream URLs. It
// imports only the origins, which keeps it free of storage, cache, and runtime code so
// the proxy can import it as is. The teach table query is set through URLSearchParams,
// so every value is percent encoded and no value can add a parameter of its own. The
// subject owner reference is a fixed literal built by hand, because its select, where,
// and order keys carry literal brackets and percent encoded JSON that URLSearchParams
// would encode a second time.

import { API_ORIGIN, REGIS_ORIGIN } from '../shell/hostTab';

/** The function name the teach table endpoint answers to. */
export const TEACH_TABLE_FUNCTION = 'get-teach-table-show';

const REGIS_API_PATH = '/api/';
const REGIS_API_BASE = `${REGIS_ORIGIN}${REGIS_API_PATH}`;
const TEACH_TABLE_URL = `${REGIS_API_BASE}?function=${TEACH_TABLE_FUNCTION}`;

/** The parameter free reference lists, by the name their cache keys use. */
export const REFERENCE_NAMES = [
  'faculty',
  'department',
  'curriculum',
  'subjectOwner',
  'currentTerm',
] as const;
export type ReferenceName = (typeof REFERENCE_NAMES)[number];

export interface ReferenceUpstream {
  /** The function name the request log and the audit context report. */
  readonly functionName: string;
  readonly url: string;
}

function referenceUpstream(
  functionName: string,
  url: string,
): ReferenceUpstream {
  return Object.freeze({ functionName, url });
}

function subjectOwnerUrl(): string {
  const where = encodeURIComponent(
    JSON.stringify({
      TEACH_TABLE_SUBJECT_TYPE_ID: '1',
      TEACH_TABLE_SUBJECT_OWNER_MAIN_PAGE: '1',
    }),
  );
  const order = encodeURIComponent(
    JSON.stringify({ TEACH_TABLE_SUBJECT_OWNER_NAME_MAIN_PAGE_TH: 'ASC' }),
  );
  return (
    `${API_ORIGIN}/reference/?function=get-reference` +
    '&table=TEACH_TABLE_SUBJECT_OWNER' +
    '&select[]=TEACH_TABLE_SUBJECT_OWNER_ID' +
    '&select[]=TEACH_TABLE_SUBJECT_OWNER_NAME_MAIN_PAGE_TH' +
    '&select[]=TEACH_TABLE_SUBJECT_OWNER_NAME_MAIN_PAGE_EN' +
    `&where[]=${where}` +
    `&order[]=${order}`
  );
}

// The current registration term lives on the regis host beside the teach table, not
// on the reference host. Level 1 is the bachelor level the curriculum list also uses.
// The table and each entry are frozen, because the proxy's egress allowlist and the
// client path mapping both read these addresses.
export const REFERENCE_UPSTREAMS: Readonly<
  Record<ReferenceName, ReferenceUpstream>
> = Object.freeze({
  faculty: referenceUpstream(
    'get-faculty',
    `${API_ORIGIN}/faculty/?function=get-faculty`,
  ),
  department: referenceUpstream(
    'get-registrar-department',
    `${API_ORIGIN}/department/?function=get-registrar-department`,
  ),
  curriculum: referenceUpstream(
    'get-curriculum',
    `${API_ORIGIN}/curriculum/?function=get-curriculum&LEVEL_ID=1`,
  ),
  subjectOwner: referenceUpstream('get-reference', subjectOwnerUrl()),
  currentTerm: referenceUpstream(
    'get-year-semester-now',
    `${REGIS_API_BASE}?function=get-year-semester-now&level_id=1`,
  ),
});

const FUNCTION_KEY = 'function';

/**
 * The teach table URL for a flat parameter map. The parameters follow the function in
 * the order given, so a caller that needs a canonical URL passes them sorted. A key
 * named function is skipped, so whatever map reaches this builder, the URL names the
 * teach table function and no other.
 */
export function teachTableUpstreamUrl(
  params: Readonly<Record<string, string>>,
): string {
  const url = new URL(TEACH_TABLE_URL);
  for (const [key, value] of Object.entries(params)) {
    if (key !== FUNCTION_KEY) {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

/**
 * The query parameters of a teach table URL without its function, or null when the
 * URL is not one: another origin or path, a fragment, or a function list other than
 * exactly the teach table function.
 */
export function teachTableUpstreamParams(
  address: string,
): URLSearchParams | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const functions = url.searchParams.getAll(FUNCTION_KEY);
  if (
    url.origin !== REGIS_ORIGIN ||
    url.pathname !== REGIS_API_PATH ||
    url.hash !== '' ||
    functions.length !== 1 ||
    functions[0] !== TEACH_TABLE_FUNCTION
  ) {
    return null;
  }
  const params = new URLSearchParams(url.searchParams);
  params.delete(FUNCTION_KEY);
  return params;
}
