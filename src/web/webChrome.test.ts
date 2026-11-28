import { describe, it, expect } from 'vitest';
import { createTranslator, type Locale } from '@/lib/i18n/t';
import { templateTokens } from '@/lib/i18n/template';
import { EXTENSION_DOWNLOAD } from '@/features/web/extensionDownload';
import { webChrome } from './webChrome';

const LOCALES: readonly Locale[] = ['th', 'en'];

describe('webChrome', () => {
  it('shows Beta as the badge and leaves the header without a close control', () => {
    const chrome = webChrome(true, null);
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
    expect(webChrome(true, null).errorBody).toBe('web.error.body');
    expect(webChrome(false, null).errorBody).toBe('web.error.bodyUnsaved');
  });

  it('offers to install the extension only in a browser that can install it', () => {
    for (const target of ['chromium', 'firefox'] as const) {
      expect(webChrome(true, target).menuLink).toEqual({
        label: 'web.menu.install',
        href: EXTENSION_DOWNLOAD,
      });
    }
    expect(webChrome(true, null).menuLink).toEqual({
      label: 'web.menu.about',
      href: EXTENSION_DOWNLOAD,
    });
  });

  it('links to the landing download section in each language', () => {
    expect(EXTENSION_DOWNLOAD).toEqual({
      th: '/#download',
      en: '/en/#download',
    });
  });

  it('states the disclaimer in the overflow menu', () => {
    expect(webChrome(true, null).menuNote).toBe('web.disclaimer');
  });

  // The badge carries no values, so none of its keys may hold a placeholder, or a raw
  // token would reach the pill, the line, or the screen reader phrase.
  it('uses badge keys with no placeholder in either language', () => {
    const badge = webChrome(true, null).badge;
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
