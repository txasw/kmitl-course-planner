import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type APIResponse } from '@playwright/test';
import { z } from 'zod';
import { CLIENT_HEADER, CLIENT_ID } from '../../src/lib/api/proxyContract';
import { apiHeaders } from '../../worker/headers';

// The headers the local site sends under wrangler dev, read off the wire rather than off
// the file (ADR-0080): each static path gets the catch all block of site/_headers with the
// blocks for its own path applied on top, the web app pages carry exactly one policy, the
// app's own, and every /api answer carries the Worker's API set and nothing else. Every
// /api request here is one the Worker refuses before it would reach the upstream, and the
// local configuration keeps the upstream off besides. The requests need no browser, so
// they run once, in the Chromium project.

const SITE = join(process.cwd(), 'site');

/** The header lines of each path block of site/_headers, by its path pattern. */
function headerBlocks(): Map<string, string[]> {
  const blocks = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of readFileSync(join(SITE, '_headers'), 'utf8').split(
    /\r?\n/,
  )) {
    if (line.startsWith('/')) {
      current = [];
      blocks.set(line, current);
    } else if (/^\s+\S/.test(line) && current !== null) {
      current.push(line.trim());
    } else {
      current = null;
    }
  }
  return blocks;
}

const BLOCKS = headerBlocks();

/**
 * The headers Cloudflare sends for a path the given blocks match, in order: a detach line
 * drops what the earlier blocks set, and a header two blocks set joins their values.
 */
function expectedHeaders(patterns: readonly string[]): Map<string, string> {
  const headers = new Map<string, string>();
  for (const pattern of patterns) {
    for (const line of BLOCKS.get(pattern) ?? []) {
      if (line.startsWith('! ')) {
        headers.delete(line.slice(2).toLowerCase());
        continue;
      }
      const colon = line.indexOf(':');
      const name = line.slice(0, colon).toLowerCase();
      const value = line.slice(colon + 1).trim();
      const earlier = headers.get(name);
      headers.set(name, earlier === undefined ? value : `${earlier}, ${value}`);
    }
  }
  return headers;
}

/** Each header name of a response with every value it was sent with. */
function sentHeaders(response: APIResponse): Map<string, string[]> {
  const sent = new Map<string, string[]>();
  for (const { name, value } of response.headersArray()) {
    const key = name.toLowerCase();
    sent.set(key, [...(sent.get(key) ?? []), value]);
  }
  return sent;
}

function expectNoCookieOrCors(sent: Map<string, string[]>): void {
  expect(sent.has('set-cookie')).toBe(false);
  expect(
    [...sent.keys()].filter((name) => name.startsWith('access-control-')),
  ).toEqual([]);
}

/** Each expected header sent exactly once with its value. */
function expectSent(
  response: APIResponse,
  expected: ReadonlyMap<string, string>,
): void {
  const sent = sentHeaders(response);
  for (const [name, value] of expected) {
    expect(sent.get(name), `${response.url()} ${name}`).toEqual([value]);
  }
  expectNoCookieOrCors(sent);
}

/**
 * The path of one script the web app build wrote, read when the spec runs rather than when
 * the file loads, so a run without the build still loads every spec file.
 */
function builtAppScript(): string {
  const assets = join(SITE, 'app', 'assets');
  const script = existsSync(assets)
    ? readdirSync(assets).find((file) => file.endsWith('.js'))
    : undefined;
  if (script === undefined) {
    throw new Error(
      'site/app/assets holds no script; build the web app with pnpm site:app first',
    );
  }
  return `/app/assets/${script}`;
}

interface StaticCase {
  /** The path, or how to find it when it is known only once the site is built. */
  path: string | (() => string);
  status: number;
  blocks: readonly string[];
  navigate?: boolean;
}

