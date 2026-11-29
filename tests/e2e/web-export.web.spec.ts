import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { z } from 'zod';
import {
  EXPORT_TEMPLATES,
  templateOutputHeight,
  templateOutputWidth,
} from '../../src/lib/planner/exportTemplates';
import { test, expect, openApp } from './support/webFixtures';
import { pngSize } from './support/png';
import { dictionary } from './support/textFitSweep';
import { addCourse, block, syntheticSearch } from './support/synthetic';

// The export page of the web app under its own policy (ADR-0080): the poster captures as
// a PNG at the exact pixels of every template, which html-to-image draws through an SVG
// data URL the app policy admits, and the copy actions write the clipboard. The web
// fixtures fail each spec on any policy violation, so a capture that needs more than the
// policy allows fails here.

const th = dictionary('th');

async function openExportWithPlan(page: Page): Promise<void> {
  await openApp(page);
  // Reduced motion keeps the capture deterministic: no settle or pulse mid frame.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await syntheticSearch(page);
  await addCourse(page, '90000001');
  await addCourse(page, '90000005');
  await expect(page.locator(block('900005'))).toBeVisible();
  await page.getByRole('button', { name: 'ส่งออก', exact: true }).click();
}

async function downloadPng(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'ดาวน์โหลด PNG' }).click();
  const download = await downloadPromise;
  return readFile(await download.path());
}

test('exports every template at its exact pixels inside the app policy', async ({
  page,
}) => {
  await openExportWithPlan(page);
  for (const template of EXPORT_TEMPLATES) {
    await page
      .getByRole('radio', { name: th[template.labelKey] ?? template.slug })
      .click();
    expect(pngSize(await downloadPng(page)), template.slug).toEqual({
      width: templateOutputWidth(template),
      height: templateOutputHeight(template),
    });
  }
});

test('copies the plan as text', async ({ page, browserName }) => {
  // WebKit grants no clipboard read to a test, so there it checks the outcome the page
  // states.
  const readable = browserName === 'chromium';
  if (readable) {
    await page
      .context()
      .grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  await openExportWithPlan(page);
  await page.getByRole('button', { name: 'คัดลอกข้อความ' }).click();
  await expect(page.getByText(th['preview.textCopied'] ?? '')).toBeVisible();
  if (readable) {
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain('09:00-11:00 วิชาเอ (901)');
    expect(text).toContain('13:00-15:00 วิชาอี (901)');
  }
});

// The image write stays pending in the WebKit build Playwright runs, which never settles a
// promise valued clipboard item, so the real clipboard is read in Chromium, and the WebKit
// case below checks what the app hands the clipboard instead.
test('copies the poster image', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the test WebKit never settles it');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openExportWithPlan(page);
  await page.getByRole('button', { name: 'คัดลอกรูปภาพ', exact: true }).click();
  await expect(page.getByText(th['preview.imageCopied'] ?? '')).toBeVisible({
    timeout: 15_000,
  });
  const head = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const item = items.find((entry) => entry.types.includes('image/png'));
    if (item === undefined) return null;
    const blob = await item.getType('image/png');
    return Array.from(new Uint8Array(await blob.slice(0, 8).arrayBuffer()));
  });
  // The PNG signature, so the clipboard holds an image rather than an empty item.
  expect(head).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
});

const recordedWrites = z.array(
  z.object({
    /** Whether the write began within the dispatch of the press that asked for it. */
    inPress: z.boolean(),
    /** The first bytes of the image the clipboard item resolved to, or null. */
    head: z.array(z.number()).nullable(),
  }),
);

// WebKit takes an image only from a write that begins inside the press (ADR-0080). The
// clipboard write is replaced with one that records whether it began while the press was
// still being dispatched, before any capture work could finish, and resolves the pending
// item, so the page reports a copy. Whether Safari then keeps the image is checked by hand
// on an iPhone and in Safari.
test('writes the poster image inside the press in WebKit', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'webkit', 'Chromium reads the real clipboard');
  await page.addInitScript(() => {
    const writes: unknown[] = [];
    Reflect.set(window, 'kcpClipboardWrites', writes);
    // Set as a press starts and cleared by the first task after its dispatch.
    let pressing = false;
    window.addEventListener(
      'click',
      () => {
        pressing = true;
        setTimeout(() => {
          pressing = false;
        }, 0);
      },
      true,
    );
    Object.defineProperty(navigator.clipboard, 'write', {
      value: async (items: ClipboardItem[]) => {
        const record: { inPress: boolean; head: number[] | null } = {
          inPress: pressing,
          head: null,
        };
        writes.push(record);
        const item = items.find((entry) => entry.types.includes('image/png'));
        if (item !== undefined) {
          const blob = await item.getType('image/png');
          record.head = Array.from(
            new Uint8Array(await blob.slice(0, 8).arrayBuffer()),
          );
        }
      },
    });
  });
  await openExportWithPlan(page);
  await page.getByRole('button', { name: 'คัดลอกรูปภาพ', exact: true }).click();
  await expect(page.getByText(th['preview.imageCopied'] ?? '')).toBeVisible({
    timeout: 15_000,
  });
  const writes = recordedWrites.parse(
    await page.evaluate((): unknown =>
      Reflect.get(window, 'kcpClipboardWrites'),
    ),
  );
  expect(writes).toEqual([
    { inPress: true, head: [137, 80, 78, 71, 13, 10, 26, 10] },
  ]);
});
