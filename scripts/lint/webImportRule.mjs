// The lint rule that keeps the web app's own modules out of every other product module
// (ADR-0080). Shared and extension code under src/ may not import src/web/, so no web
// only module, such as the web send or the entry, can enter the extension graph; the web
// build guard covers only the other direction. The no-restricted-imports patterns match a
// specifier as written, and a relative path cannot tell src/web/ from src/features/web/
// that way, so this rule resolves each specifier against the importing file and the
// project aliases before it compares folders. The project root comes in as the rule's
// option, so the rule reads no location of its own.

import path from 'node:path';

function within(file, folder) {
  const relative = path.relative(folder, file);
  return (
    relative === '' ||
    (!relative.startsWith('..') && !path.isAbsolute(relative))
  );
}

/** The project aliases, the longer first so @@ is not read as @ followed by @. */
function aliasesOf(root) {
  const src = path.join(root, 'src');
  return [
    ['@@', root],
    ['~~', root],
    ['@', src],
    ['~', src],
  ];
}

/** The file a specifier names, or null for a package. */
function resolve(specifier, importer, aliases) {
  const bare = specifier.replace(/\?.*$/, '');
  if (bare.startsWith('.')) {
    return path.resolve(path.dirname(importer), bare);
  }
  for (const [alias, target] of aliases) {
    if (bare === alias || bare.startsWith(`${alias}/`)) {
      return path.join(target, bare.slice(alias.length));
    }
  }
  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
const noWebImport = {
  meta: {
    type: 'problem',
    docs: { description: 'Forbid importing src/web outside the web app' },
    messages: {
      web: 'Only the web app imports its modules under src/web (ADR-0080).',
    },
    schema: [
      {
        type: 'object',
        properties: { root: { type: 'string' } },
        required: ['root'],
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const [{ root }] = context.options;
    const web = path.join(root, 'src', 'web');
    const aliases = aliasesOf(root);
    const importer = context.filename;
    if (within(importer, web)) return {};
    function check(node) {
      const { source } = node;
      if (
        source === null ||
        source === undefined ||
        source.type !== 'Literal' ||
        typeof source.value !== 'string'
      ) {
        return;
      }
      const target = resolve(source.value, importer, aliases);
      if (target !== null && within(target, web)) {
        context.report({ node: source, messageId: 'web' });
      }
    }
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};

/** The project's own lint rules, under the kcp prefix. */
export const kcpPlugin = Object.freeze({
  rules: { 'no-web-import': noWebImport },
});
