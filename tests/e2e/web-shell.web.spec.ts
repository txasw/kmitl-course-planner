import type { Page } from '@playwright/test';
import { WEB_BUILD_KEY } from '../../src/lib/storage/keys';
import { axeViolations } from './support/axe';
import { addCourse, block, syntheticSearch } from './support/synthetic';
import { HEIGHT, Sweep, WIDTHS, dictionary } from './support/textFitSweep';
import { test, expect, openApp, writeStorage } from './support/webFixtures';

// The web app's own chrome (ADR-0080): Beta wherever the extension shows its version, the
// first visit notice with and without an install target, the non affiliation line in the
// overflow menu, the notices for a browser that keeps no plans and for a stale tab, an axe
// scan, and a text fit sweep of the header and its menu in both languages.

const th = dictionary('th');
const en = dictionary('en');

function text(key: string): string {
  const value = th[key];
  if (value === undefined) throw new Error(`no Thai string for ${key}`);
  return value;
}

const DESKTOP_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';

async function openMenu(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: label, exact: true }).click();
  await expect(page.getByRole('menu')).toBeVisible();
}

test('names itself KCP Beta on both pages and shows no version', async ({
  page,
}) => {
  for (const path of ['/app/', '/app/en/'] as const) {
    await openApp(page, { path });
    await expect(page).toHaveTitle('KCP Beta');
    await expect(
      page.locator('meta[name="apple-mobile-web-app-title"]'),
    ).toHaveAttribute('content', 'KCP Beta');
  }
  await openApp(page);
  // The header pill is quiet decoration, and the hidden phrase is what a reader hears.
  await expect(
    page.getByText(text('header.betaTag'), { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(text('header.beta'), { exact: true }).first(),
  ).toBeAttached();
  // Neither the visible tag nor the phrase a reader hears names a version.
  await expect(page.getByText(/\d+\.\d+\.\d+/)).toHaveCount(0);
  await expect(
    page.getByText(text('header.version').replace('{version}', '').trim()),
  ).toHaveCount(0);

  // Below 640 px the pill gives way to the Beta line under the menu.
  await page.setViewportSize({ width: 390, height: HEIGHT });
  await openMenu(page, text('header.more'));
  await expect(
    page.getByText(text('header.betaLine'), { exact: true }),
  ).toBeVisible();
});

test('states that KCP is not affiliated with KMITL in the overflow menu', async ({
  page,
}) => {
  await openApp(page);
  await openMenu(page, text('header.more'));
  await expect(page.getByText(text('web.disclaimer'))).toBeVisible();
});

test.describe('in a browser that can install the extension', () => {
  test.use({ userAgent: DESKTOP_CHROME });

  test('the first visit notice offers the extension once', async ({ page }) => {
    await openApp(page, { notice: 'due' });
    const close = page.getByRole('button', { name: text('action.close') });
    await expect(page.getByText(text('web.disclaimer'))).toBeVisible();
    await expect(page.getByText(text('web.notice.install'))).toBeVisible();
    await expect(
      page.getByRole('link', {
        name: new RegExp(`^${text('web.menu.install')}`),
      }),
    ).toBeVisible();
    await close.click();
    await expect(page.getByText(text('web.notice.install'))).toHaveCount(0);

    // Closed once, it stays closed.
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByText(text('web.disclaimer'))).toHaveCount(0);
  });
});

test.describe('in a browser that cannot install the extension', () => {
  test.use({ userAgent: IPHONE_SAFARI });

  test('the first visit notice leaves the install line out', async ({
    page,
  }) => {
    await openApp(page, { notice: 'due' });
    await expect(page.getByText(text('web.disclaimer'))).toBeVisible();
    await expect(page.getByText(text('web.notice.storage'))).toBeVisible();
    await expect(page.getByText(text('web.notice.install'))).toHaveCount(0);
    await openMenu(page, text('header.more'));
    await expect(
      page.getByRole('menuitem', {
        name: new RegExp(`^${text('web.menu.about')}`),
      }),
    ).toBeVisible();
  });
});

test('says plans last only until reload when the browser blocks storage', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!location.pathname.startsWith('/app/')) return;
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException('site storage is blocked', 'SecurityError');
      },
    });
  });
  await openApp(page);
  await expect(page.getByText(text('web.storage.unavailable'))).toBeVisible();
});

test('asks to reload once another build has stamped the store', async ({
  page,
}) => {
  await openApp(page);
  await syntheticSearch(page);
  // Another tab running a newer build stamps the store, so the next plan save is refused.
  await writeStorage(page, { [WEB_BUILD_KEY]: { version: '99.0.0' } });
  await addCourse(page, '90000001');
  await expect(page.locator(block('900001'))).toBeVisible();
  await expect(page.getByText(text('web.staleTab.body')).first()).toBeVisible();
  await expect(
    page.getByRole('button', { name: text('web.staleTab.reload') }),
  ).toBeVisible();
});

test.describe('with the page policy set aside for axe', () => {
  // axe adds style elements of its own while it checks, which the app policy refuses as
  // inline styles. Every other spec holds the app to its policy, so this one sets the
  // policy aside to read only what axe reports.
  test.use({ bypassCSP: true });

  test('passes axe at rest, with results, and with the menu open', async ({
    page,
  }) => {
    await openApp(page);
    expect(await axeViolations(page)).toEqual([]);
    await syntheticSearch(page);
    await addCourse(page, '90000001');
    expect(await axeViolations(page)).toEqual([]);
    await openMenu(page, text('header.more'));
    expect(await axeViolations(page)).toEqual([]);
  });
});

for (const language of ['th', 'en'] as const) {
  test(`shows the header and its menu whole in ${language}`, async ({
    page,
  }) => {
    const strings = language === 'th' ? th : en;
    const sweep = new Sweep(page, language, []);
    await openApp(page, { path: language === 'th' ? '/app/' : '/app/en/' });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: HEIGHT });
      await sweep.scan('header', page.getByRole('banner'));
      await openMenu(page, strings['header.more'] ?? '');
      // The popover holds the menu and, outside its role, the Beta line and the note.
      const popover = page
        .locator('div')
        .filter({ has: page.getByRole('menu') })
        .filter({ hasText: strings['web.disclaimer'] ?? '' })
        .last();
      await sweep.scan('overflow menu', popover, { floating: true });
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    expect(sweep.findings).toEqual([]);
  });
}
