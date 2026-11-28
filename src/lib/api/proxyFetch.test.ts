import { describe, expect, it, vi } from 'vitest';
import type { TeachTableQuery } from '../messaging/protocol';
import {
  currentTermEndpoint,
  curriculumEndpoint,
  departmentEndpoint,
  facultyEndpoint,
  subjectOwnerEndpoint,
  teachTableParams,
  teachTableUrl,
} from './endpoints';
import { fetchJson } from './http';
import { PROXY_ANSWERS, parseTeachTableQuery } from './proxyContract';
import { createProxyFetch } from './proxyFetch';
import type { GatewayEnv } from './types';

const NOW = Date.UTC(2026, 10, 28, 12);
const PROXY_ORIGIN = 'https://kcp.cecs.sh';

const ownerQuery: TeachTableQuery = {
  mode: 'by_subject_owner_id',
  selected_year: '2569',
  selected_semester: '1',
  selected_faculty: '01',
  search_all_faculty: false,
  selected_subject_owner_id: '32',
};

function answer(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Retry-After': '60' },
  });
}

function makeEnv(fetchImpl: typeof fetch): GatewayEnv {
  return {
    fetch: fetchImpl,
    now: () => 0,
    random: () => 0.5,
    sleep: () => Promise.resolve(),
  };
}

/** A proxied fetch over an inner fetch that answers 200 with an empty list. */
function proxied() {
  const inner = vi
    .fn<typeof fetch>()
    .mockImplementation(() => Promise.resolve(new Response('[]')));
  return { inner, fetchImpl: createProxyFetch(inner) };
}

function calledPath(inner: ReturnType<typeof proxied>['inner']): unknown {
  return inner.mock.calls[0]?.[0];
}

describe('createProxyFetch', () => {
  it('maps each reference address to its proxy path', async () => {
    const cases = [
      [facultyEndpoint.url, '/api/ref/faculty'],
      [departmentEndpoint.url, '/api/ref/department'],
      [curriculumEndpoint.url, '/api/ref/curriculum'],
      [subjectOwnerEndpoint.url, '/api/ref/subject-owner'],
      [currentTermEndpoint.url, '/api/ref/current-term'],
    ] as const;
    for (const [url, path] of cases) {
      const { inner, fetchImpl } = proxied();
      await fetchImpl(url);
      expect(calledPath(inner)).toBe(path);
    }
  });

  it('copies the teach table params to the proxy path in sorted order', async () => {
    const { inner, fetchImpl } = proxied();
    await fetchImpl(teachTableUrl(ownerQuery));
    expect(calledPath(inner)).toBe(
      '/api/teach-table?mode=by_subject_owner_id&search_all_faculty=false' +
        '&selected_faculty=01&selected_semester=1' +
        '&selected_subject_owner_id=32&selected_year=2569',
    );
  });

  it('sends a teach table path the proxy contract accepts as the same query', async () => {
    const { inner, fetchImpl } = proxied();
    await fetchImpl(teachTableUrl(ownerQuery));
    const path = calledPath(inner);
    expect(typeof path).toBe('string');
    const sent = new URL(String(path), PROXY_ORIGIN);
    expect(parseTeachTableQuery(sent.search, NOW)).toEqual({
      ok: true,
      params: teachTableParams(ownerQuery),
    });
  });

  it('sends only the client header, the accept header, and the caller signal', async () => {
    const { inner, fetchImpl } = proxied();
    const controller = new AbortController();
    await fetchImpl(new URL(facultyEndpoint.url), {
      method: 'GET',
      headers: { Accept: 'text/html', Cookie: 'a=b' },
      signal: controller.signal,
    });
    expect(inner.mock.calls[0]?.[1]).toEqual({
      method: 'GET',
      headers: { Accept: 'application/json', 'KCP-Client': 'web-1' },
      signal: controller.signal,
    });
  });

  it('reads the address and the abort signal of a Request input', async () => {
    const { inner, fetchImpl } = proxied();
    const controller = new AbortController();
    await fetchImpl(
      new Request(currentTermEndpoint.url, { signal: controller.signal }),
    );
    expect(calledPath(inner)).toBe('/api/ref/current-term');
    const signal = inner.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(false);
    controller.abort();
    expect(signal?.aborted).toBe(true);
  });

  it('answers a 403 for any other address without calling the network', async () => {
    const refused = [
      `${facultyEndpoint.url}&x=1`,
      'https://api.reg.kmitl.ac.th/faculty/',
      'https://regis.reg.kmitl.ac.th/api/?function=get-reference',
      'https://regis.reg.kmitl.ac.th/api/?function=get-teach-table-show&function=get-faculty',
      'https://example.org/api/?function=get-teach-table-show',
      '/api/ref/faculty',
    ];
    for (const url of refused) {
      const { inner, fetchImpl } = proxied();
      const response = await fetchImpl(url);
      expect(response.status).toBe(403);
      expect(inner).not.toHaveBeenCalled();
    }
  });
});

describe('the shared fetch policy over the proxy', () => {
  it('makes one request for a busy answer and keeps it as a 429', async () => {
    const inner = vi
      .fn<typeof fetch>()
      .mockImplementation(() =>
        Promise.resolve(
          answer(PROXY_ANSWERS.busy.status, PROXY_ANSWERS.busy.error),
        ),
      );
    const outcome = await fetchJson(
      teachTableUrl(ownerQuery),
      makeEnv(createProxyFetch(inner)),
    );
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outcome.status).toBe(429);
    expect(outcome.result.ok).toBe(false);
    if (!outcome.result.ok) {
      expect(outcome.result.error).toMatchObject({ kind: 'http', status: 429 });
    }
  });

  it('makes three requests for a first upstream failure', async () => {
    const { status, error } = PROXY_ANSWERS.upstreamFailed;
    const inner = vi
      .fn<typeof fetch>()
      .mockImplementation(() => Promise.resolve(answer(status, error)));
    const outcome = await fetchJson(
      facultyEndpoint.url,
      makeEnv(createProxyFetch(inner)),
    );
    expect(inner).toHaveBeenCalledTimes(3);
    expect(outcome.status).toBe(502);
  });

  it('keeps a local refusal final', async () => {
    const inner = vi.fn<typeof fetch>();
    const outcome = await fetchJson(
      'https://example.org/',
      makeEnv(createProxyFetch(inner)),
    );
    expect(inner).not.toHaveBeenCalled();
    expect(outcome.status).toBe(403);
    expect(outcome.retryCount).toBe(0);
  });
});
