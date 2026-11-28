import type { Plugin } from 'vite';

export interface WebGraph {
  root: string;
  modules: readonly {
    id: string;
    code: string | null;
    dynamicImports: readonly string[];
  }[];
  chunks: readonly string[];
  files: readonly { fileName: string; text: string }[];
}

export function checkWebGraph(graph: WebGraph): string[];
export function webGuard(options: { root: string }): Plugin;