const STATIC_CASES: readonly StaticCase[] = [
  { path: '/', status: 200, blocks: ['/*', '/'] },
  { path: '/en/', status: 200, blocks: ['/*', '/en/'] },
  { path: '/assets/missing.css', status: 404, blocks: ['/*', '/assets/*'] },
  { path: '/missing-page', status: 404, blocks: ['/*'], navigate: true },
  { path: '/app/', status: 200, blocks: ['/*', '/app/'] },
  { path: '/app/en/', status: 200, blocks: ['/*', '/app/en/'] },
  { path: builtAppScript, status: 200, blocks: ['/*', '/app/assets/*'] },
  // The 404 page answers a missing app file under that file's year long cache rule, as it
  // does a missing landing asset, since a rule cannot match on status (site/_headers).
  {
    path: '/app/assets/missing.js',
    status: 404,
    blocks: ['/*', '/app/assets/*'],
  },
];

test.beforeEach(({ browserName }) => {
  test.skip(
    browserName !== 'chromium',
    'the headers do not depend on a browser',
  );
});

for (const { path, status, blocks, navigate } of STATIC_CASES) {
  const title = typeof path === 'string' ? path : 'a built app script';
  test(`serves ${title} with the site headers of its blocks`, async ({
    request,
  }) => {
    const response = await request.get(
      typeof path === 'string' ? path : path(),
      {
        headers: navigate
          ? { Accept: 'text/html', 'Sec-Fetch-Mode': 'navigate' }
          : {},
      },
    );
    expect(response.status()).toBe(status);
    expectSent(response, expectedHeaders(blocks));
  });
}

test('gives each web app page one policy, the app policy', async ({
  request,
}) => {
  const policy = (BLOCKS.get('/app/') ?? [])
    .find((line) => line.startsWith('Content-Security-Policy: '))
    ?.slice('Content-Security-Policy: '.length);
  expect(policy).toContain("img-src 'self' data:");
  for (const path of ['/app/', '/app/en/']) {
    const sent = sentHeaders(await request.get(path));
    expect(sent.get('content-security-policy')).toEqual([policy]);
    expect(sent.get('referrer-policy')).toEqual(['no-referrer']);
  }
});

const errorBody = z.object({ error: z.string() });

// Headers the local server adds to frame a response, which carry nothing of the policy.
const TRANSPORT: ReadonlySet<string> = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'date',
  'keep-alive',
  'transfer-encoding',
]);

interface ApiCase {
  name: string;
  path: string;
  method: 'GET' | 'POST';
  status: number;
  error: string;
  client: boolean;
  extra?: Record<string, string>;
}

const API_CASES: readonly ApiCase[] = [
  {
    name: 'the bare prefix',
    path: '/api',
    method: 'GET',
    status: 404,
    error: 'not_found',
    client: true,
  },
  {
    name: 'the prefix with its slash',
    path: '/api/',
    method: 'GET',
    status: 404,
    error: 'not_found',
    client: true,
  },
  {
    name: 'an invalid query',
    path: '/api/teach-table?selected_year=x',
    method: 'GET',
    status: 400,
    error: 'bad_request',
    client: true,
  },
  {
    name: 'a request without the client header',
    path: '/api/ref/faculty',
    method: 'GET',
    status: 403,
    error: 'forbidden',
    client: false,
  },
  {
    name: 'a method other than GET',
    path: '/api/ref/faculty',
    method: 'POST',
    status: 405,
    error: 'method_not_allowed',
    client: true,
    extra: { Allow: 'GET' },
  },
];

for (const { name, path, method, status, error, client, extra } of API_CASES) {
  test(`refuses ${name} with the API headers`, async ({ request }) => {
    const response = await request.fetch(path, {
      method,
      headers: client ? { [CLIENT_HEADER]: CLIENT_ID } : {},
    });
    expect(response.status()).toBe(status);
    expect(errorBody.parse(await response.json()).error).toBe(error);
    const expected = new Map(apiHeaders(extra).entries());
    expectSent(response, expected);
    // The API set is the whole set: nothing of site/_headers is added to it.
    const others = [...sentHeaders(response).keys()].filter(
      (header) => !expected.has(header) && !TRANSPORT.has(header),
    );
    expect(others).toEqual([]);
  });
}
