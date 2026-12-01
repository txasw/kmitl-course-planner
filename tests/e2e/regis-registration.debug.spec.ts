import type { Page } from '@playwright/test';
import { REGIS_ORIGIN } from '../../src/lib/shell/hostTab';
import { test, expect, openPlanner } from './support/fixtures';
import type { MockServer } from './support/mockServer';
import { planWithKit } from './support/regisKit';
import type { Replica } from './host/pre_registration/replica.js';
import type {
  RegistrationReplica,
  RegistrationState,
} from './host/registration/replica.js';

// KCP on the regular registration page (ADR-0081). On the build pair tested for that page,
// or on a build the host check verified for that page, it reads the page and, before the
// first registration, fills the add card on a student press as it does on pre
// registration, through the behaviour replica rendered as the regular page. On the
// registered summary of the hand written replica it adds nothing and says why. On any
// other build, one the host check verifies for pre registration alone included, it reads
// nothing and fills nothing. The one request it starts on its own is the host check's
// read of the app script, once per build, and none on the tested pair; every host
// control counts its clicks, so the specs prove nothing was pressed but what fill may
// press.

declare global {
  interface Window {
    replica: Replica;
    registrationReplica: RegistrationReplica;
  }
}

const REGISTRATION_URL = `${REGIS_ORIGIN}/replica/registration`;
const PRE_REGISTRATION_URL = `${REGIS_ORIGIN}/replica/pre_registration`;
const SUBJECTS = ['90000001', '90000003'] as const;
const UNAVAILABLE = 'ยังใช้เพิ่มให้ไม่ได้';
const REGISTERED =
  'ลงทะเบียนแล้ว KCP จึงไม่เพิ่มให้ในหน้านี้ เพราะการเพิ่มหรือเปลี่ยนวิชาที่นี่มีผลทันที ตรวจรายวิชาที่ลงทะเบียนแล้วในรายการของหน้าเว็บ';
const NOT_READ = 'KCP ไม่อ่านข้อมูลจากหน้านี้';
const STATES: readonly RegistrationState[] = [
  'REGIS',
  'SUMMARY_REGIS',
  'closed',
];

function blockedAdd(page: Page) {
  return page
    .locator('#kcp-regis-card')
    .getByRole('button', { name: 'เพิ่มให้', exact: true });
}

/**
 * Wait long enough for any check, observer reading, or request to have started, then
 * expect no request but the host check's reads of the app scripts named.
 */
async function expectNothingSent(
  page: Page,
  mock: MockServer,
  scriptReads: readonly string[] = [],
): Promise<void> {
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-fill-press]')).toHaveCount(0);
  expect(mock.scriptReads()).toEqual(scriptReads);
  expect(mock.apiCalls()).toEqual([]);
}

async function expectUntouched(page: Page): Promise<void> {
  // A press of the blocked Add for me only shows its reason; nothing reaches the page.
  await blockedAdd(page).click({ force: true });
  await page.waitForTimeout(500);
  expect(
    await page.evaluate(() => ({
      clicks: window.registrationReplica.counters.clicks,
      interactions: window.registrationReplica.interactions(),
    })),
  ).toEqual({ clicks: {}, interactions: 0 });
}

