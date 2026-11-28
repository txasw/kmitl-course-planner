// The English web app page, written from the built Thai page. Only the page language, its
// meta description, which holds the disclaimer, and its social card locale change, so
// both pages load the same hashed script and stylesheet. Each change names the exact text
// it replaces, which the Thai page must hold once, so a page that drifts from its
// template fails the build rather than ship half translated. The English disclaimer is
// the docs/PRIVACY.md sentence word for word, which its test pins.

const THAI_DISCLAIMER =
  'KCP: Course Planner for KMITL เป็นโครงการอิสระของนักศึกษา ไม่เกี่ยวข้องกับ ไม่ได้รับการสนับสนุนจาก และไม่ได้รับการรับรองจากสถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง (สจล.)';

/** The English disclaimer the English page describes itself with. */
export const ENGLISH_DISCLAIMER =
  "KCP: Course Planner for KMITL is an independent student project. It is not affiliated with, sponsored by, or endorsed by King Mongkut's Institute of Technology Ladkrabang (KMITL).";

const CHANGES = Object.freeze([
  ['<html lang="th">', '<html lang="en">'],
  [`content="${THAI_DISCLAIMER}"`, `content="${ENGLISH_DISCLAIMER}"`],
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
