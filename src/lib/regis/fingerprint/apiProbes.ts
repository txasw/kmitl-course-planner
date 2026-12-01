// Synthetic edits of the host's API classes (ADR-0079, ADR-0081 amendment of
// 2026-12-01): an added call in the API method each page's add subject card calls, which
// that page's add subject part must see, and an added call in a method of the same class
// that no part of either page names, which no part may see, as on the redeploy of
// 2026-12-01 that changed a lookup only the RegisX pages call. Nothing here ships: the
// worker imports none of it.

import { apiClasses, namesIn, type ApiMember } from './apiClasses.ts';
import { partTexts } from './fingerprint.ts';
import { text } from './locate.ts';
import { readBundle, type Bundle } from './module.ts';
import { addSubjectOf } from './pageProbes.ts';
import { FINGERPRINT_PAGES, type FingerprintPage } from './partIds.ts';
import {
  firstIn,
  insertAfter,
  type NeutralEdit,
  type Probe,
} from './probeEdits.ts';

/** The first API method a page's add subject card calls on an instance it holds. */
function cardMethod(bundle: Bundle, page: FingerprintPage): ApiMember | null {
  const card = addSubjectOf(bundle, page);
  if (card === null) return null;
  const api = apiClasses(bundle, card.module);
  for (let at = card.options.start; at < card.options.end; at += 1) {
    if (text(bundle, at - 1) !== '.' || text(bundle, at + 1) !== '(') continue;
    const instance = card.module.definitions.get(text(bundle, at - 2));
    if (instance === undefined || instance === null) continue;
    if (text(bundle, instance.start) !== 'new') continue;
    const owner = api.classes.get(text(bundle, instance.start + 1));
    const member = api.members.find(
      (candidate) =>
        candidate.owner === owner && candidate.name === text(bundle, at),
    );
    if (member !== undefined) return member;
  }
  return null;
}

/** The bundle with a call added at the start of a method's body. */
function withCall(
  source: string,
  bundle: Bundle,
  member: ApiMember,
): string | null {
  const body = firstIn(
    member.span,
    (index) => text(bundle, index) === '{' && text(bundle, index - 1) === ')',
  );
  return insertAfter(source, bundle, body, 'this.kcpProbe();');
}

function calledMethodProbe(page: FingerprintPage): Probe {
  return {
    id: `apiMethod:addSubject:${page}`,
    part: 'addSubject',
    page,
    describe: 'an added call in the API method the add subject card calls',
    apply: (source) => {
      const bundle = readBundle(source);
      const member = cardMethod(bundle, page);
      return member === null ? null : withCall(source, bundle, member);
    },
  };
}

export const API_PROBES: readonly Probe[] =
  FINGERPRINT_PAGES.map(calledMethodProbe);

export const API_NEUTRAL_EDITS: readonly NeutralEdit[] = [
  {
    id: 'apiMethod:unnamed',
    describe:
      'an added call in a method of the add subject card API class that no part names',
    apply: async (source, writeDigests) => {
      const bundle = readBundle(source);
      const called = cardMethod(bundle, 'registration');
      const pages = await partTexts(source, writeDigests);
      if (called === null || pages === null) return null;
      const named = new Set<string>();
      for (const page of FINGERPRINT_PAGES) {
        for (const part of Object.values(pages[page] ?? {})) {
          for (const name of namesIn(part)) named.add(name);
        }
      }
      const card = addSubjectOf(bundle, 'registration');
      const api = card === null ? null : apiClasses(bundle, card.module);
      const unnamed = api?.members.find(
        (member) => member.owner === called.owner && !named.has(member.name),
      );
      return unnamed === undefined ? null : withCall(source, bundle, unnamed);
    },
  },
];
