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

const BODY = 'มี KCP รุ่นใหม่กว่าเปิดอยู่ในแท็บอื่น โหลดหน้านี้ใหม่เพื่อแก้ไขต่อ';

afterEach(() => {
  cleanup();
  act(() => {
    uiStore.getState().setLanguage('th');
  });
});

describe('StaleTabNotice', () => {
  it('says why with one reload action and no close, as no live region', () => {
    render(<StaleTabNotice onReload={vi.fn()} />);
    expect(screen.getByText(BODY)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: 'โหลดหน้าใหม่' }),
    ).toHaveAccessibleDescription(BODY);
  });

  it('reloads the page from its button', () => {
    const onReload = vi.fn();
    render(<StaleTabNotice onReload={onReload} />);
    fireEvent.click(screen.getByRole('button', { name: 'โหลดหน้าใหม่' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('reads in English', () => {
    act(() => {
      uiStore.getState().setLanguage('en');
    });
    render(<StaleTabNotice onReload={vi.fn()} />);
    expect(
      screen.getByText(
        'A newer version of KCP is open in another tab. Reload this page to keep editing.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reload page' }),
    ).toBeInTheDocument();
  });
});
