// Synthetic edits of the host's route table for each companion page (ADR-0079, ADR-0081
// amendment of 2026-12-01): the page's route given another path, an entry for the page's
// path added before the page's own, written in other case with a trailing slash as the
// router still matches it, and the page's path added as an alias of another entry. Each
// must change that page's setup part. A staff route added before the page's own must
// change no part. Nothing here ships: the worker imports none of it.

import { stringsOf, text } from './locate.ts';
import { readBundle, type Bundle } from './module.ts';
import {
  FINGERPRINT_PAGES,
  PAGE_PATHS,
  type FingerprintPage,
} from './partIds.ts';
import {
  insertAfter,
  replaceAt,
  type NeutralEdit,
  type Probe,
} from './probeEdits.ts';

/** The index of the path literal of a page's route entry, or -1. */
function pathAt(bundle: Bundle, page: FingerprintPage): number {
  return (
    stringsOf(bundle, `"${PAGE_PATHS[page]}"`).find(
      (index) =>
        text(bundle, index - 2) === 'path' && text(bundle, index - 1) === ':',
    ) ?? -1
  );
}

/** The bundle with `entry` added to the route table just before the page's own entry. */
function beforeEntry(
  source: string,
  page: FingerprintPage,
  entry: string,
): string | null {
  const bundle = readBundle(source);
  const at = pathAt(bundle, page);
  const open = at < 0 ? -1 : (bundle.parents[at] ?? -1);
  return open < 0 ? null : insertAfter(source, bundle, open - 1, entry);
}

/** The bundle with the page's path added as an alias of the first other entry. */
function aliased(source: string, page: FingerprintPage): string | null {
  const bundle = readBundle(source);
  const at = pathAt(bundle, page);
  const own = at < 0 ? -1 : (bundle.parents[at] ?? -1);
  const table = own < 0 ? -1 : (bundle.parents[own] ?? -1);
  if (table < 0) return null;
  const close = bundle.pairs[table] ?? table;
  for (let entry = table + 1; entry < close; entry += 1) {
    if (
      entry !== own &&
      text(bundle, entry) === '{' &&
      bundle.parents[entry] === table
    ) {
      return insertAfter(source, bundle, entry, `alias:"${PAGE_PATHS[page]}",`);
    }
  }
  return null;
}

function routeProbes(page: FingerprintPage): Probe[] {
  const path = PAGE_PATHS[page];
  return [
    {
      id: `route:setup:${page}`,
      part: 'setup',
      page,
      describe: `the ${path} route given another path`,
      apply: (source) => {
        const bundle = readBundle(source);
        const at = pathAt(bundle, page);
        return at < 0 ? null : replaceAt(source, bundle, at, `"${path}_probe"`);
      },
    },
    {
      id: `shadow:setup:${page}`,
      part: 'setup',
      page,
      describe: `an entry for ${path} added before the page's own`,
      apply: (source) =>
        beforeEntry(
          source,
          page,
          `{path:"${path.toUpperCase()}/",name:"kcp_probe",component:kcpProbe},`,
        ),
    },
    {
      id: `alias:setup:${page}`,
      part: 'setup',
      page,
      describe: `${path} added as an alias of another entry`,
      apply: (source) => aliased(source, page),
    },
  ];
}

export const ROUTE_PROBES: readonly Probe[] =
  FINGERPRINT_PAGES.flatMap(routeProbes);

export const ROUTE_NEUTRAL_EDITS: readonly NeutralEdit[] =
  FINGERPRINT_PAGES.map((page) => ({
    id: `staffRoute:${page}`,
    describe: `a staff route added before the ${PAGE_PATHS[page]} entry`,
    apply: (source) =>
      beforeEntry(
        source,
        page,
        '{path:"/kcp_probe",name:"kcp_probe",component:kcpProbe},',
      ),
  }));
