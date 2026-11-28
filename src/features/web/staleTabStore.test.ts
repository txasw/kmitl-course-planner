import { describe, expect, it, vi } from 'vitest';
import { createStaleLatch } from './staleTabStore';

describe('createStaleLatch', () => {
  it('leaves the tab unmarked when the fence turns stale during the boot', () => {
    const markStale = vi.fn();
    const latch = createStaleLatch(markStale);
    latch.onStale();
    latch.finishBoot();
    expect(markStale).not.toHaveBeenCalled();
  });

  it('marks the tab when the fence turns stale after the boot', () => {
    const markStale = vi.fn();
    const latch = createStaleLatch(markStale);
    latch.finishBoot();
    latch.onStale();
    expect(markStale).toHaveBeenCalledTimes(1);
  });
});
