// The bindings the Worker reads from its environment, checked at the boundary like any
// other input. The assets binding serves the static site; the Worker reaches it only
// for a missing file, since every other path outside /api is served without it.

import { z } from 'zod';

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

function isAssetsBinding(value: unknown): value is AssetsBinding {
  return (
    typeof value === 'object' &&
    value !== null &&
    'fetch' in value &&
    typeof value.fetch === 'function'
  );
}

// A custom check keeps the binding object itself, so its fetch is called on the
// binding it belongs to rather than on a copy.
const envSchema = z.object({
  ASSETS: z.custom<AssetsBinding>(isAssetsBinding),
});

export type WorkerEnv = z.infer<typeof envSchema>;

/** The checked environment; a missing binding is a deploy fault and throws. */
export function readEnv(env: unknown): WorkerEnv {
  return envSchema.parse(env);
}
