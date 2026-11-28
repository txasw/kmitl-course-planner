import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { uiStore } from '@/features/shell/uiStore';
import { StaleTabNotice } from './StaleTabNotice';
import { staleTabStore } from './staleTabStore';

afterEach(() => {
  cleanup();
  act(() => {
    staleTabStore.setState({ stale: false });
    uiStore.getState().setLanguage('th');
  });
});

describe('StaleTabNotice', () => {
  it('shows nothing while the tab is current', () => {
    const { container } = render(<StaleTabNotice onReload={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('alerts once the fence finds a newer build, with a reload and no close', () => {
    render(<StaleTabNotice onReload={vi.fn()} />);
    act(() => {
      staleTabStore.getState().markStale();
    });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'มี KCP รุ่นใหม่กว่าเปิดอยู่ในแท็บอื่น โหลดหน้านี้ใหม่เพื่อแก้ไขต่อ',
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: 'โหลดหน้าใหม่' }),
    ).toHaveAccessibleDescription(
      'มี KCP รุ่นใหม่กว่าเปิดอยู่ในแท็บอื่น โหลดหน้านี้ใหม่เพื่อแก้ไขต่อ',
    );
  });

  it('reloads the page from its button', () => {
    const onReload = vi.fn();
    act(() => {
      staleTabStore.getState().markStale();
    });
    render(<StaleTabNotice onReload={onReload} />);
    fireEvent.click(screen.getByRole('button', { name: 'โหลดหน้าใหม่' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('reads in English', () => {
    act(() => {
      staleTabStore.getState().markStale();
      uiStore.getState().setLanguage('en');
    });
    render(<StaleTabNotice onReload={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'A newer version of KCP is open in another tab. Reload this page to keep editing.',
    );
    expect(
      screen.getByRole('button', { name: 'Reload page' }),
    ).toBeInTheDocument();
  });
});
