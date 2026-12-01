// The fingerprint of a host app bundle (ADR-0079, ADR-0081), one per companion page: the
// SHA-256 of the canonical text of each part that page depends on, and whether it equals
// the fingerprint recorded for that page from a build KCP was tested against. A page
// whose components KCP cannot place in one module has no fingerprint, and a bundle KCP
// cannot tokenize, or where neither page can be placed, has none at all. A page's
// fingerprint matches a recorded build of that page only when it has the same parts and
// every part's hash is equal; otherwise the verdict names the parts that differ from the
// closest recorded build, for the debug build's diagnostics. A verdict is of one page
// alone, so a build verified for one page is not taken as verified for the other.

import { sha256 } from './digest.ts';
import { labelsText } from './labels.ts';
import { readBundle, type Bundle } from './module.ts';
import {
  FINGERPRINT_PAGES,
  PART_IDS,
  type FingerprintPage,
  type PartId,
} from './partIds.ts';
import { locateParts } from './parts.ts';
import { TokenError } from './tokens.ts';
import { WRITE_DIGESTS, writeReferences } from './writes.ts';

/**
 * The version of the extraction and the canonical text. A change to either changes
 * every fingerprint, so the recorded table and any stored fingerprint are of a version.
 * Version 6 reads an API class with only the methods a part names and labels bindings by
 * their first use in each definition written (apiClasses.ts), and its setup reads every
 * route entry the router may take for the page's path (routes.ts).
 */
export const FINGERPRINT_VERSION = 6;

/** The parts that run around the pages, whose message keys are no label KCP matches. */
const NO_LABELS: ReadonlySet<string> = new Set(['store', 'setup']);

export type Fingerprint = Partial<Record<PartId, string>>;

/** The fingerprint of each page KCP could read in a bundle; a page it could not is left out. */
export type PageFingerprints = Partial<Record<FingerprintPage, Fingerprint>>;

export type PageTexts = Partial<
  Record<FingerprintPage, Partial<Record<PartId, string>>>
>;

export interface RecordedBuild {
  /** The app script names of the tested builds that share this fingerprint. */
  builds: readonly string[];
  parts: Fingerprint;
}

/** The recorded builds of each page, which a fingerprint of that page is compared with. */
export type RecordedBuilds = Readonly<
  Record<FingerprintPage, readonly RecordedBuild[]>
>;

export type FingerprintVerdict =
  | { status: 'verified'; build: string }
  | { status: 'mismatch'; parts: PartId[] };

/** The canonical text of each part of one page, with the page's labels. */
function pageTexts(
  bundle: Bundle,
  source: string,
  writes: readonly number[],
  page: FingerprintPage,
): Partial<Record<PartId, string>> | null {
  const located = locateParts(bundle, writes, page);
  if (located === null) return null;
  const texts: Partial<Record<PartId, string>> = { ...located.texts };
  // The labels are the ones the page shows, so the store and the setup name none.
  const pages = Object.entries(located.texts)
    .filter(([part]) => !NO_LABELS.has(part))
    .map(([, text]) => text);
  texts.labels = labelsText(
    bundle,
    located.module,
    source,
    located.catalogs,
    pages,
  );
  return texts;
}

/** The canonical text of each part of each page found in an app bundle, or null. */
export async function partTexts(
  source: string,
  writeDigests: ReadonlySet<string> = WRITE_DIGESTS,
): Promise<PageTexts | null> {
  let bundle: Bundle;
  try {
    bundle = readBundle(source);
  } catch (error) {
    if (error instanceof TokenError) return null;
    throw error;
  }
  const writes = await writeReferences(bundle, writeDigests);
  const texts: PageTexts = {};
  for (const page of FINGERPRINT_PAGES) {
    const found = pageTexts(bundle, source, writes, page);
    if (found !== null) texts[page] = found;
  }
  return Object.keys(texts).length === 0 ? null : texts;
}

/**
 * The fingerprint of each page of an app bundle, or null when KCP cannot read it. The
 * write digests are the registration write endpoints; a test passes its own to see a
 * write it names.
 */
export async function fingerprintScript(
  source: string,
  writeDigests: ReadonlySet<string> = WRITE_DIGESTS,
): Promise<PageFingerprints | null> {
  const texts = await partTexts(source, writeDigests);
  if (texts === null) return null;
  const fingerprints: PageFingerprints = {};
  for (const page of FINGERPRINT_PAGES) {
    const own = texts[page];
    if (own === undefined) continue;
    const fingerprint: Fingerprint = {};
    for (const part of PART_IDS) {
      const text = own[part];
      if (text !== undefined) fingerprint[part] = await sha256(text);
    }
    fingerprints[page] = fingerprint;
  }
  return fingerprints;
}

/** The parts whose hash or presence differs between two fingerprints. */
function differing(left: Fingerprint, right: Fingerprint): PartId[] {
  return PART_IDS.filter((part) => left[part] !== right[part]);
}

/**
 * Whether a page's fingerprint equals one recorded for that page, and if not, which
 * parts differ. With nothing recorded, every part of the page differs.
 */
export function compareFingerprint(
  fingerprint: Fingerprint,
  recorded: readonly RecordedBuild[],
  parts: readonly PartId[] = PART_IDS,
): FingerprintVerdict {
  let closest: PartId[] | null = null;
  for (const build of recorded) {
    const differs = differing(fingerprint, build.parts);
    if (differs.length === 0) {
      return { status: 'verified', build: build.builds[0] ?? '' };
    }
    if (closest === null || differs.length < closest.length) closest = differs;
  }
  return { status: 'mismatch', parts: closest ?? [...parts] };
}
