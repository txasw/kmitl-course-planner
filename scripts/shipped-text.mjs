// The text scan of every file KCP ships outside the extension stores (ADR-0080): the web
// build guard runs it on what the build emits, and the deploy check runs it on the app and
// the Worker bundle it publishes. A file fails when it holds the debug canary, which every
// debug module carries, or names a registration write. It uses the Node standard library
// alone, so the deploy job can run it before it installs any package.

import { WRITE_NAMES } from './write-names.mjs';

/** The literal every debug only module embeds. */
export const DEBUG_CANARY = 'kcp-debug-canary';

/**
 * What a shipped file must not hold, one line per problem.
 * @param {string} fileName the name the problems are reported under
 * @param {string} text the file's text
 * @returns {string[]}
 */
export function shippedTextProblems(fileName, text) {
  const problems = [];
  if (text.includes(DEBUG_CANARY)) {
    problems.push(`${fileName} holds the debug canary`);
  }
  for (const name of WRITE_NAMES) {
    if (text.includes(name)) {
      problems.push(`${fileName} names the registration write ${name}`);
    }
  }
  return problems;
}
