// A page component found through the part that renders it (ADR-0081), for a name the host
// gives more than one component. The host has two components named AddChangeDelete, the
// one the regular registration summary renders and one of another registration page, so
// the name alone cannot place the one KCP depends on. The parent's `components` option
// maps the name to the child's exports, the exports to the call that binds the child's
// options, and those options must give the child that same name, so the entry cannot
// lead to another component.

import { componentOf, text, type Component } from './locate.ts';
import type { Bundle, ModuleScope, Span } from './module.ts';

/** The most aliases followed from the bound options to their definition. */
const ALIAS_HOPS = 4;

/** The value name of the `components` entry `name` directly in an options object. */
function componentsEntry(
  bundle: Bundle,
  options: Span,
  name: string,
): string | null {
  for (let at = options.start + 1; at < options.end; at += 1) {
    if (
      text(bundle, at) !== 'components' ||
      text(bundle, at + 1) !== ':' ||
      text(bundle, at + 2) !== '{' ||
      bundle.parents[at] !== options.start
    ) {
      continue;
    }
    const open = at + 2;
    const close = bundle.pairs[open] ?? open;
    for (let key = open + 1; key < close; key += 1) {
      const value = bundle.tokens[key + 2];
      if (
        bundle.parents[key] === open &&
        text(bundle, key) === name &&
        text(bundle, key + 1) === ':' &&
        value?.kind === 'name' &&
        (text(bundle, key + 3) === ',' || key + 3 === close)
      ) {
        return value.text;
      }
    }
    return null;
  }
  return null;
}

/** The options definition the exports name `exported` stands for, through its call. */
function boundOptions(
  bundle: Bundle,
  module: ModuleScope,
  exported: string,
): [string, Span] | null {
  const exportsSpan = module.definitions.get(exported);
  if (
    exportsSpan === undefined ||
    exportsSpan === null ||
    exportsSpan.end - exportsSpan.start !== 3 ||
    text(bundle, exportsSpan.start + 2) !== 'exports'
  ) {
    return null;
  }
  const call = module.definitions.get(text(bundle, exportsSpan.start));
  if (call === undefined || call === null || text(bundle, call.start) !== '(')
    return null;
  let name = text(bundle, call.start + 8);
  for (let hop = 0; hop <= ALIAS_HOPS; hop += 1) {
    const span = module.definitions.get(name);
    if (span === undefined || span === null) return null;
    if (text(bundle, span.start) === '{') return [name, span];
    if (span.end - span.start !== 1) return null;
    name = text(bundle, span.start);
  }
  return null;
}

/** Whether an options object gives its component exactly this name. */
function isNamed(bundle: Bundle, options: Span, name: string): boolean {
  for (let at = options.start + 1; at < options.end; at += 1) {
    if (
      bundle.parents[at] === options.start &&
      text(bundle, at) === 'name' &&
      text(bundle, at + 1) === ':' &&
      bundle.tokens[at - 1]?.text !== ':'
    ) {
      return text(bundle, at + 2) === `"${name}"`;
    }
  }
  return false;
}

/** The component a found part renders under `name`, or null when it renders none. */
export function locateChild(
  bundle: Bundle,
  parent: Component,
  name: string,
): Component | null {
  const exported = componentsEntry(bundle, parent.options, name);
  if (exported === null) return null;
  const bound = boundOptions(bundle, parent.module, exported);
  if (bound === null || !isNamed(bundle, bound[1], name)) return null;
  const child = componentOf(bundle, parent.module, bound[0], bound[1]);
  return child?.names.has(exported) === true ? child : null;
}
