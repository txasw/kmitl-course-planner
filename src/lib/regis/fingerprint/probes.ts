// Synthetic edits that prove each part's fingerprint sees a change in it (ADR-0079,
// ADR-0081). Each probe makes one small edit at a token it finds in a bundle and names
// the page whose part must change, or every page: the page component edits of
// pageProbes.ts, a changed interval in the period check, a changed timeout in the API
// client, a changed write endpoint name, a plugin and an action call added to the store,
// a statement and a global mixin added to what the module runs as it loads, a document
// listener added inside a declaration, each page's route moved, a changed label of each
// page, an added call in the API method each add subject card calls (apiProbes.ts), and
// the App shell probes of shellProbes.ts. scripts/host-fingerprint.mjs runs
// them, and the shell's neutral edits, on the saved host bundles and the unit tests run
// them on the replica bundle, so both check the same edits. Nothing here ships: the
// worker imports none of it.

import { API_PROBES } from './apiProbes.ts';
import {
  catalogNames,
  clientSpan,
  locateComponent,
  periodMixins,
  storeNames,
  stringsOf,
  text,
} from './locate.ts';
import { catalogOpens, valueIndex } from './labels.ts';
import { readBundle, type Bundle, type Span } from './module.ts';
import { addSubjectOf, PAGE_PROBES } from './pageProbes.ts';
import { PAGE_COMPONENTS, type FingerprintPage } from './partIds.ts';
import { expressionEnd } from './scopes.ts';
import { moduleItems, storeSpan } from './setup.ts';
import { firstIn, insertAfter, replaceAt, type Probe } from './probeEdits.ts';
import { SHELL_PROBES } from './shellProbes.ts';
import { writeReferences } from './writes.ts';

/** The host store's definition in a bundle, or null. */
function storeOf(bundle: Bundle): Span | null {
  const module = addSubject(bundle)?.module ?? null;
  return module === null ? null : storeSpan(module, storeNames(bundle, module));
}

function addSubject(bundle: Bundle) {
  return addSubjectOf(bundle, 'preRegistration');
}

/** A number token's text changed to another number. */
function bumped(bundle: Bundle, index: number): string {
  return `${text(bundle, index)}1`;
}

/** The bundle with `effect` run in a comma expression in the first `var` declaration. */
function inDeclaration(source: string, effect: string): string | null {
  const bundle = readBundle(source);
  const module = addSubject(bundle)?.module ?? null;
  if (module === null) return null;
  const item = moduleItems(bundle, module).find(
    ({ span }) =>
      text(bundle, span.start) === 'var' &&
      text(bundle, span.start + 2) === '=',
  );
  if (item === undefined) return null;
  const equals = item.span.start + 2;
  const end = bundle.tokens[expressionEnd(bundle, equals + 1, item.span.end)];
  const after = bundle.tokens[equals];
  if (end === undefined || after === undefined) return null;
  const close = end.start;
  const open = after.start + after.text.length;
  return (
    source.slice(0, open) +
    `(${effect},` +
    source.slice(open, close) +
    ')' +
    source.slice(close)
  );
}

/** The route path of each page, which a probe gives another path. */
const ROUTE_PATHS: readonly [FingerprintPage, string][] = [
  ['preRegistration', '/pre_registration'],
  ['registration', '/registration'],
];

function routeProbe([page, path]: [FingerprintPage, string]): Probe {
  return {
    id: `route:setup:${page}`,
    part: 'setup',
    page,
    describe: `the ${path} route given another path`,
    apply: (source) => {
      const bundle = readBundle(source);
      const at = stringsOf(bundle, `"${path}"`).find(
        (index) =>
          text(bundle, index - 2) === 'path' && text(bundle, index - 1) === ':',
      );
      return at === undefined
        ? null
        : replaceAt(source, bundle, at, `"${path}_probe"`);
    },
  };
}

/**
 * A label each page's labels part must see changed, by its message key: the English add
 * button of pre registration, and the English title of the regular registration confirm.
 */
const LABEL_PROBES: readonly [FingerprintPage, string[], string][] = [
  ['preRegistration', ['pre_regis_add_subject', 'add'], 'the add button'],
  [
    'registration',
    ['regis_add_subject', 'one_time_registration'],
    'the confirm title',
  ],
];

