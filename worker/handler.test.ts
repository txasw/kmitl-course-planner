import { describe, expect, it, vi, type MockInstance } from 'vitest';
import faculty from '../tests/fixtures/faculty.capture.json?raw';
import subjectIdLength from '../tests/fixtures/regressions/teach-table.subject-id-length.error.json?raw';
import teachTable from '../tests/fixtures/teach-table.by_subject_id.capture.json?raw';
import { createEgress, EgressRefusedError } from './egress';
import { FakeCache, LateWork } from './fakes';
import { createHandler } from './handler';

// 2026-11-28 in UTC, inside Buddhist year 2569.
const NOW_MS = Date.UTC(2026, 10, 28, 12);
const SITE = 'https://kcp.cecs.sh';
const OWN_CLIENT = { 'KCP-Client': 'web-1', 'Sec-Fetch-Site': 'same-origin' };

const SUBJECT_QUERY =
  '?mode=by_subject_id&selected_year=2569&selected_semester=1' +
  '&search_all_faculty=true&search_all_department=true' +
  '&search_all_curriculum=true&search_all_class_year=true' +
  '&selected_subject_id=90641007';
const OWNER_QUERY =
  '?mode=by_subject_owner_id&selected_year=2569&selected_semester=1' +
  '&selected_faculty=01&search_all_faculty=false&selected_subject_owner_id=32';
const CLASS_QUERY =
  '?mode=by_class&selected_year=2569&selected_semester=1&selected_faculty=01' +
  '&selected_department=05&selected_curriculum=x&selected_class_year=0' +
  '&search_all_faculty=false&search_all_department=false' +
  '&search_all_curriculum=true&search_all_class_year=true';

const ROUTE_PATHS = [
  '/api/ref/faculty',
  '/api/ref/department',
  '/api/ref/curriculum',
  '/api/ref/subject-owner',
  '/api/ref/current-term',
  `/api/teach-table${SUBJECT_QUERY}`,
];

type Answer = (request: Request) => Response | Promise<Response>;

function setup(answer: Answer = () => new Response('[]')) {
  const sent: Request[] = [];
  const inner = vi.fn<typeof fetch>((input) => {
    if (!(input instanceof Request)) {
      return Promise.reject(new Error('the egress sends a Request'));
    }
    sent.push(input);
    return Promise.resolve(answer(input));
  });
  const cache = new FakeCache();
  const late = new LateWork();
  const clock = { now: NOW_MS };
  const run = createHandler({
    egress: createEgress(inner, () => clock.now),
    now: () => clock.now,
  });
  const handler = (request: Request) =>
    run(request, { cache, waitUntil: late.waitUntil });
  return { handler, inner, sent, cache, late, clock };
}

function apiRequest(
  path: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  } = {},
): Request {
  return new Request(`${SITE}${path}`, {
    method: init.method ?? 'GET',
    headers: { ...OWN_CLIENT, ...init.headers },
    ...(init.signal === undefined ? {} : { signal: init.signal }),
  });
}

// This stub behaves as fetch does on abort: the call rejects with the signal's reason.
async function rejectOnAbort(request: Request): Promise<never> {
  if (!request.signal.aborted) {
    await new Promise<void>((resolve) => {
      request.signal.addEventListener('abort', () => {
        resolve();
      });
    });
  }
  // Throws the reason as is; the type system does not know it always throws here.
  request.signal.throwIfAborted();
  throw new Error('the abort event fires only on an aborted signal');
}

async function errorOf(response: Response): Promise<unknown> {
  return response.json();
}

function expectApiHeaders(response: Response): void {
  expect(response.headers.get('Content-Type')).toBe(
    'application/json; charset=utf-8',
  );
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.has('Set-Cookie')).toBe(false);
  expect(
    [...response.headers.keys()].filter((name) =>
      name.startsWith('access-control-'),
    ),
  ).toEqual([]);
}

