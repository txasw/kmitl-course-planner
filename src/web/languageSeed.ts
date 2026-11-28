import type { Locale } from '@/lib/i18n/t';

// The panel language a first visit starts in, from the page it opened: the Thai page at
// /app/ declares lang th and the English page at /app/en/ declares lang en (ADR-0080).
// The entry sets it before the preferences load, so a language the student chose before
// still wins over the page, and a seed that nobody changed is never written back.

/** The panel language for a page whose document declares the given lang. */
export function seedLanguage(documentLang: string): Locale {
  return /^en(?:-|$)/i.test(documentLang) ? 'en' : 'th';
}
