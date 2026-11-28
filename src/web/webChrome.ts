import type { ShellChrome } from '@/features/shell/ShellChromeContext';

// The web app's panel chrome: Beta where the extension shows its version, no close
// control, since the panel is the whole page, and the web copy for the error card and
// the Escape line. The error card tells a student whose browser keeps no plans to export
// them before reloading, since a reload would lose them.
export function webChrome(storageAvailable: boolean): ShellChrome {
  return {
    badge: {
      pill: 'header.betaTag',
      line: 'header.betaLine',
      phrase: 'header.beta',
      values: {},
    },
    onClose: null,
    errorBody: storageAvailable ? 'web.error.body' : 'web.error.bodyUnsaved',
    escapeLine: 'web.shortcuts.escape',
    menuLink: null,
    menuNote: null,
  };
}
