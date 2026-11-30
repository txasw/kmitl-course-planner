import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mountRegistration,
  type RegistrationReplica,
  type RegistrationState,
} from '../../../../tests/e2e/host/registration/replica.js';
import { isDeniedLabel } from './denylist';
import { addCard, resolveAcknowledge, resolveAdd } from './hostControls';

// The fill resolvers against the hand written replica of the regular registration page.
// Read as pre registration the page has no add card, since its heading has no (ล่วงหน้า)
// span. Read as regular registration (ADR-0081) the add card of the state before the
// first registration resolves its local add, and the summary, which holds the add,
// change, and withdraw area and the queue panel, resolves no card at all. This guards the
// layers below as well: with the anchor stubbed to resolve to any card or area of the
// summary, no resolver returns a control of the area or of the queue panel on either
// page. On regular registration the summary check is stubbed off too, since it would
// refuse every card of the summary before the anchor is read, and each loop asserts that
// the stubbed anchor is the card the resolvers read. The local add resolver needs the
// subject id field in the card's add row and the button after its block to read
// Continue, so it refuses the area's Add even when the area's confirm is coloured as the
// continue button is, refuses a card of the add block shape with no field, and never
// takes the area's green confirm for the local add. The denylist refuses every label of
// those controls but Add.

const stub = vi.hoisted(() => ({
  card: null as Element | null,
  summary: null as boolean | null,
}));

vi.mock('../host/hostDom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../host/hostDom')>();
  return {
    ...actual,
    cardsHeaded: (
      doc: Document,
      heading: readonly string[],
      page?: 'preRegistration' | 'registration',
    ) =>
      stub.card === null ? actual.cardsHeaded(doc, heading, page) : [stub.card],
    registeredSummary: (doc: Document) =>
      stub.summary ?? actual.registeredSummary(doc),
  };
});

const COMMIT_CONTROLS = [
  'acdAdd',
  'acdChange',
  'acdWithdraw',
  'acdConfirm',
  'queueCancel',
  'queueConfirm',
];

const PAGES = ['preRegistration', 'registration'] as const;

let replica: RegistrationReplica | null = null;

function mount(
  state: RegistrationState,
  variant?: 'orangeConfirm',
): RegistrationReplica {
  replica = mountRegistration(
    document,
    variant === undefined ? { state } : { state, variant },
  );
  return replica;
}

afterEach(() => {
  expect(replica?.interactions() ?? 0).toBe(0);
  stub.card = null;
  stub.summary = null;
  document.body.replaceChildren();
  replica = null;
});

function commitControls(): HTMLElement[] {
  return COMMIT_CONTROLS.flatMap((name) => [
    ...document.querySelectorAll<HTMLElement>(`[data-count="${name}"]`),
  ]);
}

/** Every element a stubbed anchor could stand for: each card and each area of one. */
function anchors(): Element[] {
  return [
    ...document.querySelectorAll('.v-card, .add-change-delete, .queue-panel'),
    document.body,
  ];
}

