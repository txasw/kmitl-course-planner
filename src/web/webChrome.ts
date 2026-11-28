import type {
  ShellChrome,
  ShellMenuLink,
} from '@/features/shell/ShellChromeContext';
import type { InstallTarget } from '@/lib/web/installTarget';

/** The landing download section, which says where the extension installs. */
export const EXTENSION_DOWNLOAD: ShellMenuLink['href'] = {
  th: '/#download',
  en: '/en/#download',
};

// The web app's panel chrome: Beta where the extension shows its version, no close
// control, since the panel is the whole page, and the web copy for the error card and
// the Escape line. The error card tells a student whose browser keeps no plans to export
// them before reloading, since a reload would lose them. The overflow menu links to the
// landing download section, as an install item in a browser that can install the
// extension and as an about item elsewhere, and states at every width that KCP is not
// affiliated with KMITL.
export function webChrome(
  storageAvailable: boolean,
  target: InstallTarget | null,
): ShellChrome {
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
    menuLink: {
      label: target === null ? 'web.menu.about' : 'web.menu.install',
      href: EXTENSION_DOWNLOAD,
    },
    menuNote: 'web.disclaimer',
  };
}
