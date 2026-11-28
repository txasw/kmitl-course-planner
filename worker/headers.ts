// The response headers the Worker sends. Every /api answer, a course payload or an
// error, carries the one API set below: JSON that is never stored, sniffed, framed,
// embedded by another site, or indexed. No answer carries a cookie or any CORS header,
// so no other origin is ever invited to read one. A missing asset that reaches the
// Worker gets the site set, which mirrors the catch all block of site/_headers, because
// Cloudflare applies that file only to the assets it serves itself.

const API_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex',
});

const SITE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy':
    'accelerometer=(), autoplay=(), bluetooth=(), browsing-topics=(), camera=(), display-capture=(), encrypted-media=(), fullscreen=(), gamepad=(), geolocation=(), gyroscope=(), hid=(), idle-detection=(), local-fonts=(), magnetometer=(), microphone=(), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), serial=(), usb=(), xr-spatial-tracking=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
});

/** The headers of one /api answer, plus the Retry-After or Allow header it needs. */
export function apiHeaders(
  extra: Readonly<Record<string, string>> = {},
): Headers {
  const headers = new Headers(API_HEADERS);
  for (const [name, value] of Object.entries(extra)) {
    headers.set(name, value);
  }
  return headers;
}

/** A copy of an asset answer with each site header it lacks added. */
export function withSiteHeaders(response: Response): Response {
  const copy = new Response(response.body, response);
  for (const [name, value] of Object.entries(SITE_HEADERS)) {
    if (!copy.headers.has(name)) {
      copy.headers.set(name, value);
    }
  }
  return copy;
}
