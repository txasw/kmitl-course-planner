// The Worker of the site at kcp.cecs.sh. Cloudflare runs it first only for /api and
// /api/*, which it answers with the proxy handler, and for a missing static file, which
// it hands back to the assets binding with the site headers added, because a response
// built by a Worker does not get the headers of site/_headers.

import { createHandler } from './handler';
import { egress } from './egress';
import { readEnv } from './env';
import { withSiteHeaders } from './headers';

const handleApi = createHandler({ egress, now: Date.now });

function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

export default {
  async fetch(request: Request, env: unknown): Promise<Response> {
    if (isApiPath(new URL(request.url).pathname)) {
      return handleApi(request);
    }
    const asset = await readEnv(env).ASSETS.fetch(request);
    return withSiteHeaders(asset);
  },
};
