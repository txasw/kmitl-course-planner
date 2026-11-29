// Playwright fixtures for the web app specs (ADR-0080). Each spec runs in a plain page
// on the site wrangler dev serves, under its real headers, rather than in the persistent
// extension context of fixtures.ts. The page answers every /api request itself from the
// captures, as the proxy would pass them on, and refuses one without the client header
// as the proxy does. Any request to another origin, from the page or from a window it
// opens, is aborted and fails the spec, as is any WebSocket to another origin, and so
// does any content security policy violation the page reports, so a spec that passes
// shows the app works inside its own policy and never reaches past its own site.

import {
  test as base,
  expect,
  type Page,
  type Request,
} from '@playwright/test';
import {
  CLIENT_HEADER,
  CLIENT_ID,
  REFERENCE_PROXY_PATHS,
  TEACH_TABLE_PROXY_PATH,
} from '../../../src/lib/api/proxyContract';
import { REFERENCE_NAMES } from '../../../src/lib/api/upstream';
import {
  DATABASE_NAME,
  DATABASE_VERSION,
  STORE_NAME,
} from '../../../src/lib/storage/indexedDbAdapter';
import { ONBOARDING_KEY, WEB_NOTICE_KEY } from '../../../src/lib/storage/keys';
import {
  fixtureBody,
  REFERENCE_FIXTURES,
  teachTableAnswer,
  type FixtureAnswer,
} from './apiFixtures';
import { settledRecord } from './onboarding';

/** An answer a spec puts in place of the captures, such as a proxy busy answer. */
export interface ProxyAnswer extends FixtureAnswer {
  headers?: Record<string, string>;
}

export interface WebApi {
  /** The path and query of every /api request the page sent, in order. */
  calls: () => readonly string[];
  /** Serve the moved time variant of the synthetic catalog. */
  setFresh: (fresh: boolean) => void;
  /** Answer every teach table request with this, or with the captures again on null. */
  answerTeachTable: (answer: ProxyAnswer | null) => void;
}

interface WebFixtures {
  api: WebApi;
}

const JSON_TYPE = 'application/json; charset=utf-8';

const FIXTURE_BY_PATH: ReadonlyMap<string, string> = new Map(
  REFERENCE_NAMES.map((name) => [
    REFERENCE_PROXY_PATHS[name],
    REFERENCE_FIXTURES[name],
  ]),
);

function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function proxyError(status: number, error: string): ProxyAnswer {
  return { status, body: JSON.stringify({ error }) };
}

function answerFor(
  request: Request,
  url: URL,
  fresh: boolean,
  override: ProxyAnswer | null,
): ProxyAnswer {
  if (request.headers()[CLIENT_HEADER.toLowerCase()] !== CLIENT_ID) {
    return proxyError(403, 'forbidden');
  }
  const reference = FIXTURE_BY_PATH.get(url.pathname);
  if (reference !== undefined) {
    return { status: 200, body: fixtureBody(reference) };
  }
  if (url.pathname === TEACH_TABLE_PROXY_PATH) {
    return override ?? teachTableAnswer(url.searchParams, fresh);
  }
  return proxyError(404, 'not_found');
}

function originOf(baseURL: string | undefined): string {
  if (baseURL === undefined) {
    throw new Error('the web projects set baseURL to the wrangler dev origin');
  }
  return new URL(baseURL).origin;
}

