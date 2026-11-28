import { describe, expect, it } from 'vitest';
import siteFile from '../site/_headers?raw';
import { apiHeaders, withSiteHeaders } from './headers';

// The security headers both sets must agree on, read against the file Cloudflare
// applies to the static site, so the Worker's answers cannot drift from the site.
const SHARED = [
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
];

/** The name and value pairs of the catch all block of site/_headers. */
function siteBlock(): [string, string][] {
  const lines = siteFile.split(/\r?\n/);
  const start = lines.indexOf('/*');
  const block: [string, string][] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) break;
    const colon = line.indexOf(':');
    block.push([line.slice(2, colon), line.slice(colon + 1).trim()]);
  }
  return block;
}

function entriesOf(headers: Headers): [string, string][] {
  return [...headers.entries()];
}

describe('the API header set', () => {
  it('sends JSON that is never stored, framed, embedded, or indexed', () => {
    expect(Object.fromEntries(entriesOf(apiHeaders()))).toEqual({
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
      'strict-transport-security': 'max-age=63072000; includeSubDomains',
      'x-frame-options': 'DENY',
      'x-robots-tag': 'noindex',
    });
  });

  it('agrees with the site file on the shared security headers', () => {
    const site = new Map(siteBlock());
    const api = apiHeaders();
    for (const name of SHARED) {
      expect(site.get(name)).toBeDefined();
      expect(api.get(name)).toBe(site.get(name));
    }
  });

  it('adds the header a try later or a refused method answer needs', () => {
    const headers = apiHeaders({ 'Retry-After': '15', Allow: 'GET' });
    expect(headers.get('Retry-After')).toBe('15');
    expect(headers.get('Allow')).toBe('GET');
  });

  it('carries no cookie and no CORS header', () => {
    const names = [...apiHeaders().keys()];
    expect(names).not.toContain('set-cookie');
    expect(names.filter((name) => name.startsWith('access-control-'))).toEqual(
      [],
    );
  });
});

describe('the site header set', () => {
  it('equals the catch all block of site/_headers', () => {
    const block = siteBlock();
    expect(block.length).toBeGreaterThan(0);
    const headers = withSiteHeaders(
      new Response('missing', { status: 404 }),
    ).headers;
    expect(
      entriesOf(headers).filter(([name]) => name !== 'content-type'),
    ).toEqual(
      block
        .map(([name, value]): [string, string] => [name.toLowerCase(), value])
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  });

  it('keeps a header the asset answer already carries', async () => {
    const asset = new Response('page', {
      status: 404,
      headers: { 'Content-Security-Policy': "default-src 'self'" },
    });
    const response = withSiteHeaders(asset);
    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Security-Policy')).toBe(
      "default-src 'self'",
    );
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    expect(await response.text()).toBe('page');
  });
});
