// The layout of a strip under the panel header, such as the save failure strip and the
// web notices: inset from the screen edges and the safe areas, with its text wrapping in
// full beside one action. Each strip adds its own border and fill classes.

export const STRIP_LAYOUT =
  'mt-2 mr-[calc(12px_+_var(--kcp-safe-right))] ml-[calc(12px_+_var(--kcp-safe-left))] flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-kcp border px-3 py-2 text-xs sm:mr-[calc(16px_+_var(--kcp-safe-right))] sm:ml-[calc(16px_+_var(--kcp-safe-left))]';
