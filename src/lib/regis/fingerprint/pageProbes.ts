// The synthetic edits of the page components of each companion page (ADR-0079,
// ADR-0081): an added option on every component a page depends on, and, on each page's
// add subject card, a button handler calling another method, an added call in a method,
// and a changed attribute of its grade not announced dialog. Each names the page whose
// part must change; an option on a component both pages render is one edit both pages
// must see. Nothing here ships: the worker imports none of it.

import { gradeDialogSpan, locateComponent, text } from './locate.ts';
import { readBundle, type Bundle } from './module.ts';
import {
  FINGERPRINT_PAGES,
  PAGE_COMPONENTS,
  pageComponents,
  type ComponentPart,
  type FingerprintPage,
} from './partIds.ts';
import { locatePageComponents } from './parts.ts';
import { firstIn, insertAfter, replaceAt, type Probe } from './probeEdits.ts';

/** The add subject card of a page in a bundle, or null. */
export function addSubjectOf(bundle: Bundle, page: FingerprintPage) {
  return locateComponent(bundle, PAGE_COMPONENTS[page].addSubject);
}

/** Each component name once, with its part and the pages that render it. */
function componentsByName(): Map<
  string,
  { part: ComponentPart; pages: FingerprintPage[] }
> {
  const byName = new Map<
    string,
    { part: ComponentPart; pages: FingerprintPage[] }
  >();
  for (const page of FINGERPRINT_PAGES) {
    for (const [part, name] of pageComponents(page)) {
      const known = byName.get(name);
      if (known === undefined) byName.set(name, { part, pages: [page] });
      else known.pages.push(page);
    }
  }
  return byName;
}

const optionProbes: Probe[] = [...componentsByName()].map(
  ([name, { part, pages }]) => {
    const [first] = pages;
    const page = pages.length === 1 ? first : undefined;
    return {
      id: `option:${name}`,
      part,
      ...(page === undefined ? {} : { page }),
      describe: `an added option on ${name}`,
      apply: (source: string) => {
        const bundle = readBundle(source);
        const options = locatePageComponents(
          bundle,
          first ?? 'preRegistration',
        ).get(part)?.options;
        return options === undefined
          ? null
          : insertAfter(source, bundle, options.start, 'kcpProbe:1,');
      },
    };
  },
);

function cardProbes(page: FingerprintPage): Probe[] {
  return [
    {
      id: `handler:addSubject:${page}`,
      part: 'addSubject',
      page,
      describe: 'a button of the add subject card calling another method',
      apply: (source) => {
        const bundle = readBundle(source);
        const render = addSubjectOf(bundle, page)?.render ?? null;
        if (render === null) return null;
        const click = firstIn(
          render,
          (index) =>
            text(bundle, index) === 'click' && text(bundle, index + 1) === ':',
        );
        const call = firstIn(
          { start: click + 1, end: render.end },
          (index) =>
            text(bundle, index - 1) === '.' && text(bundle, index + 1) === '(',
        );
        return click < 0 || call < 0
          ? null
          : replaceAt(source, bundle, call, `${text(bundle, call)}Probe`);
      },
    },
    {
      id: `call:addSubject:${page}`,
      part: 'addSubject',
      page,
      describe: 'an added call in a method of the add subject card',
      apply: (source) => {
        const bundle = readBundle(source);
        const options = addSubjectOf(bundle, page)?.options ?? null;
        if (options === null) return null;
        const methods = firstIn(
          options,
          (index) =>
            text(bundle, index) === 'methods' &&
            text(bundle, index + 1) === ':',
        );
        const body = firstIn(
          { start: methods + 2, end: options.end },
          (index) =>
            text(bundle, index) === '{' && text(bundle, index - 1) === ')',
        );
        return methods < 0 || body < 0
          ? null
          : insertAfter(source, bundle, body, 'this.kcpProbe();');
      },
    },
    {
      id: `attribute:gradeDialog:${page}`,
      part: 'gradeDialog',
      page,
      describe: 'a changed attribute of the grade not announced dialog',
      apply: (source) => {
        const bundle = readBundle(source);
        const render = addSubjectOf(bundle, page)?.render ?? null;
        const dialog = render === null ? null : gradeDialogSpan(bundle, render);
        if (dialog === null) return null;
        const value = firstIn(
          dialog,
          (index) => bundle.tokens[index]?.kind === 'string',
        );
        return replaceAt(
          source,
          bundle,
          value,
          `"${text(bundle, value).slice(1, -1)}probe"`,
        );
      },
    },
  ];
}

export const PAGE_PROBES: readonly Probe[] = [
  ...optionProbes,
  ...FINGERPRINT_PAGES.flatMap(cardProbes),
];
