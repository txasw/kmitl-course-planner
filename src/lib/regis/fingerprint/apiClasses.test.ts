import { describe, expect, it } from 'vitest';
import { apiClasses, namesIn, prunedText } from './apiClasses';
import { moduleOf, readBundle } from './module';

const CLIENT =
  'class C{constructor(A="x"){this.axiosInstance=A}get(A){return this.axiosInstance.get(A)}}var D=C;';

/** A module with the request client, one API class, and a page that holds an instance. */
function source(api: string): string {
  return `(function(){var M={1:function(A,e,t){${CLIENT}class R extends D{${api}}var L=R;var K=new L();var P=function(){return K.lookup(1)}}}})();`;
}

const API =
  'constructor(){super("y")}async lookup(A){return this.shape(await this.get(A))}shape(A){return A.data}async other(A){return this.get("z"+A)}';

/** The canonical text of the page definition P with the API classes read in part. */
function pageText(body: string): string | null {
  const bundle = readBundle(source(body));
  const at = bundle.tokens.findIndex((token) => token.text === 'P');
  const module = moduleOf(bundle, at);
  const span = module?.definitions.get('P');
  if (module === null || span === undefined || span === null) return null;
  const api = apiClasses(bundle, module);
  const boundary = new Map([...api.client].map((name) => [name, 'client']));
  return prunedText(bundle, module, api, [span], boundary);
}

describe('apiClasses', () => {
  it('finds the client by its names and the methods of each class extending it', () => {
    const bundle = readBundle(source(API));
    const at = bundle.tokens.findIndex((token) => token.text === 'P');
    const module = moduleOf(bundle, at);
    if (module === null) throw new Error('no module');
    const api = apiClasses(bundle, module);
    expect([...api.client].sort()).toEqual(['C', 'D']);
    expect([...api.classes.keys()].sort()).toEqual(['L', 'R']);
    expect(api.members.map(({ name }) => name)).toEqual([
      'constructor',
      'lookup',
      'shape',
      'other',
    ]);
  });

  it('reads the names in a canonical text, string literals of one included', () => {
    expect([...namesIn('f0= v0 . lookup ( "shape" , 1 )')]).toEqual([
      'v0',
      'lookup',
      'shape',
    ]);
  });
});

describe('prunedText', () => {
  it('reads the called method and what it calls, and leaves the others out', () => {
    const text = pageText(API) ?? '';
    expect(text).toContain('lookup');
    expect(text).toContain('shape');
    expect(text).toContain('@client');
    expect(text).not.toContain('other');
  });

  it('reads the same when a method the page never names changes', () => {
    expect(pageText(API.replace('"z"+A', '"w"+A+1'))).toBe(pageText(API));
  });

  it('sees a change in the called method and in a method it calls', () => {
    expect(
      pageText(API.replace('await this.get(A)', 'await this.get(A,1)')),
    ).not.toBe(pageText(API));
    expect(pageText(API.replace('A.data', 'A.items'))).not.toBe(pageText(API));
  });

  it('reads a class whose body is not a list of methods in full', () => {
    const withField = `x=1;${API}`;
    expect(pageText(withField)).toContain('other');
    expect(pageText(withField.replace('"z"+A', '"w"+A'))).not.toBe(
      pageText(withField),
    );
  });
});
