// The shared look of the web notices: a strip under the panel header, inset from the
// screen edges and the safe areas like the save failure strip, whose text wraps in full
// beside one action.

/** The strip's own classes, with its border and fill classes added by each notice. */
export const NOTICE_STRIP =
  'mt-2 mr-[calc(12px_+_var(--kcp-safe-right))] ml-[calc(12px_+_var(--kcp-safe-left))] flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-kcp border px-3 py-2 text-xs sm:mr-[calc(16px_+_var(--kcp-safe-right))] sm:ml-[calc(16px_+_var(--kcp-safe-left))]';

/** The strip's one action button, on the surface fill. */
export const NOTICE_ACTION =
  'inline-flex shrink-0 items-center justify-center rounded-kcp border border-border bg-surface px-3 font-semibold text-ink hover:bg-surface-alt';
