import { afterEach, describe, expect, it, vi } from 'vitest';
import faculty from '../tests/fixtures/faculty.capture.json?raw';
import { FakeCache, fakeApiEnv, LateWork } from './fakes';
import worker from './index';

const SITE = 'https://kcp.cecs.sh';

/** A runtime fetch that answers the faculty list, so no test reaches a network. */
function stubRuntimeFetch(): ReturnType<typeof vi.fn<typeof fetch>> {
  const runtimeFetch = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(faculty)),
  );
  vi.stubGlobal('fetch', runtimeFetch);
  return runtimeFetch;
}

/** The runtime's default cache, so the entry finds the cache it runs over. */
function stubRuntimeCache(): FakeCache {
  const cache = new FakeCache();
  vi.stubGlobal('caches', { default: cache });
  return cache;
}

function assetsEnv(answer: Response) {
  const assetsFetch = vi.fn<(request: Request) => Promise<Response>>(() =>
    Promise.resolve(answer),
  );
  return {
    env: { ...fakeApiEnv(Date.now), ASSETS: { fetch: assetsFetch } },
    assetsFetch,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the Worker entry', () => {
  it('answers an /api path through the handler and its egress', async () => {
    const runtimeFetch = stubRuntimeFetch();
    const cache = stubRuntimeCache();
    const late = new LateWork();
    const { env, assetsFetch } = assetsEnv(new Response('asset'));
    const response = await worker.fetch(
      new Request(`${SITE}/api/ref/faculty`, {
        headers: { 'KCP-Client': 'web-1', 'Sec-Fetch-Site': 'same-origin' },
      }),
      env,
      late,
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(faculty);
    await late.settle();
    expect([...cache.stored.keys()]).toEqual([
      'https://kcp.cecs.sh/__edge-cache/v1/ref/faculty',
    ]);
    const [request] = runtimeFetch.mock.calls[0] ?? [];
    expect(request instanceof Request ? request.url : request).toBe(
      'https://api.reg.kmitl.ac.th/faculty/?function=get-faculty',
    );
    expect(assetsFetch).not.toHaveBeenCalled();
  });

  it.each(['/api', '/api/'])(
    'answers %s with the handler 404 and no fetch',
    async (path) => {
      const runtimeFetch = stubRuntimeFetch();
      stubRuntimeCache();
      const { env } = assetsEnv(new Response('asset'));
      const response = await worker.fetch(
        new Request(`${SITE}${path}`),
        env,
        new LateWork(),
      );
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'not_found' });
      expect(runtimeFetch).not.toHaveBeenCalled();
    },
  );

  it('hands a missing file to the assets binding with the site headers', async () => {
    const runtimeFetch = stubRuntimeFetch();
    const { env, assetsFetch } = assetsEnv(
      new Response('missing', { status: 404 }),
    );
    const response = await worker.fetch(
      new Request(`${SITE}/apis/missing.png`),
      env,
      new LateWork(),
    );
    expect(assetsFetch).toHaveBeenCalledOnce();
    expect(response.status).toBe(404);
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    expect(response.headers.get('Content-Security-Policy')).toContain(
      "default-src 'none'",
    );
    expect(response.headers.has('Set-Cookie')).toBe(false);
    expect(runtimeFetch).not.toHaveBeenCalled();
  });

  it('refuses an /api request in an environment without the bindings', async () => {
    stubRuntimeFetch();
    stubRuntimeCache();
    const { assetsFetch } = assetsEnv(new Response('asset'));
    await expect(
      worker.fetch(
        new Request(`${SITE}/api/ref/faculty`, {
          headers: { 'KCP-Client': 'web-1' },
        }),
        { ASSETS: { fetch: assetsFetch } },
        new LateWork(),
      ),
    ).rejects.toThrow();
  });

  it('refuses an environment without the assets binding', async () => {
    stubRuntimeFetch();
    await expect(
      worker.fetch(
        new Request(`${SITE}/missing`),
        { ASSETS: {} },
        new LateWork(),
      ),
    ).rejects.toThrow();
  });
});
