import { test, expect, openPlanner } from './support/fixtures';
import { addCourse, block, syntheticSearch } from './support/synthetic';
import { readFileSync } from 'node:fs';

// The Phase 7 data management flows: the preview sharing toolbar appears only in
// preview mode, and a plan round trips through JSON export and import to a new
// unverified plan that revalidation reconciles on open. These run against the
// synthetic by subject id catalog so the section is known and stable.

test('shows the sharing toolbar only in preview mode', async ({ context }) => {
  const page = await openPlanner(context);
  await syntheticSearch(page);
  await addCourse(page, '90000001');
  await expect(page.locator(block('900001'))).toBeVisible();

  // Edit mode carries no sharing controls.
  await expect(page.getByRole('button', { name: 'ดาวน์โหลด PNG' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'คัดลอกข้อความ' })).toHaveCount(
    0,
  );

  // Preview mode reveals the display options and the sharing actions.
  await page.getByRole('button', { name: 'ส่งออก', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'ตัวเลือกการแสดงผล' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'ดาวน์โหลด PNG' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'คัดลอกข้อความ' })).toBeVisible();

  // Returning to edit removes them from the DOM again.
  await page.getByRole('button', { name: 'กลับไปแก้ไข' }).click();
  await expect(page.getByRole('button', { name: 'ดาวน์โหลด PNG' })).toHaveCount(
    0,
  );
});

// The copy writes the clipboard within the press with the capture still pending, the form
// Safari and Firefox need to keep the press; this proves Chromium takes it too and that a
// real PNG lands on the clipboard once the capture finishes. Chromium accepts a late write
// once the permission is granted, so this cannot tell the order apart; the toolbar unit
// test that the write runs before the press returns is what guards it.
test('copies the poster image to the clipboard', async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await openPlanner(context);
  await syntheticSearch(page);
  await addCourse(page, '90000001');
  await expect(page.locator(block('900001'))).toBeVisible();

  await page.getByRole('button', { name: 'ส่งออก', exact: true }).click();
  await page.getByRole('button', { name: 'คัดลอกรูปภาพ', exact: true }).click();
  await expect(page.getByText('คัดลอกรูปภาพแล้ว')).toBeVisible({
    timeout: 15_000,
  });

  const image = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const item = items.find((entry) => entry.types.includes('image/png'));
    if (item === undefined) return null;
    const blob = await item.getType('image/png');
    const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
    return { size: blob.size, head: Array.from(head) };
  });
  expect(image).not.toBeNull();
  expect(image?.size).toBeGreaterThan(0);
  // The PNG signature, so the clipboard holds an image rather than an empty item.
  expect(image?.head).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
});

test('round trips a plan through JSON export and import', async ({
  context,
  mock,
}) => {
  const page = await openPlanner(context);
  await syntheticSearch(page);
  await addCourse(page, '90000001');
  await expect(page.locator(block('900001'))).toBeVisible();

  // Wait for the automatic check on the new plan so the export is a verified plan.
  await expect(page.getByText(/ตรวจสอบแล้ว/)).toBeVisible({ timeout: 15_000 });

  // Export the plan through the plan menu and read the downloaded JSON.
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'เลือกตาราง' }).click();
  await page.getByRole('button', { name: 'ส่งออก JSON' }).click();
  const download = await downloadPromise;
  const path = await download.path();
  const exported = readFileSync(path, 'utf8');

  // Import the file: the new plan lands unverified and active, so revalidation
  // runs on open and its section renders on the grid from the imported snapshot.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'plan.json',
    mimeType: 'application/json',
    buffer: Buffer.from(exported),
  });
  await expect(page.locator(block('900001'))).toBeVisible();
  // The check settles into the verification status at the end of the stats bar.
  const stats = page.getByRole('group', { name: 'สรุปตาราง', exact: true });
  await expect(stats.getByText(/ตรวจสอบแล้ว/)).toBeVisible({ timeout: 15_000 });

  // Serve the moved variant and check again from the stats bar, which bypasses the cache:
  // the imported entries reconcile against fresh data, report one change, and the
  // block carries the warn badge. The check found a change, so the updates dialog
  // opens directly over the plan.
  mock.setFreshSynthetic(true);
  await stats.getByRole('button', { name: 'ตรวจสอบอีกครั้ง' }).click();
  const dialog = page.getByRole('dialog', {
    name: 'ข้อมูลในตารางมีการเปลี่ยนแปลง',
  });
  await expect(dialog.getByText('เวลาเรียนเปลี่ยน')).toBeVisible({
    timeout: 15_000,
  });
  await expect(stats.getByText(/เปลี่ยน 1/)).toBeVisible();
  await expect(
    page.locator(`${block('900001')}[data-verify="warn"]`),
  ).toBeVisible();
  // Review later keeps the review open, so the badge stays, and Escape is the same as
  // review later. The dialog must close before the plan menu can take a click.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(
    page.locator(`${block('900001')}[data-verify="warn"]`),
  ).toBeVisible();
  // Import never overwrites: the name collided with the original, so the imported
  // plan carries the de-collision suffix, which means the original still exists. The
  // per-row action buttons repeat the name, so target the first match, the select row.
  await page.getByRole('button', { name: 'เลือกตาราง' }).click();
  await expect(
    page.getByRole('button', { name: /\(2\)$/ }).first(),
  ).toBeVisible();
});
