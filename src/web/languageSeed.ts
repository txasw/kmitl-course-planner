import type { Locale } from '@/lib/i18n/t';

// The panel language a first visit starts in, from the page it opened: the Thai page at
// /app/ declares lang th and the English page at /app/en/ declares lang en (ADR-0080).
// The entry sets it before the preferences load, so stored preferences still win over
// the page. The preferences save as one object, language included, so the seed holds only
// while nothing is stored: once the student changes any preference, such as a display
// option or a catalog hide, the language the page seeded is stored with it, and later
// visits to either page open in that language.

/** The panel language for a page whose document declares the given lang. */
export function seedLanguage(documentLang: string): Locale {
  return /^en(?:-|$)/i.test(documentLang) ? 'en' : 'th';
}
