// The English web app page, written from the built Thai page. Only the page language and
// its social card locale change, so both pages load the same hashed script and
// stylesheet. Each change names the exact text it replaces, which the Thai page must hold
// once, so a page that drifts from its template fails the build rather than ship half
// translated.

const CHANGES = Object.freeze([
  ['<html lang="th">', '<html lang="en">'],
  [
    '<meta property="og:locale" content="th_TH" />',
    '<meta property="og:locale" content="en_US" />',
  ],
]);

/**
 * @param {string} thai the built Thai page
 * @returns {string}
 */
export function englishPage(thai) {
  return CHANGES.reduce((page, [from, to]) => {
    const count = page.split(from).length - 1;
    if (count !== 1) {
      throw new Error(
        `the built page holds ${from} ${String(count)} times, not once`,
      );
    }
    return page.replace(from, to);
  }, thai);
}
