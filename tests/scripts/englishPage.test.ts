import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ENGLISH_DISCLAIMER,
  englishPage,
} from '../../scripts/web/englishPage.mjs';
import en from '../../src/lib/i18n/en.json';
import th from '../../src/lib/i18n/th.json';

// The English web app page is the built Thai page with only its language, its meta
// description, and its social card locale changed, so both pages load the same hashed
// script and stylesheet.

const THAI_DISCLAIMER =
  'KCP: Course Planner for KMITL เป็นโครงการอิสระของนักศึกษา ไม่เกี่ยวข้องกับ ไม่ได้รับการสนับสนุนจาก และไม่ได้รับการรับรองจากสถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง (สจล.)';

function read(file: string): string {
  return readFileSync(resolve(process.cwd(), file), 'utf8');
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

describe('the English web app page', () => {
  const thai = [
    '<!doctype html>',
    '<html lang="th">',
    `<meta name="description" content="${THAI_DISCLAIMER}" />`,
    '<meta property="og:locale" content="th_TH" />',
    '<script type="module" src="/app/assets/index-abc.js"></script>',
  ].join('\n');

  it('changes only the language, the description, and the social card locale', () => {
    expect(englishPage(thai)).toBe(
      [
        '<!doctype html>',
        '<html lang="en">',
        `<meta name="description" content="${ENGLISH_DISCLAIMER}" />`,
        '<meta property="og:locale" content="en_US" />',
        '<script type="module" src="/app/assets/index-abc.js"></script>',
      ].join('\n'),
    );
  });

  it('fails a page that does not hold each changed text once', () => {
    expect(() => englishPage(thai.replace('th_TH', 'th'))).toThrow(/og:locale/);
    expect(() => englishPage(`${thai}\n<html lang="th">`)).toThrow(/2 times/);
    expect(() => englishPage(thai.replace('(สจล.)', ''))).toThrow(
      /content="KCP/,
    );
  });

  it('writes the page template with each change in place', () => {
    const page = englishPage(read('src/web/index.html'));
    expect(page).toContain('<html lang="en">');
    expect(page).toContain(`content="${ENGLISH_DISCLAIMER}"`);
    expect(page).not.toContain(THAI_DISCLAIMER);
  });

  it('describes the English page with the privacy policy disclaimer', () => {
    expect(collapse(read('docs/PRIVACY.md'))).toContain(ENGLISH_DISCLAIMER);
  });

  it('uses the disclaimers the app shows in its menu', () => {
    expect(ENGLISH_DISCLAIMER).toBe(en['web.disclaimer']);
    expect(THAI_DISCLAIMER).toBe(th['web.disclaimer']);
  });
});
