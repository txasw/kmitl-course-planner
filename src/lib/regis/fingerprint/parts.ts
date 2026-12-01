// The parts of the host bundle the registration companion depends on on one companion
// page, and the canonical text of each (ADR-0079, ADR-0081): the page's components, the
// grade not announced dialog of its add card, the period check its route takes, the API
// client, every method that names a registration write endpoint, the store, the module
// setup, and the labels. The host's message catalogs, its store, the API client, and each
// other part of the page are boundaries: a part that reaches one names it and does not
// follow it, so a change shows in the part it belongs to. A part reads an API class with
// only the methods it names (apiClasses.ts). Each page is read on its own, so a change to a
// component only the other page renders leaves this page's parts as they were.

import { apiClasses, prunedText } from './apiClasses.ts';
import { locateChild } from './children.ts';
import {
  catalogNames,
  clientSpan,
  enclosingMethod,
  gradeDialogSpan,
  locateComponent,
  periodMixins,
  storeNames,
  text,
  type Component,
} from './locate.ts';
import type {
  Boundary,
  Bundle,
  CanonicalOptions,
  ModuleScope,
  Span,
} from './module.ts';
import {
  PAGE_PATHS,
  RENDERED_BY,
  pageComponents,
  type ComponentPart,
  type FingerprintPage,
  type PartId,
} from './partIds.ts';
import { setupBoundary, setupRoots, storeSpan } from './setup.ts';

export interface LocatedParts {
  module: ModuleScope;
  /** The canonical text of each part found; a part not found is left out. */
  texts: Partial<Record<Exclude<PartId, 'labels'>, string>>;
  /** The names of the host's two message catalogs, for the label part. */
  catalogs: string[];
}

/**
 * The components of one page found in the bundle, by part: each by its name, or, for a
 * part the host names more than once, through the part that renders it (RENDERED_BY).
 */
export function locatePageComponents(
  bundle: Bundle,
  page: FingerprintPage,
): Map<ComponentPart, Component> {
  const components = new Map<ComponentPart, Component>();
  for (const [part, name] of pageComponents(page)) {
    const parentPart = RENDERED_BY[page]?.[part];
    const parent =
      parentPart === undefined ? undefined : components.get(parentPart);
    const found =
      parentPart === undefined
        ? locateComponent(bundle, name)
        : parent === undefined
          ? null
          : locateChild(bundle, parent, name);
    if (found !== null) components.set(part, found);
  }
  return components;
}

/**
 * The canonical text of every part of one page KCP can find in the bundle, or null when
 * the page's components do not share one module scope or the message catalogs cannot be
 * told apart.
 */
export function locateParts(
  bundle: Bundle,
  writes: readonly number[],
  page: FingerprintPage,
): LocatedParts | null {
  const components = locatePageComponents(bundle, page);
  const route = components.get('route') ?? components.get('addSubject');
  if (route === undefined) return null;
  const { module } = route;
  for (const component of components.values()) {
    if (component.module.body !== module.body) return null;
  }
  const catalogs = catalogNames(bundle, module);
  if (catalogs === null) return null;
  const shared = new Map<string, string>();
  for (const name of catalogs) shared.set(name, 'catalog');
  const stores = storeNames(bundle, module);
  for (const name of stores) shared.set(name, 'store');
  const api = apiClasses(bundle, module);
  for (const name of api.client) shared.set(name, 'client');
  const partText = (
    roots: readonly Span[],
    boundary: Boundary,
    options?: CanonicalOptions,
  ) => prunedText(bundle, module, api, roots, boundary, options);
  const boundaryFor = (own: ComponentPart | null): Boundary => {
    const boundary = new Map(shared);
    for (const [part, component] of components) {
      if (part === own) continue;
      for (const name of component.names) boundary.set(name, part);
    }
    return boundary;
  };
  const texts: LocatedParts['texts'] = {};
  const write = (part: Exclude<PartId, 'labels'>, value: string | null) => {
    if (value !== null) texts[part] = value;
  };
  for (const [part, component] of components) {
    write(part, partText([component.call], boundaryFor(part)));
  }
  const render = components.get('addSubject')?.render ?? null;
  const dialog = render === null ? null : gradeDialogSpan(bundle, render);
  if (dialog !== null && render !== null) {
    write(
      'gradeDialog',
      partText([dialog], boundaryFor(null), { within: render }),
    );
  }
  const mixins = periodMixins(bundle, components.get('route'));
  if (mixins.length > 0) {
    write('periodCheck', partText(mixins, boundaryFor(null)));
  }
  // The client part is the client class itself, so it does not name itself.
  const client = clientSpan(bundle, module);
  const clientBoundary = new Map(boundaryFor(null));
  for (const name of api.client) clientBoundary.delete(name);
  if (client !== null) write('client', partText([client], clientBoundary));
  write('writes', writesText(bundle, writes, boundaryFor(null), partText));
  const store = storeSpan(module, stores);
  if (store !== null) write('store', partText([store], boundaryFor(null)));
  const pages = new Set<string>();
  for (const component of components.values()) {
    for (const name of component.names) pages.add(name);
  }
  const setup = setupRoots(bundle, module, pages, new Set([PAGE_PATHS[page]]));
  if (setup.roots.length > 0) {
    write(
      'setup',
      partText(setup.roots, setupBoundary(boundaryFor(null), setup), {
        replacements: setup.replacements,
      }),
    );
  }
  return { module, texts, catalogs };
}

/** Each method that names a registration write endpoint, sorted, as one text. */
function writesText(
  bundle: Bundle,
  writes: readonly number[],
  boundary: Boundary,
  partText: (roots: readonly Span[], boundary: Boundary) => string | null,
): string | null {
  const entries: string[] = [];
  for (const index of writes) {
    const method = enclosingMethod(bundle, index);
    const canonical = method === null ? null : partText([method], boundary);
    if (canonical === null) return null;
    entries.push(`${text(bundle, index)}\n${canonical}`);
  }
  return entries.sort().join('\n\n');
}
