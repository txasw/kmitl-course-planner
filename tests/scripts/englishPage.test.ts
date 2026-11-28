import { describe, expect, it } from 'vitest';
import { englishPage } from '../../scripts/web/englishPage.mjs';

// The English web app page is the built Thai page with only its language and social card
// locale changed, so both pages load the same hashed script and stylesheet.

describe('the English web app page', () => {
  const thai = [
    '<!doctype html>',
    '<html lang="th">',
    '<meta property="og:locale" content="th_TH" />',
    '<script type="module" src="/app/assets/index-abc.js"></script>',
  ].join('\n');

  it('changes only the language and the social card locale', () => {
    expect(englishPage(thai)).toBe(
      [
        '<!doctype html>',
        '<html lang="en">',
        '<meta property="og:locale" content="en_US" />',
        '<script type="module" src="/app/assets/index-abc.js"></script>',
      ].join('\n'),
    );
  });

  it('fails a page that does not hold each changed text once', () => {
    expect(() => englishPage(thai.replace('th_TH', 'th'))).toThrow(/og:locale/);
    expect(() => englishPage(`${thai}\n<html lang="th">`)).toThrow(/2 times/);
  });
});
