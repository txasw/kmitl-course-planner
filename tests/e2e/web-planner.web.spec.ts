import type { Page } from '@playwright/test';
import { test, expect, openApp } from './support/webFixtures';
import {
  editSearch,
  expandCourse,
  pickOption,
  submitSearch,
} from './support/fixtures';
import { addCourse, block, syntheticSearch } from './support/synthetic';

// The planner on the web app (ADR-0080): the three search tabs, placement with its block
// and alternatives, several plans kept in IndexedDB across a reload, revalidation, and a
// busy proxy answer, every request going to the same origin proxy paths.

const GRID_NAME = 'ตารางเรียนรายสัปดาห์';
const TEACH_TABLE = '/api/teach-table?';

function teachTableCalls(calls: readonly string[]): string[] {
  return calls.filter((call) => call.startsWith(TEACH_TABLE));
}

/** The query of a proxy teach table call, in the order the client sent it. */
function queryOf(call: string): URLSearchParams {
  return new URLSearchParams(call.slice(TEACH_TABLE.length));
}

async function centerOf(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  if (box === null) throw new Error(`${selector} has no box`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Wait out a few frames and the task after them, where React runs its passive effects. */
async function settleFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let left = 3;
        const next = () => {
          left -= 1;
          if (left === 0) {
            setTimeout(resolve, 0);
          } else {
            requestAnimationFrame(next);
          }
        };
        requestAnimationFrame(next);
      }),
  );
}

test('searches each tab through the proxy with the query sorted', async ({
  page,
  api,
}) => {
  await openApp(page);
  await pickOption(page, 'คณะ', '01');
  await pickOption(page, 'ภาควิชา', '08');
  await pickOption(page, 'หลักสูตร', 'ทุกหลักสูตร');
  await submitSearch(page);
  await expect(page.getByText('01006001').first()).toBeVisible({
    timeout: 15_000,
  });

  await editSearch(page);
  await page.getByRole('tab', { name: 'รหัสวิชา', exact: true }).click();
  await page.getByRole('textbox', { name: 'รหัสวิชา' }).fill('90592033');
  await submitSearch(page);
  await expect(page.getByText('90592033').first()).toBeVisible({
    timeout: 15_000,
  });

  await editSearch(page);
  await page.getByRole('tab', { name: 'หมวดวิชา', exact: true }).click();
  await pickOption(page, 'คณะ', '01');
  await pickOption(page, 'หมวดวิชา', '90592xxx');
  await submitSearch(page);
  await expect(page.getByText('90592008').first()).toBeVisible({
    timeout: 15_000,
  });

  const searches = teachTableCalls(api.calls());
  expect(searches.map((call) => queryOf(call).get('mode'))).toEqual([
    'by_class',
    'by_subject_id',
    'by_subject_owner_id',
  ]);
  for (const call of searches) {
    const keys = [...queryOf(call).keys()];
    expect(keys).toEqual([...keys].sort());
    expect(call).not.toContain('function=');
  }
  // The form loaded every reference list it shows through its own proxy path.
  for (const path of [
    '/api/ref/current-term',
    '/api/ref/faculty',
    '/api/ref/department',
    '/api/ref/curriculum',
    '/api/ref/subject-owner',
  ]) {
    expect(api.calls()).toContain(path);
  }
});

