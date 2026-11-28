import { describe, it, expect } from 'vitest';
import { createTranslator, type Locale } from '@/lib/i18n/t';
import { templateTokens } from '@/lib/i18n/template';
import { webChrome } from './webChrome';

const LOCALES: readonly Locale[] = ['th', 'en'];

describe('webChrome', () => {
  it('shows Beta as the badge and leaves the header without a close control', () => {
    const chrome = webChrome(true);
    expect(chrome.badge).toEqual({
      pill: 'header.betaTag',
      line: 'header.betaLine',
      phrase: 'header.beta',
      values: {},
    });
    expect(chrome.onClose).toBeNull();
    expect(chrome.escapeLine).toBe('web.shortcuts.escape');
  });

  it('asks for an export before a reload when the browser keeps no plans', () => {
    expect(webChrome(true).errorBody).toBe('web.error.body');
    expect(webChrome(false).errorBody).toBe('web.error.bodyUnsaved');
  });

  // The badge carries no values, so none of its keys may hold a placeholder, or a raw
  // token would reach the pill, the line, or the screen reader phrase.
  it('uses badge keys with no placeholder in either language', () => {
    const badge = webChrome(true).badge;
    expect(badge).not.toBeNull();
    if (badge === null) return;
    for (const locale of LOCALES) {
      const t = createTranslator(locale);
      for (const key of [badge.pill, badge.line, badge.phrase]) {
        expect(templateTokens(t(key))).toEqual([]);
      }
    }
  });
});