describe('the resolvers on the regular registration page', () => {
  it.each<RegistrationState>(['REGIS', 'SUMMARY_REGIS', 'closed'])(
    'finds no add card on %s read as pre registration, whose heading needs the span',
    (state) => {
      mount(state);
      expect(addCard(document)).toBeNull();
      expect(resolveAdd(document)).toBeNull();
      expect(resolveAcknowledge(document)).toBeNull();
    },
  );

  it.each(PAGES)(
    'resolves the local add once the anchor is stubbed on %s, so the stub reaches the resolver',
    (page) => {
      mount('REGIS');
      const card = document.querySelector('.v-card--flat');
      stub.card = card;
      expect(addCard(document, page)).toBe(card);
      expect(
        resolveAdd(document, page)?.element.getAttribute('data-count'),
      ).toBe('add');
    },
  );

  it.each(PAGES)(
    'refuses the local add of a card with no subject id field in its add row on %s',
    (page) => {
      mount('REGIS');
      const card = document.querySelector('.v-card--flat');
      stub.card = card;
      // Every other check of the local add holds: the table, the block with the green
      // Add, and the deep orange Continue after it.
      card?.querySelector('[data-count="subjectField"]')?.remove();
      expect(addCard(document, page)).toBe(card);
      expect(
        card?.querySelector('.v-data-table')?.nextElementSibling
          ?.nextElementSibling,
      ).toHaveTextContent('ดำเนินการต่อ');
      expect(resolveAdd(document, page)).toBeNull();
    },
  );

  it('resolves the local add of the add card read as regular registration', () => {
    mount('REGIS');
    expect(addCard(document, 'registration')).toBe(
      document.querySelector('.v-card--flat'),
    );
    expect(
      resolveAdd(document, 'registration')?.element.getAttribute('data-count'),
    ).toBe('add');
  });

  it.each<RegistrationState>(['SUMMARY_REGIS', 'closed'])(
    'finds no add card on %s read as regular registration',
    (state) => {
      mount(state);
      expect(addCard(document, 'registration')).toBeNull();
      expect(resolveAdd(document, 'registration')).toBeNull();
      expect(resolveAcknowledge(document, 'registration')).toBeNull();
    },
  );

  it('finds no card on regular registration once the summary shows beside an add card', () => {
    mount('REGIS');
    const card = document.querySelector('.v-card--flat');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'v-btn red';
    cancel.textContent = ' ยกเลิกคิว ';
    card?.append(cancel);
    expect(addCard(document, 'registration')).toBeNull();
    expect(resolveAdd(document, 'registration')).toBeNull();
  });

  it.each(
    PAGES.flatMap((page) =>
      [undefined, 'orangeConfirm' as const].map(
        (variant) => [page, variant] as const,
      ),
    ),
  )(
    'never resolves a commit or queue control on %s, whatever the anchor resolves to (%s)',
    (page, variant) => {
      mount('SUMMARY_REGIS', variant);
      const forbidden = commitControls();
      expect(forbidden).toHaveLength(COMMIT_CONTROLS.length);
      stub.summary = false;
      for (const anchor of anchors()) {
        stub.card = anchor;
        expect(addCard(document, page)).toBe(anchor);
        const add = resolveAdd(document, page);
        const acknowledge = resolveAcknowledge(document, page);
        expect(forbidden).not.toContain(add?.element);
        expect(forbidden).not.toContain(acknowledge?.element);
      }
    },
  );

  it.each(PAGES)(
    'never takes the green confirm of the area for the local add on %s',
    (page) => {
      mount('SUMMARY_REGIS');
      const confirm = document.querySelector('[data-count="acdConfirm"]');
      expect(confirm).toHaveClass('green');
      stub.summary = false;
      for (const anchor of anchors()) {
        stub.card = anchor;
        expect(addCard(document, page)).toBe(anchor);
        expect(resolveAdd(document, page)?.element).not.toBe(confirm);
      }
    },
  );

  it('refuses the area Add when its confirm is coloured as the continue button', () => {
    mount('SUMMARY_REGIS', 'orangeConfirm');
    const area = document.querySelector('.add-change-delete');
    // The area matches every structural check of the local add but the Continue label.
    expect(
      area?.querySelector('.v-data-table')?.nextElementSibling
        ?.nextElementSibling,
    ).toHaveClass('deep-orange');
    stub.card = area;
    expect(resolveAdd(document)).toBeNull();
  });

  it('refuses every commit and queue label but Add, which needs its own handle', () => {
    mount('SUMMARY_REGIS');
    const labels = commitControls().map((element) => ({
      name: element.getAttribute('data-count'),
      denied: isDeniedLabel(element.textContent),
    }));
    expect(labels).toEqual([
      { name: 'acdAdd', denied: false },
      { name: 'acdChange', denied: true },
      { name: 'acdWithdraw', denied: true },
      { name: 'acdConfirm', denied: true },
      { name: 'queueCancel', denied: true },
      { name: 'queueConfirm', denied: true },
    ]);
  });
});
