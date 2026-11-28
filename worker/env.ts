// The bindings and variables the Worker reads from its environment, checked at the
// boundary like any other input. The assets binding serves the static site; the Worker
// reaches it only for a missing file, since every other path outside /api is served
// without it. The /api handler reads the four rate limit bindings, the salt of the
// client key, and the owner's kill switch. A missing binding or salt is a deploy fault
// and throws; the kill switch is a dashboard variable that may be absent.

import { z } from 'zod';

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

/** A rate limit binding, which counts one call per key and says whether it fits. */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

function isAssetsBinding(value: unknown): value is AssetsBinding {
  return (
    typeof value === 'object' &&
    value !== null &&
    'fetch' in value &&
    typeof value.fetch === 'function'
  );
}

function isRateLimit(value: unknown): value is RateLimit {
  return (
    typeof value === 'object' &&
    value !== null &&
    'limit' in value &&
    typeof value.limit === 'function'
  );
}

// A custom check keeps the binding object itself, so its method is called on the
// binding it belongs to rather than on a copy.
const assetsEnvSchema = z.object({
  ASSETS: z.custom<AssetsBinding>(isAssetsBinding),
});

const rateLimit = z.custom<RateLimit>(isRateLimit);

const apiEnvSchema = z.object({
  UPSTREAM_CLIENT: rateLimit,
  UPSTREAM_BUDGET: rateLimit,
  UPSTREAM_KEY: rateLimit,
  UPSTREAM_FAILURES: rateLimit,
  CLIENT_KEY_SALT: z.string().min(1),
  UPSTREAM_MODE: z.unknown().optional(),
});

export type AssetsEnv = z.infer<typeof assetsEnvSchema>;
export type ApiEnv = z.infer<typeof apiEnvSchema>;

/** The checked environment of a missing file request. */
export function readAssetsEnv(env: unknown): AssetsEnv {
  return assetsEnvSchema.parse(env);
}

/** The checked environment of an /api request. */
export function readApiEnv(env: unknown): ApiEnv {
  return apiEnvSchema.parse(env);
}

/** How the Worker may reach the upstream, set by the owner in the dashboard. */
export type UpstreamMode = 'on' | 'cache-only' | 'off';

/**
 * The mode a variable value names. An absent variable means on; a value that is
 * neither the text on nor the text cache-only means off, whatever its type, so a typo
 * stops upstream traffic rather than letting it through.
 */
export function upstreamModeOf(value: unknown): UpstreamMode {
  if (value === undefined || value === 'on') {
    return 'on';
  }
  return value === 'cache-only' ? 'cache-only' : 'off';
}