for (const state of STATES) {
  test(`reads and fills nothing on a build verified for pre registration alone in state ${state}`, async ({
    context,
    mock,
    serviceWorker,
  }) => {
    const page = await openPlanner(context);
    const { term } = await planWithKit(page, serviceWorker, SUBJECTS);
    mock.clearApiCalls();
    await page.goto(
      `${REGISTRATION_URL}?build=registrationChanged&state=${state}&term=${term.semester}/${term.year}#/registration`,
    );
    await page.waitForFunction(() => 'registrationReplica' in window);
    const card = page.locator('#kcp-regis-card');
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-observer', 'off');
    await expect(blockedAdd(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(blockedAdd(page)).toHaveAccessibleDescription(UNAVAILABLE);
    await expect(card.locator('[data-helper-plan-term]')).toContainText(
      NOT_READ,
    );
    await expectNothingSent(page, mock, ['/js/app.c0ffee03.js']);
    await expectUntouched(page);
    expect(mock.apiCalls()).toEqual([]);
  });
}

test('reads and fills nothing on a build whose app script has no parts', async ({
  context,
  mock,
  serviceWorker,
}) => {
  const page = await openPlanner(context);
  const { term } = await planWithKit(page, serviceWorker, SUBJECTS);
  mock.clearApiCalls();
  await page.goto(
    `${REGISTRATION_URL}?build=untested&state=REGIS&term=${term.semester}/${term.year}#/registration`,
  );
  await page.waitForFunction(() => 'registrationReplica' in window);
  const card = page.locator('#kcp-regis-card');
  await expect(card).toHaveAttribute('data-observer', 'off');
  await expect(blockedAdd(page)).toHaveAccessibleDescription(UNAVAILABLE);
  await expectNothingSent(page, mock, ['/js/app.00000000.js']);
  await expectUntouched(page);
});

test('adds nothing on the registered summary of the tested build and says why', async ({
  context,
  mock,
  serviceWorker,
}) => {
  const page = await openPlanner(context);
  const { term } = await planWithKit(page, serviceWorker, SUBJECTS);
  mock.clearApiCalls();
  await page.goto(
    `${REGISTRATION_URL}?build=regular&state=SUMMARY_REGIS&term=${term.semester}/${term.year}#/registration`,
  );
  await page.waitForFunction(() => 'registrationReplica' in window);
  const card = page.locator('#kcp-regis-card');
  await expect(card).toBeVisible();
  await expect(blockedAdd(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(blockedAdd(page)).toHaveAccessibleDescription(REGISTERED);
  await expect(card).toHaveAttribute('data-observer', 'waiting');
  await expectNothingSent(page, mock);
  await expectUntouched(page);
});

test('fills the add card of the tested build on a press and touches nothing else', async ({
  context,
  mock,
  serviceWorker,
}) => {
  const page = await openPlanner(context);
  const [subject] = SUBJECTS;
  const { term, sections } = await planWithKit(page, serviceWorker, [subject]);
  const section = sections[subject] ?? '';
  mock.clearApiCalls();
  await page.goto(
    `${PRE_REGISTRATION_URL}?build=regular&page=registration&term=${term.semester}/${term.year}#/registration`,
  );
  await page.waitForFunction(() => 'replica' in window);
  await page.evaluate(
    ({ id, code }) => {
      window.replica.configure({
        xhr: true,
        catalog: { [id]: { sections: [{ section: code, kind: 'ท' }] } },
      });
    },
    { id: subject, code: section },
  );
  const add = page
    .getByRole('button', { name: 'เพิ่มให้', exact: true })
    .and(page.locator('[data-fill-press]'));
  await expect(add).toBeVisible();
  await page.waitForTimeout(700);
  await add.click();
  await expect(page.locator('[data-fill="done"]')).toBeVisible({
    timeout: 15_000,
  });
  expect(
    await page.evaluate(() =>
      window.replica.state.list.map((row) => `${row.subjectId} ${row.section}`),
    ),
  ).toEqual([`${subject} ${section}`]);
  expect(
    await page.evaluate(() => ({
      forbidden: window.replica.forbidden(),
      writes: window.replica.counters.writes,
      continue: window.replica.counters.clicks.continue ?? 0,
      confirm: window.replica.counters.clicks.confirm ?? 0,
    })),
  ).toEqual({ forbidden: 0, writes: 0, continue: 0, confirm: 0 });
  expect(mock.scriptReads()).toEqual([]);
  expect(mock.apiCalls()).toEqual([]);
});

test('fills the add card of a new build whose registration parts the host check verified', async ({
  context,
  mock,
  serviceWorker,
}) => {
  const page = await openPlanner(context);
  const [subject] = SUBJECTS;
  const { term, sections } = await planWithKit(page, serviceWorker, [subject]);
  const section = sections[subject] ?? '';
  mock.clearApiCalls();
  await page.goto(
    `${PRE_REGISTRATION_URL}?build=verified&page=registration&term=${term.semester}/${term.year}#/registration`,
  );
  await page.waitForFunction(() => 'replica' in window);
  await page.evaluate(
    ({ id, code }) => {
      window.replica.configure({
        xhr: true,
        catalog: { [id]: { sections: [{ section: code, kind: 'ท' }] } },
      });
    },
    { id: subject, code: section },
  );
  const add = page
    .getByRole('button', { name: 'เพิ่มให้', exact: true })
    .and(page.locator('[data-fill-press]'));
  await expect(add).toBeVisible();
  await page.waitForTimeout(700);
  await add.click();
  await expect(page.locator('[data-fill="done"]')).toBeVisible({
    timeout: 15_000,
  });
  expect(
    await page.evaluate(() =>
      window.replica.state.list.map((row) => `${row.subjectId} ${row.section}`),
    ),
  ).toEqual([`${subject} ${section}`]);
  expect(
    await page.evaluate(() => ({
      forbidden: window.replica.forbidden(),
      writes: window.replica.counters.writes,
      continue: window.replica.counters.clicks.continue ?? 0,
      confirm: window.replica.counters.clicks.confirm ?? 0,
    })),
  ).toEqual({ forbidden: 0, writes: 0, continue: 0, confirm: 0 });
  expect(mock.scriptReads()).toEqual(['/js/app.c0ffee01.js']);
  expect(mock.apiCalls()).toEqual([]);
});

test('acts on nothing when the registration route shows the pre registration markup', async ({
  context,
  mock,
  serviceWorker,
}) => {
  const page = await openPlanner(context);
  await planWithKit(page, serviceWorker, SUBJECTS);
  mock.clearApiCalls();
  await page.goto(`${PRE_REGISTRATION_URL}?build=regular#/registration`);
  await page.waitForFunction(() => 'replica' in window);
  await expect(page.locator('#kcp-regis-card')).toBeVisible();
  await expectNothingSent(page, mock);
  expect(
    await page.evaluate(() => ({
      clicks: window.replica.counters.clicks,
      interactions: window.replica.interactions(),
      forbidden: window.replica.forbidden(),
      writes: window.replica.counters.writes,
      reads: window.replica.counters.reads,
    })),
  ).toEqual({ clicks: {}, interactions: 0, forbidden: 0, writes: 0, reads: 0 });
});

test('labels a section chosen on pre registration as chosen earlier on registration', async ({
  context,
  mock,
  serviceWorker,
}) => {
  const page = await openPlanner(context);
  const [, second] = SUBJECTS;
  const { term } = await planWithKit(page, serviceWorker, SUBJECTS, {
    [second]: [{ teachTableId: '900004', section: '902', day: 3 }],
  });
  mock.clearApiCalls();
  // A build verified for pre registration alone, so the observer reads pre registration
  // and leaves the pre registration markup alone on the registration route.
  await page.goto(
    `${PRE_REGISTRATION_URL}?build=registrationChanged#/pre_registration`,
  );
  await page.waitForFunction(() => 'replica' in window);
  await page.evaluate((next) => {
    window.replica.set({ term: next });
  }, term);
  const card = page.locator('#kcp-regis-card');
  const label = card.locator('[data-carried-choice]');
  const focus = async () => {
    await card
      .getByRole('list', { name: 'รายวิชา' })
      .locator(`[data-status][aria-label^="${second}"]`)
      .click();
  };

  // The student chooses another section on pre registration, where no label shows.
  await focus();
  await card.getByRole('combobox').click();
  await page.getByRole('option', { name: /902/ }).click();
  await expect(card.getByRole('combobox')).toHaveAccessibleName(/902/);
  await expect(label).toHaveCount(0);

  // On regular registration the choice carries, labelled as chosen earlier for the term.
  await page.evaluate(() => {
    window.location.hash = '#/registration';
  });
  await focus();
  await expect(card.getByRole('combobox')).toHaveAccessibleName(/902/);
  await expect(label).toHaveText('เลือกไว้ก่อนหน้าสำหรับภาคการศึกษานี้');
  await card.getByRole('combobox').click();
  await expect(
    page.getByRole('option', { name: /902/ }).locator('[data-carried-choice]'),
  ).toHaveText('เลือกไว้ก่อนหน้าสำหรับภาคการศึกษานี้');
  await page.keyboard.press('Escape');

  // Back on pre registration the label goes again.
  await page.evaluate(() => {
    window.location.hash = '#/pre_registration';
  });
  await focus();
  await expect(card.getByRole('combobox')).toHaveAccessibleName(/902/);
  await expect(label).toHaveCount(0);

  expect(
    await page.evaluate(() => ({
      interactions: window.replica.interactions(),
      forbidden: window.replica.forbidden(),
      writes: window.replica.counters.writes,
    })),
  ).toEqual({ interactions: 0, forbidden: 0, writes: 0 });
  expect(mock.apiCalls()).toEqual([]);
});
