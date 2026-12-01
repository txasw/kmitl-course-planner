// The host's API classes as a part reads them (ADR-0079, ADR-0081 amendment of
// 2026-12-01). The host has one request client class and many API classes that extend
// it, each a long list of endpoint methods, and a page component holds an instance of
// one. Read in full, an API class made every part that holds an instance read
// differently whenever any of its methods changed, the ones only staff or other
// registration pages call included. So a part reads an API class with its constructor
// and only the methods the part names: every name the part's own text holds, and every
// name a method kept that way holds, until no more methods are kept. A method a part
// names, or starts from, is read in full, with everything it reaches. A class whose body
// KCP cannot read as a list of methods is read in full. The request client class is the
// client part, which every other part names and does not follow.

import { clientSpan, text } from './locate.ts';
import {
  canonicalText,
  type Boundary,
  type Bundle,
  type CanonicalOptions,
  type ModuleScope,
  type Replacement,
  type Span,
} from './module.ts';

export interface ApiMember {
  name: string;
  span: Span;
  /** Where the definition of the class that holds it starts. */
  owner: number;
}

export interface ApiClasses {
  /** The module names that stand for the request client class. */
  client: Set<string>;
  /** Each module name that stands for an API class, and where its definition starts. */
  classes: Map<string, number>;
  /** The methods of every API class whose body reads as a list of methods. */
  members: ApiMember[];
}

/** The words before a method's name that do not name it. */
const MODIFIERS = new Set(['static', 'async', 'get', 'set', '*']);

/** An identifier, or a string literal holding one, as the canonical text writes them. */
const NAME_WORD = /^(?:[A-Za-z_$][\w$]*|(["'`])([A-Za-z_$][\w$]*)\1)$/;

/** Each module name whose definition is the span, and each alias of one, `a=b`. */
function namesOf(module: ModuleScope, bundle: Bundle, span: Span): Set<string> {
  const names = new Set<string>();
  for (const [name, definition] of module.definitions) {
    if (definition?.start === span.start) names.add(name);
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, definition] of module.definitions) {
      if (
        definition !== null &&
        !names.has(name) &&
        definition.end - definition.start === 1 &&
        names.has(text(bundle, definition.start))
      ) {
        names.add(name);
        grew = true;
      }
    }
  }
  return names;
}

/** The brace that opens a class body extending one of `bases`, or -1. */
function bodyExtending(
  bundle: Bundle,
  span: Span,
  bases: ReadonlySet<string>,
): number {
  if (text(bundle, span.start) !== 'class') return -1;
  const extendsAt =
    text(bundle, span.start + 1) === 'extends'
      ? span.start + 1
      : span.start + 2;
  if (
    text(bundle, extendsAt) !== 'extends' ||
    !bases.has(text(bundle, extendsAt + 1)) ||
    text(bundle, extendsAt + 2) !== '{'
  ) {
    return -1;
  }
  return extendsAt + 2;
}

/** The methods of a class body, or null when it holds anything else. */
function methodsOf(
  bundle: Bundle,
  body: number,
  owner: number,
): ApiMember[] | null {
  const close = bundle.pairs[body] ?? -1;
  const members: ApiMember[] = [];
  let at = body + 1;
  while (at < close) {
    if (text(bundle, at) === ';') {
      at += 1;
      continue;
    }
    const start = at;
    while (MODIFIERS.has(text(bundle, at)) && text(bundle, at + 1) !== '(') {
      at += 1;
    }
    const name = bundle.tokens[at];
    if (name?.kind !== 'name' || text(bundle, at + 1) !== '(') return null;
    const brace = (bundle.pairs[at + 1] ?? close) + 1;
    if (text(bundle, brace) !== '{') return null;
    const end = (bundle.pairs[brace] ?? close) + 1;
    members.push({ name: name.text, span: { start, end }, owner });
    at = end;
  }
  return members;
}

/** The request client and the methods of every API class in the module. */
export function apiClasses(bundle: Bundle, module: ModuleScope): ApiClasses {
  const span = clientSpan(bundle, module);
  const client =
    span === null ? new Set<string>() : namesOf(module, bundle, span);
  const bases = new Set(client);
  const classes = new Map<string, number>();
  const members: ApiMember[] = [];
  const read = new Set<number>();
  // An API class may extend another, so classes are found until no new one appears.
  for (let grew = bases.size > 0; grew;) {
    grew = false;
    for (const definition of module.definitions.values()) {
      if (definition === null || read.has(definition.start)) continue;
      const body = bodyExtending(bundle, definition, bases);
      if (body < 0) continue;
      read.add(definition.start);
      for (const name of namesOf(module, bundle, definition)) {
        bases.add(name);
        classes.set(name, definition.start);
      }
      members.push(...(methodsOf(bundle, body, definition.start) ?? []));
      grew = true;
    }
  }
  return { client, classes, members };
}

/** The names a canonical text holds, as identifiers or as string literals of one. */
export function namesIn(canonical: string): Set<string> {
  const names = new Set<string>();
  for (const word of canonical.split(/\s+/)) {
    const match = NAME_WORD.exec(word);
    if (match !== null) names.add(match[2] ?? word);
  }
  return names;
}

/**
 * The canonical text of a part with each API class read as its constructor and the
 * methods the part names, or null when the part reaches more than its limits allow.
 */
export function prunedText(
  bundle: Bundle,
  module: ModuleScope,
  api: ApiClasses,
  roots: readonly Span[],
  boundary: Boundary,
  options: CanonicalOptions = {},
): string | null {
  const methods = new Set(api.members.map(({ name }) => name));
  // A method a part starts from, as the write part does, is read whole.
  const rooted = (span: Span) =>
    roots.some((root) => root.start >= span.start && root.start < span.end);
  const kept = new Set<string>(['constructor']);
  for (;;) {
    const dropped = new Map<number, Replacement>();
    for (const { name, span } of api.members) {
      if (!kept.has(name) && !rooted(span))
        dropped.set(span.start, { word: '', end: span.end });
    }
    const canonical = canonicalText(bundle, module, roots, boundary, {
      ...options,
      replacements: new Map([...dropped, ...(options.replacements ?? [])]),
    });
    if (canonical === null) return null;
    let grew = false;
    for (const name of namesIn(canonical)) {
      if (kept.has(name) || !methods.has(name)) continue;
      kept.add(name);
      grew = true;
    }
    if (!grew) return canonical;
  }
}
