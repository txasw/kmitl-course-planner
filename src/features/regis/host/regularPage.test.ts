import { afterEach, describe, expect, it } from 'vitest';
import {
  mountReplica,
  type Replica,
  type ReplicaPatch,
} from '../../../../tests/e2e/host/pre_registration/replica.js';
import { cardsHeaded, readHostPage, registeredSummary } from './hostDom';
import { HOST_LABELS } from '@/lib/regis/hostContract';

// The reader on the regular registration page of app.007fff85 (ADR-0081), against the
// replica rendered as that page. Before the first registration its add card reads as the
// pre registration card does, found by a heading with no (ล่วงหน้า) span. Once the student
// has registered, anything of the summary reads as the summary alone, with the term. Each
// page's markup read as the other page is a drift or absent, never a card. Every reading
// leaves the page as it was and touches nothing.

const PLANNED = new Set(['01476107', '01476106']);
const TERM = { semester: '2', year: '2569' } as const;

let replica: Replica | null = null;

function mount(
  patch: ReplicaPatch = {},
  page: 'registration' | 'preRegistration' = 'registration',
): Replica {
  replica = mountReplica(
    document,
    { term: TERM, ...patch },
    { route: 'a1e43722', poll: 0, page },
  );
  return replica;
}

afterEach(() => {
  expect(replica?.interactions() ?? 0).toBe(0);
  replica?.destroy();
  document.body.replaceChildren();
  replica = null;
});

function read(page: 'registration' | 'preRegistration' = 'registration') {
  const serializer = new XMLSerializer();
  const before = serializer.serializeToString(document.body);
  const reading = readHostPage(document, PLANNED, page);
  expect(serializer.serializeToString(document.body)).toBe(before);
  return reading;
}

function button(label: string, classes = ''): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = `v-btn ${classes}`.trim();
  element.textContent = ` ${label} `;
  return element;
}

describe('the regular registration add card', () => {
  it('reads the term, the step, the card, the list, and the credits', () => {
    mount({
      list: [
        { subjectId: '01476107', section: '1', kind: 'ท', curriculum: 'CE' },
      ],
    });
    expect(read()).toEqual({
      reading: 'ok',
      observation: {
        step: 2,
        term: { year: '2569', semester: '2' },
        card: {
          status: 'empty',
          subjectId: null,
          colour: 'pending',
          primary: null,
          practice: null,
          practiceSelect: false,
          seats: null,
        },
        list: [
          {
            subjectId: '01476107',
            section: '1',
            kind: 'lecture',
            curriculum: 'CE',
          },
        ],
        credits: { total: 3, min: 9, max: 22 },
        dialog: null,
        toasts: [],
        results: null,
      },
    });
  });

  it('finds the card only by a heading with no span on that page', () => {
    mount();
    expect(
      cardsHeaded(document, HOST_LABELS.addHeading, 'registration'),
    ).toHaveLength(1);
    expect(
      cardsHeaded(document, HOST_LABELS.addHeading, 'preRegistration'),
    ).toEqual([]);
  });

  it('reads the regular confirm dialog as the confirm dialog', () => {
    mount({ dialog: { kind: 'confirm' } });
    const reading = read();
    expect(reading.reading === 'ok' && reading.observation.dialog).toEqual({
      kind: 'confirmSubmit',
      prerequisites: [],
    });
  });

  it('reads the grade not announced dialog with its prerequisites', () => {
    mount({
      add: { value: '01476106', sections: [{ section: '1', kind: 'ท' }] },
      dialog: {
        kind: 'grade',
        subjectId: '01476106',
        prerequisites: ['01476105'],
      },
    });
    const reading = read();
    expect(reading.reading === 'ok' && reading.observation.dialog).toEqual({
      kind: 'gradeNotAnnounced',
      prerequisites: ['01476105'],
    });
  });

  it('reads the regular markup as pre registration as a drift', () => {
    mount();
    expect(read('preRegistration')).toEqual({ reading: 'drift' });
  });

  it('reads the pre registration markup as regular registration as a drift', () => {
    mount({}, 'preRegistration');
    expect(read('registration')).toEqual({ reading: 'drift' });
  });

  it('shows no summary while the add card shows', () => {
    mount();
    expect(registeredSummary(document)).toBe(false);
  });
});

describe('the regular registration summary', () => {
  it.each([undefined, 'summaryAsAdd'] as const)(
    'reads as the summary with its term, and nothing of it (%s)',
    (variant) => {
      mount({
        step: 3,
        results: [
          { subjectId: '01476107', section: '1', kind: 'ท', grade: '' },
        ],
      });
      if (variant !== undefined) replica?.configure({ variant });
      expect(read()).toEqual({
        reading: 'summary',
        term: { year: '2569', semester: '2' },
      });
    },
  );

  it('reads as the summary on any one control of it beside the add card', () => {
    const markers = [
      () => button('เปลี่ยน', 'ml-2 orange white--text'),
      () => button('ถอน', 'ml-2 red white--text'),
      () => button('Withdraw'),
      () => button('Continuous'),
      () => button('ยกเลิกคิว', 'red'),
      () => button('Cancel the queue'),
      () => button('ดูประวัติการลงทะเบียน / เพิ่ม / เปลี่ยน / ถอน'),
      () => button('ดำเนินการต่อ', 'ml-2 light-blue darken-3 white--text'),
      () => button('ดำเนินการต่อ'),
    ];
    for (const marker of markers) {
      mount();
      const extra = marker();
      document.querySelector('.v-card--flat')?.append(extra);
      expect(read(), extra.textContent).toEqual({
        reading: 'summary',
        term: { year: '2569', semester: '2' },
      });
      replica?.destroy();
      document.body.replaceChildren();
    }
  });

  it('reads the registered heading as the summary, and as a drift on pre registration', () => {
    mount({ step: 3, results: [] });
    expect(read().reading).toBe('summary');
    expect(read('preRegistration')).toEqual({ reading: 'drift' });
  });

  it('is a drift when the term column of the summary does not read', () => {
    mount({ step: 3, results: [] });
    const column = document.querySelector('.row.grey.lighten-2')?.children[2];
    if (column === undefined) throw new Error('no term column');
    column.textContent = ' ภาคการศึกษาที่ : 4 / 2569 ';
    expect(read()).toEqual({ reading: 'drift' });
  });
});
