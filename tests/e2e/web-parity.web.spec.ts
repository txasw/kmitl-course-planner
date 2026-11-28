import type { Page } from '@playwright/test';
import { expandCourse, launchExtension, openPlanner } from './support/fixtures';
import { startMockServer } from './support/mockServer';
import { settleOnboarding } from './support/onboarding';
import { syntheticSearch } from './support/synthetic';
import { test, expect, openApp } from './support/webFixtures';

// The web app and the extension draw from one base sheet, but a browser ignores @property
// rules inside a shadow tree, so the web page links the sheet in its head as well to
// register them (ADR-0080). A missing registration shows as a Tailwind shadow or translate
// that resolves to nothing, so this compares a keyboard focused tab's ring, the grab card's
// shadow, and where the grab card rides under the pointer, in the web app and in the debug
// extension build at the same size. It needs Chromium, which alone loads the extension.

const VIEWPORT = { width: 1440, height: 900 };
const GRID_NAME = 'ตารางเรียนรายสัปดาห์';

interface Drawn {
  focusRing: string;
  cardShadow: string;
  cardOffset: { x: number; y: number };
}

async function measure(page: Page): Promise<Drawn> {
  await page.emulateMedia({ reducedMotion: 'reduce' });

  // A key press first puts the page in keyboard mode, so the focused tab shows its ring.
  const tab = page.getByRole('tab', { name: 'รหัสวิชา', exact: true });
  await page.keyboard.press('Shift');
  await tab.focus();
  const focusRing = await tab.evaluate((node) =>
    node.matches(':focus-visible') ? getComputedStyle(node).boxShadow : 'none',
  );

  await syntheticSearch(page);
  await expandCourse(page, '90000003');
  const source = await page
    .locator('article:has-text("90000003") [data-drag-surface="section"]')
    .first()
    .boundingBox();
  const grid = await page.getByRole('group', { name: GRID_NAME }).boundingBox();
  if (source === null || grid === null) throw new Error('nothing to drag');
  const from = {
    x: source.x + source.width / 2,
    y: source.y + source.height / 2,
  };
  const to = { x: grid.x + grid.width / 2, y: grid.y + grid.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 15 });
  const card = page.locator('[data-drag-card]');
  await expect
    .poll(async () => {
      const box = await card.boundingBox();
      return box !== null && Math.abs(box.y - to.y) < 40;
    })
    .toBe(true);
  const box = await card.boundingBox();
  const cardShadow = await card.evaluate(
    (node) => getComputedStyle(node).boxShadow,
  );
  await page.keyboard.press('Escape');
  await page.mouse.up();
  return {
    focusRing,
    cardShadow,
    cardOffset: { x: (box?.x ?? 0) - to.x, y: (box?.y ?? 0) - to.y },
  };
}

test('draws the focus ring, the grab card, and its place as the extension does', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'only Chromium loads the extension');
  await page.setViewportSize(VIEWPORT);
  await openApp(page);
  const web = await measure(page);
  expect(web.focusRing).not.toBe('none');
  expect(web.cardShadow).not.toBe('none');

  const mock = await startMockServer();
  const context = await launchExtension('.output/chrome-mv3-debug', mock, {
    viewport: VIEWPORT,
  });
  try {
    await settleOnboarding(context);
    const extension = await measure(await openPlanner(context));
    expect(web).toEqual(extension);
  } finally {
    await context.close();
    await mock.close();
  }
});
