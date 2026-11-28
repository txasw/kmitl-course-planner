import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useStore } from 'zustand';
import { backToEditing } from '@/features/shell/ExportEntry';
import { PanelFrame } from '@/features/shell/PanelFrame';
import { uiStore } from '@/features/shell/uiStore';
import { rootOf } from '@/features/shell/useFocusTrap';
import { useTranslation } from '@/features/shell/useTranslation';
import { useVisualViewportInset } from '@/features/shell/useVisualViewportInset';
import { VIEWPORT_FIT } from '@/lib/ui/viewportInset';

// The web app's frame around the shared panel. On the web the panel is the page, so it
// is not a dialog: no dialog role, no focus trap, no scroll lock, and no close path. A
// visually hidden h1 names the app with Beta, so the panel title that follows it stays
// a second level heading under one page heading, and the panel keeps its single main
// region. Like the overlay, the panel fills the part of the screen a phone keyboard
// leaves.
//
// Escape that no inner surface claimed leaves the export page, as it does in the
// extension, and does nothing while editing, since there is nothing to close. The
// listener sits on the panel's root node, the shadow root on the page, which is above
// the React root, so every inner surface, native or React, has had the press first,
// and one that claimed it by preventing its default keeps it (ADR-0056).
const TITLE_ID = 'kcp-web-title';

function useLeaveExportOnEscape(panelRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const panel = panelRef.current;
    const root = panel === null ? null : rootOf(panel);
    if (root === null) return undefined;
    const onKeyDown = (event: Event): void => {
      if (
        !(event instanceof KeyboardEvent) ||
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        uiStore.getState().viewMode !== 'preview'
      ) {
        return;
      }
      event.preventDefault();
      backToEditing();
    };
    root.addEventListener('keydown', onKeyDown);
    return () => {
      root.removeEventListener('keydown', onKeyDown);
    };
  }, [panelRef]);
}

interface WebFrameProps {
  /** The web notices, shown as strips under the panel header. */
  notices?: ReactNode;
  /** Layers that render above the panel body inside the panel node. */
  children?: ReactNode;
}

export function WebFrame({ notices, children }: WebFrameProps) {
  const { t, language } = useTranslation();
  const isOpen = useStore(uiStore, (state) => state.isOpen);
  const panelRef = useRef<HTMLDivElement | null>(null);
  useLeaveExportOnEscape(panelRef);
  useVisualViewportInset(panelRef, true);

  return (
    <div>
      <h1 lang={language} className="sr-only">
        {t('header.beta')}
      </h1>
      <PanelFrame
        titleId={TITLE_ID}
        active={isOpen}
        nodeRef={panelRef}
        className={`fixed ${VIEWPORT_FIT}`}
        notices={notices}
      >
        {children}
      </PanelFrame>
    </div>
  );
}
