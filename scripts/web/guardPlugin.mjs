// The web build's module guard (ADR-0080). The web app carries no registration helper and
// no diagnostics, so the build fails when the module graph reaches any of their code, an
// extension entrypoint, the extension framework, or any module whose source holds the
// debug canary, which every debug module carries wherever it lives, when what it emits
// holds that canary or a registration write name, or when it emits more than one script
// or meets a dynamic import. One script means a tab left open across a deploy never asks
// for a lazy chunk the deploy removed.
//
// The check itself is a pure function over a description of the graph and the output, so
// its unit test feeds it fixture graphs; the plugin only reads that description from the
// bundler in generateBundle, where every module and every emitted file is known.

import { WRITE_NAMES } from '../write-names.mjs';

/** Folders of the project whose modules may never enter the web graph. */
const FORBIDDEN_FOLDERS = Object.freeze([
  'src/features/regis/',
  'src/lib/regis/',
  'src/features/diagnostics/',
  'src/lib/contract/',
  'src/lib/api/debug/',
  'src/entrypoints/',
]);

/** The extension framework's packages, by name or scope. */
const FORBIDDEN_PACKAGE = /^(?:wxt|@wxt-dev\/[^/]+)$/;

/** Specifiers that only the extension framework resolves. */
const FORBIDDEN_SPECIFIER = /^(?:wxt(?:\/.*)?|#imports)$/;

const CANARY = 'kcp-debug-canary';

const NODE_MODULES = '/node_modules/';

/** A module id as a forward slash path without the virtual prefix or a query. */
function normalize(id) {
  return id.replace(/^\0/, '').replace(/\?.*$/, '').replaceAll('\\', '/');
}

/** The package a resolved module belongs to, or null for a project file. */
function packageOf(path) {
  const at = path.lastIndexOf(NODE_MODULES);
  if (at === -1) return null;
  const parts = path.slice(at + NODE_MODULES.length).split('/');
  const [first = '', second = ''] = parts;
  return first.startsWith('@') ? `${first}/${second}` : first;
}

/**
 * Why a module may not enter the web graph, or null when it may.
 * @param {string} id the bundler's module id
 * @param {string} root the project root
 */
function forbiddenReason(id, root) {
  const path = normalize(id);
  if (FORBIDDEN_SPECIFIER.test(path)) {
    return `${path} is an extension framework module`;
  }
  const name = packageOf(path);
  if (name !== null) {
    return FORBIDDEN_PACKAGE.test(name)
      ? `${path} belongs to the extension framework (${name})`
      : null;
  }
  const base = `${normalize(root).replace(/\/$/, '')}/`;
  if (!path.toLowerCase().startsWith(base.toLowerCase())) return null;
  const relative = path.slice(base.length);
  const folder = FORBIDDEN_FOLDERS.find((prefix) =>
    relative.startsWith(prefix),
  );
  return folder === undefined
    ? null
    : `${relative} is under ${folder}, which the web app never loads`;
}

/**
 * Every reason the web build must fail, empty when it may ship.
 * @param {{
 *   root: string,
 *   modules: readonly {
 *     id: string,
 *     code: string | null,
 *     dynamicImports: readonly string[],
 *   }[],
 *   chunks: readonly string[],
 *   files: readonly { fileName: string, text: string }[],
 * }} graph
 * @returns {string[]}
 */
export function checkWebGraph({ root, modules, chunks, files }) {
  const problems = [];
  for (const { id, code, dynamicImports } of modules) {
    const reason = forbiddenReason(id, root);
    if (reason !== null) problems.push(reason);
    if (code?.includes(CANARY) === true) {
      problems.push(
        `${normalize(id)} holds the debug canary, so it is a debug module the web app never loads`,
      );
    }
    for (const target of dynamicImports) {
      problems.push(
        `${normalize(id)} imports ${normalize(target)} dynamically, which would emit a lazy chunk`,
      );
    }
  }
  if (chunks.length !== 1) {
    problems.push(
      `the build emits ${String(chunks.length)} scripts (${chunks.join(', ')}), not exactly one`,
    );
  }
  for (const { fileName, text } of files) {
    if (text.includes(CANARY)) {
      problems.push(`${fileName} holds the debug canary`);
    }
    for (const name of WRITE_NAMES) {
      if (text.includes(name)) {
        problems.push(`${fileName} names the registration write ${name}`);
      }
    }
  }
  return problems;
}

function textOf(output) {
  if (output.type === 'chunk') return output.code;
  return typeof output.source === 'string'
    ? output.source
    : new TextDecoder().decode(output.source);
}

/**
 * The Vite plugin that runs the check on the finished web bundle.
 * @param {{ root: string }} options the project root, against which folders are read
 * @returns {import('vite').Plugin}
 */
export function webGuard({ root }) {
  return {
    name: 'kcp-web-guard',
    apply: 'build',
    // After the core plugins, so the page and the stylesheet are already in the bundle.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const modules = [...this.getModuleIds()].map((id) => {
        const info = this.getModuleInfo(id);
        return {
          id,
          code: info?.code ?? null,
          dynamicImports: info?.dynamicallyImportedIds ?? [],
        };
      });
      const outputs = Object.values(bundle);
      const problems = checkWebGraph({
        root,
        modules,
        chunks: outputs
          .filter((output) => output.type === 'chunk')
          .map((output) => output.fileName),
        files: outputs.map((output) => ({
          fileName: output.fileName,
          text: textOf(output),
        })),
      });
      if (problems.length > 0) {
        this.error(
          `The web build reached code it must not ship:\n${problems.join('\n')}`,
        );
      }
    },
  };
}
