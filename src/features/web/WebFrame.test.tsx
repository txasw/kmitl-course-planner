import { afterEach, describe, expect, it } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  DEFAULT_SHELL_CHROME,
  ShellChromeContext,
} from '@/features/shell/ShellChromeContext';
import { uiStore } from '@/features/shell/uiStore';
import { OVERLAY_HISTORY_MARKER } from '@/features/shell/useBackToClose';
import { SearchDepsProvider } from '@/features/search/SearchDepsContext';
import { fakeSearchDeps } from '../../../tests/support/searchDeps';
import { WebFrame } from './WebFrame';

// The chrome the web root gives the panel, as far as the frame reads it: no close.
const CHROME = { ...DEFAULT_SHELL_CHROME, onClose: null };

const deps = fakeSearchDeps();

function wrapper({ children }: { children: ReactNode }) {
  return (
    <ShellChromeContext.Provider value={CHROME}>
      <SearchDepsProvider value={deps}>{children}</SearchDepsProvider>
    </ShellChromeContext.Provider>
  );
}

function holdsPanelEntry(): boolean {
  const state: unknown = window.history.state;
  return (
    typeof state === 'object' &&
    state !== null &&
    OVERLAY_HISTORY_MARKER in state
  );
}

function nextPopState(): Promise<void> {
  return new Promise((resolve) => {
    window.addEventListener(
      'popstate',
      () => {
        resolve();
      },
      { once: true },
    );
  });
}

function renderOpen(): void {
  act(() => {
    uiStore.getState().open();
  });
  render(<WebFrame />, { wrapper });
}

function openExportPage(): HTMLElement {
  fireEvent.click(screen.getByRole('button', { name: 'ส่งออก' }));
  return screen.getByRole('button', { name: 'กลับไปแก้ไข' });
}

afterEach(async () => {
  // Leave the export page while mounted, so its history entry unwinds before unmount.
  act(() => {
    uiStore.getState().setViewMode('edit');
  });
  cleanup();
  act(() => {
    uiStore.getState().close();
  });
  while (holdsPanelEntry()) await nextPopState();
});

describe('WebFrame', () => {
  it('renders the panel as the page, under one hidden page heading', () => {
    renderOpen();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('KCP บนเว็บ รุ่น Beta');
    expect(heading).toHaveClass('sr-only');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(
      screen.queryByRole('button', { name: 'ปิด' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the panel open on Escape while editing', () => {
    renderOpen();
    fireEvent.keyDown(screen.getByRole('main'), { key: 'Escape' });
    expect(uiStore.getState().isOpen).toBe(true);
    expect(uiStore.getState().viewMode).toBe('edit');
  });

  it('leaves the export page on Escape', () => {
    renderOpen();
    const back = openExportPage();
    fireEvent.keyDown(back, { key: 'Escape' });
    expect(uiStore.getState().viewMode).toBe('edit');
    expect(uiStore.getState().isOpen).toBe(true);
  });

  it('leaves an Escape an inner surface claimed to that surface', () => {
    renderOpen();
    const back = openExportPage();
    back.addEventListener('keydown', (event) => {
      event.preventDefault();
    });
    fireEvent.keyDown(back, { key: 'Escape' });
    expect(uiStore.getState().viewMode).toBe('preview');
  });

  it('leaves the Escape that ends a composition to the editor', () => {
    renderOpen();
    const back = openExportPage();
    fireEvent.keyDown(back, { key: 'Escape', isComposing: true });
    expect(uiStore.getState().viewMode).toBe('preview');
  });
});
