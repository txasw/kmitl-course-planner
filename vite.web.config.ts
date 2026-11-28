import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { z } from 'zod';
import { webGuard } from './scripts/web/guardPlugin.mjs';

// The web app build (ADR-0080): one page from src/web, served under /app/, written to
// site/app with hashed files under assets/. It uses the React and Tailwind plugins as
// the extension build does. No split option is set: with one page and no dynamic import
// the build emits one script on its own, and the guard fails it otherwise, as it does
// when the graph reaches registration, diagnostics, or extension code. The build is a
// production one with the debug flag off, so the logger does nothing, and the app
// version is the package version, which the write fence stamps.

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

const packageSchema = z.object({ version: z.string() });
const { version } = packageSchema.parse(
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')),
);

export default defineConfig({
  root: fileURLToPath(new URL('./src/web', import.meta.url)),
  base: '/app/',
  mode: 'production',
  publicDir: false,
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [react(), tailwindcss(), webGuard({ root: projectRoot })],
  define: {
    __KCP_DEBUG__: 'false',
    __KCP_WEB_VERSION__: JSON.stringify(version),
  },
  build: {
    outDir: fileURLToPath(new URL('./site/app', import.meta.url)),
    emptyOutDir: true,
    assetsDir: 'assets',
    // The app is one script on purpose, so the size warning, whose advice is to split
    // it, is raised clear of it. Size is noted in review rather than budgeted.
    chunkSizeWarningLimit: 4096,
  },
});
