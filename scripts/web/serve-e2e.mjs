// Serves the built site to the web end to end specs (ADR-0080) with wrangler dev, for the
// Playwright web server. The arguments pass through to wrangler dev. Its error output is
// forwarded, so a Worker that does not compile or a port already taken names its cause in
// the run, except the failed TLS handshake it logs each time a browser refuses the local
// certificate before it is told to ignore it, which says nothing about a spec.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const WRANGLER = path.join(
  ROOT,
  'node_modules',
  'wrangler',
  'bin',
  'wrangler.js',
);
const HANDSHAKE = 'TLS handshake failed';

/** A line of terminal output without its colour codes. */
function plainText(line) {
  return line.replaceAll('\u001b', '').replace(/\[[\d;]*m/g, '');
}

const child = spawn(
  process.execPath,
  [WRANGLER, 'dev', ...process.argv.slice(2)],
  { cwd: ROOT, stdio: ['ignore', 'inherit', 'pipe'] },
);

// The handshake error is followed by blank lines, which go with it.
let dropping = false;
createInterface({ input: child.stderr }).on('line', (line) => {
  const plain = plainText(line);
  if (plain.includes(HANDSHAKE)) {
    dropping = true;
    return;
  }
  if (dropping && plain.trim() === '') return;
  dropping = false;
  process.stderr.write(`${line}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    child.kill(signal);
  });
}
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal === null ? 0 : 1);
});
