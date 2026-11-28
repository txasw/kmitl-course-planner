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

const BODY =
  'KCP เวอร์ชันอื่นเปิดตารางของคุณในเบราว์เซอร์นี้แล้ว หน้านี้จึงบันทึกต่อไม่ได้ โหลดหน้านี้ใหม่เพื่อแก้ไขต่อ';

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
        'Another version of KCP has opened your plans in this browser, so this page can no longer save them. Reload this page to keep editing.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reload page' }),
    ).toBeInTheDocument();
  });
});
