// The Worker of the site at kcp.cecs.sh. Cloudflare runs it first only for /api and
// /api/*, which it answers with the proxy handler over the data centre's cache, and for
// a missing static file, which it hands back to the assets binding with the site
// headers added, because a response built by a Worker does not get the headers of
// site/_headers.

import { defaultCache } from './edgeCache';
import { egress } from './egress';
import { readEnv } from './env';
import { createHandler } from './handler';
import { withSiteHeaders } from './headers';

/** The part of the runtime's execution context the Worker uses. */
interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

const handleApi = createHandler({ egress, now: Date.now });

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
      return handleApi(request, {
        cache: defaultCache(),
        waitUntil: (promise) => {
          ctx.waitUntil(promise);
        },
      });
    }
    const asset = await readEnv(env).ASSETS.fetch(request);
    return withSiteHeaders(asset);
  },
};