test('blocks an exam clash on drop and adds the offered alternative', async ({
  page,
}) => {
  await openApp(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('tab', { name: 'รหัสวิชา', exact: true }).click();
  await page.getByRole('textbox', { name: 'รหัสวิชา' }).fill('90000010');
  await submitSearch(page);
  await expect(page.getByText('90000011').first()).toBeVisible({
    timeout: 15_000,
  });
  await addCourse(page, '90000010');
  await expect(page.locator(block('910001'))).toBeVisible();

  // Section 901 of B meets on another day but its midterm overlaps A's, so its drag is
  // blocked from the start and the drop on open grid commits nothing.
  await expandCourse(page, '90000011');
  const source = `article:has-text("90000011") [data-drag-surface="section"]`;
  const from = await centerOf(page, source);
  const grid = await page.getByRole('group', { name: GRID_NAME }).boundingBox();
  if (grid === null) throw new Error('the grid has no box');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 24, from.y + 12, { steps: 6 });
  await expect(page.locator('[data-ghost="blocked"]').first()).toBeVisible();
  const to = { x: grid.x + grid.width * 0.8, y: grid.y + grid.height * 0.8 };
  await page.mouse.move(to.x, to.y, { steps: 15 });
  // WebKit renders the last moves a frame or two late, and a release before then drops
  // where the card last was, so the release waits until the card is over the grid's right
  // half, where the pointer is.
  await expect
    .poll(async () => {
      const card = await page.locator('[data-drag-card]').boundingBox();
      return card !== null && card.x > grid.x + grid.width / 2;
    })
    .toBe(true);
  // The card follows the move at once, but dnd-kit records the grid as the drop target
  // only in an effect and a render after it, and a blocked drag draws no over state to
  // wait on. One more move inside the grid and a few frames let both land before the
  // release.
  await page.mouse.move(to.x - 4, to.y - 4, { steps: 2 });
  await settleFrames(page);
  await page.mouse.up();
  await expect(page.locator('[data-ghost]')).toHaveCount(0);
  await expect(page.locator(block('910002'))).toHaveCount(0);

  // The feedback strip offers the clean section, which adds through the same rules.
  const alternative = page.getByRole('button', {
    name: 'กลุ่มเรียน 902',
    exact: true,
  });
  await expect(alternative).toBeVisible();
  await alternative.click();
  await expect(page.locator(block('910003'))).toBeVisible();
  await expect(page.locator(block('910002'))).toHaveCount(0);
});

test('keeps several plans in the browser across a reload', async ({ page }) => {
  await openApp(page);
  await syntheticSearch(page);
  await addCourse(page, '90000001');
  await expect(page.locator(block('900001'))).toBeVisible();

  const switcher = page.getByRole('button', { name: /เลือกตาราง$/ });
  await switcher.click();
  await page.getByRole('button', { name: 'สร้างตาราง' }).click();
  await page.getByRole('textbox', { name: 'ชื่อตาราง' }).fill('ตารางสำรอง');
  await page.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(page.locator(block('900001'))).toHaveCount(0);
  await addCourse(page, '90000003');
  await expect(page.locator(block('900003'))).toBeVisible();

  // Autosave waits 300 ms, and a reload drops what has not reached IndexedDB.
  await page.waitForTimeout(500);
  await page.reload();
  // The panel opens on the plan that was active, the new one.
  await expect(page.locator(block('900003'))).toBeVisible();
  await expect(page.locator(block('900001'))).toHaveCount(0);

  await switcher.click();
  await page
    .getByRole('button', { name: /^ตาราง \d\/\d{4}$/ })
    .first()
    .click();
  await expect(page.locator(block('900001'))).toBeVisible();
  await expect(page.locator(block('900003'))).toHaveCount(0);
});

test('revalidates a plan through the teach table proxy path', async ({
  page,
  api,
}) => {
  await openApp(page);
  await syntheticSearch(page);
  await addCourse(page, '90000001');
  const stats = page.getByRole('group', { name: 'สรุปตาราง', exact: true });
  await expect(stats.getByText(/ตรวจสอบแล้ว/)).toBeVisible({ timeout: 15_000 });

  const before = teachTableCalls(api.calls()).length;
  api.setFresh(true);
  await stats.getByRole('button', { name: 'ตรวจสอบอีกครั้ง' }).click();
  const dialog = page.getByRole('dialog', {
    name: 'ข้อมูลในตารางมีการเปลี่ยนแปลง',
  });
  await expect(dialog.getByText('เวลาเรียนเปลี่ยน')).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.locator(`${block('900001')}[data-verify="warn"]`),
  ).toBeVisible();
  const replays = teachTableCalls(api.calls()).slice(before);
  expect(replays.length).toBeGreaterThan(0);
  for (const call of replays) {
    expect(queryOf(call).get('selected_subject_id')).toBe('90000000');
  }
});

test('shows the busy sentence after one request when the proxy is busy', async ({
  page,
  api,
}) => {
  api.answerTeachTable({
    status: 429,
    body: '{"error":"busy"}',
    headers: { 'Retry-After': '15' },
  });
  await openApp(page);
  await page.getByRole('tab', { name: 'รหัสวิชา', exact: true }).click();
  await page.getByRole('textbox', { name: 'รหัสวิชา' }).fill('90592033');
  await submitSearch(page);
  await expect(
    page.getByText('บริการข้อมูลรายวิชาไม่ว่างหรือไม่ตอบสนอง ลองอีกครั้งภายหลัง'),
  ).toBeVisible({ timeout: 15_000 });
  expect(teachTableCalls(api.calls())).toHaveLength(1);
});
