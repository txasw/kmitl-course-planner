// Builds the web app into site/app (ADR-0080) with pnpm site:app. The Vite build writes
// the Thai page at site/app/index.html, with the module guard inside it, and this script
// then writes the English page at site/app/en/index.html from it. The folder is not
// committed; the deploy job builds it from the released commit.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { englishPage } from './englishPage.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const APP = path.join(ROOT, 'site', 'app');

await build({
  configFile: path.join(ROOT, 'vite.web.config.ts'),
  logLevel: 'warn',
});
const thai = await readFile(path.join(APP, 'index.html'), 'utf8');
await mkdir(path.join(APP, 'en'), { recursive: true });
await writeFile(path.join(APP, 'en', 'index.html'), englishPage(thai));
console.log('wrote site/app/index.html and site/app/en/index.html');
