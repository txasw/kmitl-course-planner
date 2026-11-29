// The shape and text check of what the site deploy publishes beside the committed landing
// pages (ADR-0080): the web app that pnpm site:app builds and the Worker bundle that
// wrangler deploy --dry-run writes. The build job of the deploy workflow stages both in one
// folder and uploads it; the deploy job downloads it and runs this check, read from the
// released commit, before it installs anything, and the ci workflow runs it on the same
// staging so a pull request meets what the deploy would refuse. It uses the Node standard
// library alone.

import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { shippedTextProblems } from '../shipped-text.mjs';

/** The folders the staging holds, relative to its root. */
const FOLDERS = Object.freeze(['app', 'app/en', 'app/assets', 'worker']);

/** The files it must hold: the two app pages, and the bundle and the note Wrangler writes. */
const FIXED_FILES = Object.freeze([
  'app/index.html',
  'app/en/index.html',
  'worker/index.js',
  'worker/README.md',
]);

/** The app's script and stylesheet, named by Vite with a hash of their content. */
const APP_ASSET = /^app\/assets\/[A-Za-z0-9_-]+\.(js|css)$/;

/**
 * Every entry under a folder, as paths relative to the staging root with forward slashes.
 * @param {string} root
 * @param {string} relative
 * @returns {{ path: string, kind: 'file' | 'folder' | 'other' }[]}
 */
function entriesUnder(root, relative) {
  return readdirSync(join(root, relative)).flatMap((name) => {
    const path = relative === '' ? name : `${relative}/${name}`;
    const stats = lstatSync(join(root, path));
    if (stats.isDirectory()) {
      return [{ path, kind: 'folder' }, ...entriesUnder(root, path)];
    }
    return [{ path, kind: stats.isFile() ? 'file' : 'other' }];
  });
}

/**
 * What is wrong with a staging folder, one line per problem; none means it may be
 * published.
 * @param {string} root the staging folder
 * @returns {string[]}
 */
export function deployArtifactProblems(root) {
  const problems = [];
  const files = [];
  for (const { path, kind } of entriesUnder(root, '')) {
    if (kind === 'other') {
      problems.push(`${path} is neither a file nor a folder`);
    } else if (kind === 'folder') {
      if (!FOLDERS.includes(path)) problems.push(`${path}/ is not expected`);
    } else if (FIXED_FILES.includes(path) || APP_ASSET.test(path)) {
      files.push(path);
    } else {
      problems.push(`${path} is not expected`);
    }
  }
  for (const path of FIXED_FILES) {
    if (!files.includes(path)) problems.push(`${path} is missing`);
  }
  for (const extension of ['js', 'css']) {
    const count = files.filter(
      (path) => APP_ASSET.test(path) && path.endsWith(`.${extension}`),
    ).length;
    if (count !== 1) {
      problems.push(
        `app/assets holds ${String(count)} .${extension} files, not exactly one`,
      );
    }
  }
  for (const path of files) {
    problems.push(
      ...shippedTextProblems(path, readFileSync(join(root, path), 'utf8')),
    );
  }
  return problems;
}
