// Prints the fingerprint of saved host app bundles for the host check (ADR-0079,
// ADR-0081), with the same extraction the background worker runs, so the recorded table
// and the worker never fork. It reads each bundle as text and evaluates none of it. For
// each bundle and each companion page it prints every part's hash and whether that page
// matches a build recorded for it in src/lib/regis/fingerprint/recorded.ts, then prints,
// per page, the bundles grouped by identical fingerprints as entries for that table.
// With --prove it also applies each synthetic edit in
// src/lib/regis/fingerprint/probes.ts to every bundle and fails unless each edit changes
// the part it is in on the page it names, and applies each neutral edit of the App shell
// in src/lib/regis/fingerprint/shellProbes.ts and of the API classes in
// src/lib/regis/fingerprint/apiProbes.ts and fails unless each changes no part of either
// page. Run it on a new build after a review:
//
//   node scripts/host-fingerprint.mjs [--prove] path/to/app.<hash>.js ...
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { API_NEUTRAL_EDITS } from '../src/lib/regis/fingerprint/apiProbes.ts';
import {
  compareFingerprint,
  fingerprintScript,
} from '../src/lib/regis/fingerprint/fingerprint.ts';
import {
  FINGERPRINT_PAGES,
  PART_IDS,
  pageParts,
} from '../src/lib/regis/fingerprint/partIds.ts';
import { probePages } from '../src/lib/regis/fingerprint/probeEdits.ts';
import { PROBES } from '../src/lib/regis/fingerprint/probes.ts';
import { RECORDED_BUILDS } from '../src/lib/regis/fingerprint/recorded.ts';
import { NEUTRAL_EDITS } from '../src/lib/regis/fingerprint/shellProbes.ts';
import { WRITE_DIGESTS } from '../src/lib/regis/fingerprint/writes.ts';

const args = process.argv.slice(2);
const prove = args.includes('--prove');
const paths = args.filter((arg) => arg !== '--prove');
if (paths.length === 0) {
  console.error('host fingerprint: name at least one saved app bundle');
  process.exit(1);
}

let failed = false;
const groups = new Map(FINGERPRINT_PAGES.map((page) => [page, new Map()]));

/** The page and part pairs whose hash differs between two page fingerprints. */
function changedParts(before, after) {
  if (after === null) return ['unreadable'];
  return FINGERPRINT_PAGES.flatMap((page) =>
    PART_IDS.filter((part) => after[page]?.[part] !== before[page]?.[part]).map(
      (part) => `${page}.${part}`,
    ),
  );
}

for (const path of paths) {
  const name = basename(path);
  const source = readFileSync(path, 'utf8');
  const fingerprints = await fingerprintScript(source);
  if (fingerprints === null) {
    console.log(`${name}: unreadable`);
    failed = true;
    continue;
  }
  for (const page of FINGERPRINT_PAGES) {
    const fingerprint = fingerprints[page];
    if (fingerprint === undefined) {
      console.log(`${name} ${page}: page components not found`);
      continue;
    }
    const verdict = compareFingerprint(
      fingerprint,
      RECORDED_BUILDS[page],
      pageParts(page),
    );
    console.log(
      `${name} ${page}: ${
        verdict.status === 'verified'
          ? `matches the recorded ${verdict.build}`
          : `differs from every recorded build in ${verdict.parts.join(', ')}`
      }`,
    );
    for (const part of pageParts(page)) {
      console.log(`  ${part.padEnd(16)} ${fingerprint[part] ?? 'absent'}`);
    }
    const byPage = groups.get(page);
    const key = JSON.stringify(fingerprint);
    byPage.set(key, [...(byPage.get(key) ?? []), name]);
  }
  if (!prove) continue;
  for (const probe of PROBES) {
    const edited = await probe.apply(source, WRITE_DIGESTS);
    if (edited === null) {
      console.log(`  probe ${probe.id}: no anchor in this bundle`);
      continue;
    }
    const changed = changedParts(fingerprints, await fingerprintScript(edited));
    const flips =
      changed.includes('unreadable') ||
      probePages(probe).every((page) =>
        changed.includes(`${page}.${probe.part}`),
      );
    if (!flips) failed = true;
    console.log(
      `  probe ${probe.id} (${probe.describe}): ${flips ? 'changes' : 'MISSED'} ${changed.join(', ')}`,
    );
  }
  for (const edit of [...NEUTRAL_EDITS, ...API_NEUTRAL_EDITS]) {
    const edited = await edit.apply(source, WRITE_DIGESTS);
    if (edited === null) {
      console.log(`  neutral ${edit.id}: no anchor in this bundle`);
      continue;
    }
    const changed = changedParts(fingerprints, await fingerprintScript(edited));
    if (changed.length > 0) failed = true;
    console.log(
      `  neutral ${edit.id} (${edit.describe}): ${
        changed.length === 0
          ? 'keeps every part'
          : `CHANGED ${changed.join(', ')}`
      }`,
    );
  }
}

for (const page of FINGERPRINT_PAGES) {
  console.log(`\nEntries for recorded.ts, ${page}:`);
  for (const [key, builds] of groups.get(page)) {
    console.log(JSON.stringify({ builds, parts: JSON.parse(key) }, null, 2));
  }
}
if (failed) process.exit(1);