describe('the refusals before any fetch', () => {
  it.each(['HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'])(
    'answers %s with 405 and Allow GET',
    async (method) => {
      const { handler, inner } = setup();
      const response = await handler(
        apiRequest('/api/ref/faculty', { method }),
      );
      expect(response.status).toBe(405);
      expect(response.headers.get('Allow')).toBe('GET');
      expectApiHeaders(response);
      if (method !== 'HEAD') {
        expect(await errorOf(response)).toEqual({
          error: 'method_not_allowed',
        });
      }
      expect(inner).not.toHaveBeenCalled();
    },
  );

  it.each([
    '/api',
    '/api/',
    '/api/ref/faculty/',
    '/api//ref/faculty',
    '/api/ref/%66aculty',
    '/api/teach-table;x',
    '/api/ref%2Ffaculty',
    '/api/unknown',
  ])('answers %s with 404 JSON', async (path) => {
    const { handler, inner } = setup();
    const response = await handler(apiRequest(path));
    expect(response.status).toBe(404);
    expectApiHeaders(response);
    expect(await errorOf(response)).toEqual({ error: 'not_found' });
    expect(inner).not.toHaveBeenCalled();
  });

  it('answers a request without the client header with 403', async () => {
    const { handler, inner } = setup();
    const request = new Request(`${SITE}/api/ref/faculty`, {
      headers: { 'Sec-Fetch-Site': 'same-origin' },
    });
    expect((await handler(request)).status).toBe(403);
    expect(inner).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, string>]>([
    ['another client id', { 'KCP-Client': 'web-2' }],
    ['a repeated client id', { 'KCP-Client': 'web-1, web-1' }],
    ['a cross site request', { 'Sec-Fetch-Site': 'cross-site' }],
    ['a same site request', { 'Sec-Fetch-Site': 'same-site' }],
    ['a request the user typed', { 'Sec-Fetch-Site': 'none' }],
    ['another origin', { Origin: 'https://example.test' }],
    ['the site over plain http', { Origin: 'http://kcp.cecs.sh' }],
  ])('answers %s with 403', async (_name, headers) => {
    const { handler, inner } = setup();
    const response = await handler(apiRequest('/api/ref/faculty', { headers }));
    expect(response.status).toBe(403);
    expect(await errorOf(response)).toEqual({ error: 'forbidden' });
    expect(inner).not.toHaveBeenCalled();
  });

  it('accepts the site origin and a request with no fetch metadata', async () => {
    const { handler } = setup(() => new Response(faculty));
    const withOrigin = apiRequest('/api/ref/faculty', {
      headers: { Origin: SITE },
    });
    expect((await handler(withOrigin)).status).toBe(200);
    const bare = new Request(`${SITE}/api/ref/faculty`, {
      headers: { 'KCP-Client': 'web-1' },
    });
    expect((await handler(bare)).status).toBe(200);
  });

  it.each([
    ['/api/ref/faculty?x=1', 'query'],
    [`/api/teach-table${OWNER_QUERY}&function=get-reference`, 'query'],
    [`/api/teach-table${OWNER_QUERY}&selected_semester=2`, 'query'],
    [
      `/api/teach-table${OWNER_QUERY.replace('=32', '=3%262')}`,
      'selected_subject_owner_id',
    ],
    [`/api/teach-table${OWNER_QUERY.replace('2569', '2590')}`, 'selected_year'],
    ['/api/teach-table?mode=by_term', 'mode'],
  ])('answers %s with 400 naming %s', async (path, field) => {
    const { handler, inner } = setup();
    const response = await handler(apiRequest(path));
    expect(response.status).toBe(400);
    expect(await errorOf(response)).toEqual({
      error: 'bad_request',
      message: { [field]: ['invalid'] },
    });
    expect(inner).not.toHaveBeenCalled();
  });
});

describe('the upstream request', () => {
  it('sends each route to its fixed address and names only read functions', async () => {
    const { handler, sent } = setup();
    for (const path of ROUTE_PATHS) {
      await handler(apiRequest(path));
    }
    const functions = sent.flatMap((request) =>
      new URL(request.url).searchParams.getAll('function'),
    );
    expect(new Set(functions)).toEqual(
      new Set([
        'get-faculty',
        'get-registrar-department',
        'get-curriculum',
        'get-reference',
        'get-year-semester-now',
        'get-teach-table-show',
      ]),
    );
    expect(functions).toHaveLength(ROUTE_PATHS.length);
  });

  it.each([SUBJECT_QUERY, OWNER_QUERY, CLASS_QUERY])(
    'rebuilds the teach table query %s in sorted order',
    async (query) => {
      const { handler, sent } = setup();
      await handler(apiRequest(`/api/teach-table${query}`));
      const [request] = sent;
      if (request === undefined) throw new Error('no upstream request');
      const expected = new URLSearchParams(query);
      expected.sort();
      expect(request.url).toBe(
        'https://regis.reg.kmitl.ac.th/api/?function=get-teach-table-show&' +
          expected.toString(),
      );
    },
  );

  it('passes on no header of the browser request', async () => {
    const { handler, sent } = setup(() => new Response(faculty));
    await handler(
      apiRequest('/api/ref/faculty', {
        headers: {
          Cookie: 'session=1',
          Authorization: 'Bearer x',
          Referer: `${SITE}/app/`,
          Origin: SITE,
          'User-Agent': 'browser',
          'X-Forwarded-For': '203.0.113.7',
          'CF-Connecting-IP': '203.0.113.7',
        },
      }),
    );
    const [request] = sent;
    expect([...(request?.headers.entries() ?? [])]).toEqual([
      ['accept', 'application/json'],
    ]);
  });
});

describe('the answer to an upstream 200', () => {
  it('serves the teach table bytes as they came, with the API headers only', async () => {
    const { handler } = setup(
      () =>
        new Response(teachTable, {
          headers: {
            'Content-Type': 'text/html',
            'Set-Cookie': 'upstream=1',
            Server: 'upstream',
          },
        }),
    );
    const response = await handler(
      apiRequest(`/api/teach-table${SUBJECT_QUERY}`),
    );
    expect(response.status).toBe(200);
    expectApiHeaders(response);
    expect(response.headers.has('Server')).toBe(false);
    expect(await response.text()).toBe(teachTable);
  });

  it('serves a teach table body after a byte order mark', async () => {
    const body = new Uint8Array([
      0xef,
      0xbb,
      0xbf,
      ...new TextEncoder().encode('[]'),
    ]);
    const { handler } = setup(() => new Response(body));
    const response = await handler(
      apiRequest(`/api/teach-table${OWNER_QUERY}`),
    );
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(body);
  });

  it('serves a reference list that passes its schema', async () => {
    const { handler } = setup(() => new Response(faculty));
    const response = await handler(apiRequest('/api/ref/faculty'));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(faculty);
  });

  it.each([
    [
      'a teach table body that is not an array',
      `/api/teach-table${OWNER_QUERY}`,
      '{"a":1}',
    ],
    [
      'a reference list that fails its schema',
      '/api/ref/faculty',
      '[{"FACULTY_ID":1}]',
    ],
    ['an empty reference body', '/api/ref/department', ''],
  ])('answers %s with 502', async (_name, path, body) => {
    const { handler } = setup(() => new Response(body));
    const response = await handler(apiRequest(path));
    expect(response.status).toBe(502);
    expect(await errorOf(response)).toEqual({ error: 'unavailable' });
  });

  it('refuses a declared length over the cap with 502', async () => {
    const { handler } = setup(
      () =>
        new Response('[]', {
          headers: { 'Content-Length': String(8 * 1024 * 1024 + 1) },
        }),
    );
    const response = await handler(
      apiRequest(`/api/teach-table${OWNER_QUERY}`),
    );
    expect(response.status).toBe(502);
  });

  it('cancels a stream past 8 MiB and answers 502', async () => {
    let cancelled = false;
    const mib = new Uint8Array(1024 * 1024).fill(0x20);
    const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
      pull(controller) {
        controller.enqueue(mib);
      },
      cancel() {
        cancelled = true;
      },
    });
    const { handler } = setup(() => new Response(body));
    const response = await handler(
      apiRequest(`/api/teach-table${OWNER_QUERY}`),
    );
    expect(response.status).toBe(502);
    expect(cancelled).toBe(true);
  });
});

