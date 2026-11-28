import type { Plugin } from 'vite';

export const FORBIDDEN_FOLDERS: readonly string[];

export interface WebGraph {
  root: string;
  modules: readonly { id: string; dynamicImports: readonly string[] }[];
  chunks: readonly string[];
  files: readonly { fileName: string; text: string }[];
}

export function forbiddenReason(id: string, root: string): string | null;
export function checkWebGraph(graph: WebGraph): string[];
export function webGuard(options: { root: string }): Plugin;