function labelProbe([page, key, what]: [
  FingerprintPage,
  string[],
  string,
]): Probe {
  return {
    id: `label:labels:${page}`,
    part: 'labels',
    page,
    describe: `a changed English label of ${what}`,
    apply: (source) => {
      const bundle = readBundle(source);
      const component = addSubjectOf(bundle, page);
      const catalogs =
        component === null ? null : catalogNames(bundle, component.module);
      if (component === null || catalogs === null) return null;
      const [english] = catalogOpens(bundle, component.module, catalogs);
      const value =
        english === undefined ? -1 : valueIndex(bundle, english, key);
      return replaceAt(source, bundle, value, '"Probe label"');
    },
  };
}

export const PROBES: readonly Probe[] = [
  ...PAGE_PROBES,
  {
    id: 'interval:periodCheck',
    part: 'periodCheck',
    describe: 'a changed number in the period check',
    apply: (source) => {
      const bundle = readBundle(source);
      const route =
        locateComponent(bundle, PAGE_COMPONENTS.preRegistration.route) ??
        undefined;
      const [mixin] = periodMixins(bundle, route);
      if (mixin === undefined) return null;
      const number = firstIn(
        mixin,
        (index) => bundle.tokens[index]?.kind === 'number',
      );
      return replaceAt(source, bundle, number, bumped(bundle, number));
    },
  },
  {
    id: 'timeout:client',
    part: 'client',
    describe: 'a changed number in the API client',
    apply: (source) => {
      const bundle = readBundle(source);
      const card = addSubject(bundle);
      const client = card === null ? null : clientSpan(bundle, card.module);
      if (client === null) return null;
      const number = firstIn(
        client,
        (index) => bundle.tokens[index]?.kind === 'number',
      );
      return replaceAt(source, bundle, number, bumped(bundle, number));
    },
  },
  {
    id: 'endpoint:writes',
    part: 'writes',
    describe: 'a changed name of a registration write endpoint',
    apply: async (source, writeDigests) => {
      const bundle = readBundle(source);
      const [write] = await writeReferences(bundle, writeDigests);
      if (write === undefined) return null;
      return replaceAt(
        source,
        bundle,
        write,
        `"${text(bundle, write).slice(1, -1)}-probe"`,
      );
    },
  },
  {
    id: 'plugin:store',
    part: 'store',
    describe: 'a plugin added to the store',
    apply: (source) => {
      const bundle = readBundle(source);
      const store = storeOf(bundle);
      if (store === null) return null;
      const open = firstIn(
        store,
        (index) =>
          text(bundle, index) === '{' && text(bundle, index - 1) === '(',
      );
      return insertAfter(source, bundle, open, 'plugins:[kcpProbe],');
    },
  },
  {
    id: 'action:store',
    part: 'store',
    describe: 'an added call in an action of a store module',
    apply: (source) => {
      const bundle = readBundle(source);
      const store = storeOf(bundle);
      const module = addSubject(bundle)?.module ?? null;
      if (store === null || module === null) return null;
      const modules = firstIn(
        store,
        (index) =>
          text(bundle, index) === 'modules' && text(bundle, index + 1) === ':',
      );
      const first = module.definitions.get(text(bundle, modules + 5)) ?? null;
      if (modules < 0 || first === null) return null;
      const body = firstIn(
        first,
        (index) =>
          text(bundle, index) === '{' && text(bundle, index - 1) === ')',
      );
      return insertAfter(source, bundle, body, 'this.kcpProbe();');
    },
  },
  {
    id: 'statement:setup',
    part: 'setup',
    describe: 'a global mixin added as a statement the module runs as it loads',
    apply: (source) => {
      const bundle = readBundle(source);
      const module = addSubject(bundle)?.module ?? null;
      return module === null
        ? null
        : insertAfter(source, bundle, module.body, 'kcpProbe.mixin({});');
    },
  },
  {
    id: 'declaration:setup',
    part: 'setup',
    describe: 'a global mixin made inside a declaration as the module loads',
    apply: (source) => inDeclaration(source, 'kcpProbe.mixin({})'),
  },
  {
    id: 'listener:setup',
    part: 'setup',
    describe:
      'a document listener added inside a declaration as the module loads',
    apply: (source) =>
      inDeclaration(
        source,
        'document.addEventListener("click",function(){},!0)',
      ),
  },
  ...ROUTE_PATHS.map(routeProbe),
  ...API_PROBES,
  ...SHELL_PROBES,
  ...LABEL_PROBES.map(labelProbe),
];