describe('the answer to any other upstream outcome', () => {
  it('passes on a field error from an upstream 400', async () => {
    const { handler } = setup(
      () => new Response(subjectIdLength, { status: 400 }),
    );
    const response = await handler(
      apiRequest(`/api/teach-table${SUBJECT_QUERY}`),
    );
    expect(response.status).toBe(400);
    expect(await errorOf(response)).toEqual({
      error: 'upstream_rejected',
      message: { selected_subject_id: ['length is not equal 8'] },
    });
  });

  it.each([
    ['a 400 without a field error', 400, 'Bad Request'],
    ['a redirect', 302, ''],
    ['another 4xx', 404, ''],
    ['a 500', 500, ''],
    ['a 503', 503, ''],
    ['a 204', 204, null],
  ])('answers %s with 502', async (_name, status, body) => {
    const { handler } = setup(() => new Response(body, { status }));
    const response = await handler(apiRequest('/api/ref/faculty'));
    expect(response.status).toBe(502);
    expectApiHeaders(response);
    expect(await errorOf(response)).toEqual({ error: 'unavailable' });
  });

  it('answers an upstream 429 with a 429 the client waits on', async () => {
    const { handler } = setup(() => new Response('', { status: 429 }));
    const response = await handler(apiRequest('/api/ref/faculty'));
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('15');
    expect(await errorOf(response)).toEqual({ error: 'unavailable' });
  });

  // These stubs behave as fetch does on abort: the call rejects, or the body stream
  // errors, with the signal's reason. The route wait is shortened to a real one
  // millisecond timeout, so the runtime's own abort reason reaches the handler.
  function withShortTimeout(): MockInstance<typeof AbortSignal.timeout> {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    return vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation(() => timeout(1));
  }

  function bodyErroredOnAbort(request: Request): Response {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('['));
        request.signal.addEventListener('abort', () => {
          controller.error(request.signal.reason);
        });
      },
    });
    return new Response(body, { status: 200 });
  }

  it.each([
    ['while the call waits for headers', rejectOnAbort],
    ['while the body is read', bodyErroredOnAbort],
  ])('answers an upstream timeout %s with a 429', async (_name, answer) => {
    const timeout = withShortTimeout();
    try {
      const { handler } = setup(answer);
      const response = await handler(apiRequest('/api/ref/faculty'));
      expect(timeout).toHaveBeenCalledWith(13_000);
      expect(response.status).toBe(429);
      expect(response.headers.get('Retry-After')).toBe('15');
      expect(await errorOf(response)).toEqual({ error: 'unavailable' });
    } finally {
      timeout.mockRestore();
    }
  });

  it('answers a timeout whose reason is not an Error with a 429', async () => {
    const timer = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(timer.signal);
    try {
      const { handler } = setup((request) => {
        const pending = rejectOnAbort(request);
        timer.abort('the wait ran out');
        return pending;
      });
      const response = await handler(apiRequest('/api/ref/faculty'));
      expect(response.status).toBe(429);
    } finally {
      timeout.mockRestore();
    }
  });

  it('answers a network failure with a 502', async () => {
    const { handler } = setup(() => {
      throw new TypeError('fetch failed');
    });
    const response = await handler(apiRequest('/api/ref/faculty'));
    expect(response.status).toBe(502);
  });

  it('answers an egress refusal with 500 and no call', async () => {
    const handler = createHandler({
      egress: (address) => Promise.reject(new EgressRefusedError(address)),
      now: () => NOW_MS,
    });
    const cache = new FakeCache();
    const response = await handler(apiRequest('/api/ref/faculty'), {
      cache,
      waitUntil: new LateWork().waitUntil,
    });
    expect(response.status).toBe(500);
    expect(await errorOf(response)).toEqual({ error: 'egress_refused' });
  });
});

