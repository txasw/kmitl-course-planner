// The Worker of the site at kcp.cecs.sh. Cloudflare runs it first only for /api and
// /api/*, which it answers with the proxy handler over the data centre's cache and its
// rate limit bindings, and for a missing static file, which it hands back to the
// assets binding with the site headers added, because a response built by a Worker
// does not get the headers of site/_headers. A fault inside /api, such as a missing
// binding or a cache or counter call that rejects, still answers with the API headers,
// as a try later answer the client does not retry, so a Worker that misbehaves is not
// called three times for each search.

import { defaultCache } from './edgeCache';
import { egress } from './egress';
import { readApiEnv, readAssetsEnv } from './env';
import { unavailable } from './errors';
import { createHandler } from './handler';
import { withSiteHeaders } from './headers';

/** The part of the runtime's execution context the Worker uses. */
interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

/** How long a client waits after a fault inside the Worker. */
const FAULT_RETRY_AFTER_SECONDS = 60;

const handleApi = createHandler({
  egress,
  now: Date.now,
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
});

function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

export default {
  async fetch(
    request: Request,
    env: unknown,
    ctx: ExecutionContext,
  ): Promise<Response> {
    if (isApiPath(new URL(request.url).pathname)) {
      try {
        return await handleApi(request, {
          env: readApiEnv(env),
          cache: defaultCache(),
          waitUntil: (promise) => {
            ctx.waitUntil(promise);
          },
        });
      } catch {
        return unavailable(FAULT_RETRY_AFTER_SECONDS);
      }
    }
    const asset = await readAssetsEnv(env).ASSETS.fetch(request);
    return withSiteHeaders(asset);
  },
};
