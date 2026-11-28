// Whether the browser showing the web app can install the KCP extension, and which store
// it would come from (ADR-0080). The web app asks to install only where installing works:
// a Chromium browser on a computer, and Firefox on a computer or on Android, which takes
// extensions from version 142. Every browser on iPhone and iPad is WebKit under its own
// name and takes no store extension, Safari takes none on any platform, and Chromium on
// Android takes none, so each of those gives no target. An iPad in desktop mode reads as
// Safari on a Mac, which gives no target either.
//
// The choice reads the user agent string, and the mobile flag of the user agent client
// hints where Chromium offers it, since a Chromium phone can ask for the desktop site and
// drop Android from its string. The client hints arrive as an unknown browser object, so
// they pass through a schema first; anything else counts as absent.

import { z } from 'zod';

export type InstallTarget = 'chromium' | 'firefox';

export interface InstallTargetInput {
  /** The browser's user agent string. */
  userAgent: string;
  /** The browser's user agent client hints object, when it offers one. */
  userAgentData: unknown;
}

const clientHintsSchema = z.object({ mobile: z.boolean() });

const APPLE_MOBILE = /iPhone|iPad|iPod/;
const FIREFOX = /\bFirefox\//;
const CHROMIUM = /\b(?:Chrome|Chromium)\//;
const ANDROID = /\bAndroid\b/;

/** The store the browser can install the extension from, or null when it can install none. */
export function installTarget({
  userAgent,
  userAgentData,
}: InstallTargetInput): InstallTarget | null {
  if (APPLE_MOBILE.test(userAgent)) return null;
  if (FIREFOX.test(userAgent)) return 'firefox';
  if (!CHROMIUM.test(userAgent)) return null;
  const hints = clientHintsSchema.safeParse(userAgentData);
  const mobile = hints.success && hints.data.mobile;
  return mobile || ANDROID.test(userAgent) ? null : 'chromium';
}