const EDGE = 'https://kcp.cecs.sh/__edge-cache/v1';
const FACULTY_KEY = `${EDGE}/ref/faculty`;

describe('the edge cache', () => {
  it('keeps a passing teach table body for a minute after the answer', async () => {
    const { handler, cache, late } = setup(() => new Response(teachTable));
    const response = await handler(
      apiRequest(`/api/teach-table${SUBJECT_QUERY}`),
    );
    expect(await response.text()).toBe(teachTable);
    await late.settle();
    const expected = new URLSearchParams(SUBJECT_QUERY);
    expected.sort();
    const stored = cache.stored.get(
      `${EDGE}/teach-table?${expected.toString()}`,
    );
    expect(stored?.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(stored?.headers.get('KCP-Fetched-At')).toBe(String(NOW_MS));
    expect(stored?.headers.has('Set-Cookie')).toBe(false);
    expect(new TextDecoder().decode(stored?.body)).toBe(teachTable);
  });

  it('keeps a reference list for a day', async () => {
    const { handler, cache, late } = setup(() => new Response(faculty));
    await handler(apiRequest('/api/ref/faculty'));
    await late.settle();
    expect(cache.stored.get(FACULTY_KEY)?.headers.get('Cache-Control')).toBe(
      'public, max-age=86400',
    );
  });

  it('serves a fresh copy with the API headers only and no fetch', async () => {
    const { handler, inner, late } = setup(
      () => new Response(faculty, { headers: { Age: '5' } }),
    );
    await handler(apiRequest('/api/ref/faculty'));
    await late.settle();
    const response = await handler(apiRequest('/api/ref/faculty'));
    expect(inner).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(faculty);
    expectApiHeaders(response);
    for (const name of ['Age', 'KCP-Fetched-At', 'KCP-Cache']) {
      expect(response.headers.has(name)).toBe(false);
    }
  });

  it('serves one copy for a query in any key order', async () => {
    const { handler, inner, late } = setup(() => new Response('[]'));
    await handler(apiRequest(`/api/teach-table${OWNER_QUERY}`));
    await late.settle();
    const reordered = new URLSearchParams(OWNER_QUERY);
    reordered.sort();
    const response = await handler(
      apiRequest(`/api/teach-table?${reordered.toString()}`),
    );
    expect(response.status).toBe(200);
    expect(inner).toHaveBeenCalledOnce();
  });

  it('fetches again once a copy is past its time to live', async () => {
    const { handler, inner, late, clock } = setup(() => new Response('[]'));
    const path = `/api/teach-table${OWNER_QUERY}`;
    await handler(apiRequest(path));
    await late.settle();
    clock.now += 59_999;
    await handler(apiRequest(path));
    expect(inner).toHaveBeenCalledOnce();
    clock.now += 1;
    await handler(apiRequest(path));
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it('keeps no body that fails its check', async () => {
    const { handler, cache, late } = setup(() => new Response('{"a":1}'));
    await handler(apiRequest(`/api/teach-table${OWNER_QUERY}`));
    await late.settle();
    expect(
      [...cache.stored.keys()].filter((key) => !key.includes('/negative/')),
    ).toEqual([]);
  });
});

describe('the remembered failure', () => {
  it('is written before the answer and answers the next request at once', async () => {
    const { handler, inner, cache } = setup(
      () => new Response('', { status: 500 }),
    );
    const first = await handler(apiRequest('/api/ref/faculty'));
    expect(first.status).toBe(502);
    const negative = cache.stored.get(`${EDGE}/negative/ref/faculty`);
    expect(negative?.headers.get('Cache-Control')).toBe('public, max-age=15');
    const retry = await handler(apiRequest('/api/ref/faculty'));
    expect(retry.status).toBe(429);
    expect(retry.headers.get('Retry-After')).toBe('15');
    expect(await errorOf(retry)).toEqual({ error: 'unavailable' });
    expectApiHeaders(retry);
    expect(inner).toHaveBeenCalledOnce();
  });

  it('lasts 15 seconds', async () => {
    const { handler, inner, clock } = setup(() => {
      throw new TypeError('fetch failed');
    });
    await handler(apiRequest('/api/ref/faculty'));
    clock.now += 14_999;
    await handler(apiRequest('/api/ref/faculty'));
    expect(inner).toHaveBeenCalledOnce();
    clock.now += 1;
    await handler(apiRequest('/api/ref/faculty'));
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a failed check', () => new Response('[{"FACULTY_ID":1}]')],
    ['a redirect', () => new Response('', { status: 302 })],
    ['an upstream 429', () => new Response('', { status: 429 })],
  ])('is written for %s', async (_name, answer) => {
    const { handler, cache } = setup(answer);
    await handler(apiRequest('/api/ref/faculty'));
    expect(cache.stored.has(`${EDGE}/negative/ref/faculty`)).toBe(true);
  });

  it('is not written for a field error the upstream sent', async () => {
    const { handler, inner } = setup(
      () => new Response(subjectIdLength, { status: 400 }),
    );
    const path = `/api/teach-table${SUBJECT_QUERY}`;
    expect((await handler(apiRequest(path))).status).toBe(400);
    expect((await handler(apiRequest(path))).status).toBe(400);
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it('is not written when the egress refuses', async () => {
    const handler = createHandler({
      egress: (address) => Promise.reject(new EgressRefusedError(address)),
      now: () => NOW_MS,
    });
    const cache = new FakeCache();
    await handler(apiRequest('/api/ref/faculty'), {
      cache,
      waitUntil: new LateWork().waitUntil,
    });
    expect(cache.stored.size).toBe(0);
  });

  it('is not written, and nothing is kept, when the client goes away', async () => {
    const client = new AbortController();
    const { handler, cache, late } = setup((request) => {
      client.abort();
      return rejectOnAbort(request);
    });
    const response = await handler(
      apiRequest('/api/ref/faculty', { signal: client.signal }),
    );
    expect(response.status).toBe(502);
    await late.settle();
    expect(cache.stored.size).toBe(0);
  });
});