export const test = base.extend<WebFixtures>({
  page: async ({ page, context, baseURL }, use) => {
    const origin = originOf(baseURL);
    const foreign: string[] = [];
    const violations: string[] = [];
    // The context routes see every page of the spec, a popup included. HTTP routes never
    // see a WebSocket, so the socket route answers one in place of its server and closes
    // it; a socket to the site itself is let through.
    await context.route(
      (url) => /^https?:$/.test(url.protocol) && url.origin !== origin,
      async (route) => {
        foreign.push(route.request().url());
        await route.abort('blockedbyclient');
      },
    );
    await context.routeWebSocket(
      (url) => url.host !== new URL(origin).host,
      async (socket) => {
        foreign.push(socket.url());
        await socket.close();
      },
    );
    await page.exposeFunction('kcpPolicyViolation', (line: string) => {
      violations.push(line);
    });
    await page.addInitScript(() => {
      // Only the app's pages count: the plain file the seed is written from is shown by
      // the browser's own text viewer, which WebKit styles inline under the site policy.
      if (!location.pathname.startsWith('/app/')) return;
      document.addEventListener('securitypolicyviolation', (event) => {
        const report: unknown = Reflect.get(window, 'kcpPolicyViolation');
        if (typeof report === 'function') {
          Reflect.apply(report, window, [
            `${event.effectiveDirective} ${event.blockedURI} ${event.sourceFile}:${String(event.lineNumber)}`,
          ]);
        }
      });
    });
    await use(page);
    expect(foreign, 'requests to another origin').toEqual([]);
    expect(violations, 'content security policy violations').toEqual([]);
  },

  api: [
    async ({ page, baseURL }, use) => {
      const origin = originOf(baseURL);
      const calls: string[] = [];
      let fresh = false;
      let override: ProxyAnswer | null = null;
      await page.route(
        (url) => url.origin === origin && isApiPath(url.pathname),
        async (route) => {
          const url = new URL(route.request().url());
          calls.push(`${url.pathname}${url.search}`);
          const answer = answerFor(route.request(), url, fresh, override);
          await route.fulfill({
            status: answer.status,
            headers: { 'content-type': JSON_TYPE, ...answer.headers },
            body: answer.body,
          });
        },
      );
      await use({
        calls: () => [...calls],
        setFresh: (next) => {
          fresh = next;
        },
        answerTeachTable: (next) => {
          override = next;
        },
      });
    },
    { auto: true },
  ],
});

export { expect };

/** Write values into the app's IndexedDB store as the adapter keeps them, JSON strings. */
export async function writeStorage(
  page: Page,
  entries: Record<string, unknown>,
): Promise<void> {
  const stored = Object.fromEntries(
    Object.entries(entries).map(([key, value]) => [key, JSON.stringify(value)]),
  );
  await page.evaluate(
    async ({ name, version, store, values }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name, version);
        open.onupgradeneeded = () => {
          if (!open.result.objectStoreNames.contains(store)) {
            open.result.createObjectStore(store);
          }
        };
        open.onsuccess = () => {
          resolve(open.result);
        };
        open.onerror = () => {
          reject(new Error(`could not open ${name}`));
        };
      });
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(store, 'readwrite');
        for (const [key, value] of Object.entries(values)) {
          transaction.objectStore(store).put(value, key);
        }
        transaction.oncomplete = () => {
          resolve();
        };
        transaction.onabort = () => {
          reject(new Error(`could not write ${store}`));
        };
      });
      db.close();
    },
    {
      name: DATABASE_NAME,
      version: DATABASE_VERSION,
      store: STORE_NAME,
      values: stored,
    },
  );
}

export interface OpenAppOptions {
  /** The Thai page at /app/ by default, or the English page at /app/en/. */
  path?: '/app/' | '/app/en/';
  /** Whether the product tour was walked, so it stays away, or is due as on a first visit. */
  tour?: 'walked' | 'due';
  /** Whether the first visit notice was closed, or is due as on a first visit. */
  notice?: 'closed' | 'due';
}

/**
 * Load the web app. By default the student has walked the tour and closed the first visit
 * notice, so the panel opens on the search form with nothing over it. The records are
 * written from a plain file of the same origin before the app runs.
 */
export async function openApp(
  page: Page,
  { path = '/app/', tour = 'walked', notice = 'closed' }: OpenAppOptions = {},
): Promise<void> {
  const seed: Record<string, unknown> = {};
  if (tour === 'walked') seed[ONBOARDING_KEY] = settledRecord();
  if (notice === 'closed') {
    seed[WEB_NOTICE_KEY] = {
      schemaVersion: 1,
      firstVisitClosedAt: '2026-11-06T08:00:00.000Z',
    };
  }
  if (Object.keys(seed).length > 0) {
    await page.goto('/robots.txt');
    await writeStorage(page, seed);
  }
  const response = await page.goto(path);
  if (response?.status() !== 200) {
    throw new Error(
      `${path} answered ${String(response?.status())}; build the web app with pnpm site:app first`,
    );
  }
  await expect(page.locator('#kcp-web-host')).toBeAttached();
}
