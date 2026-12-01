// The parts of the host app bundle the host check fingerprints (ADR-0079, ADR-0081), by
// name and by companion page. This module imports nothing at run time, so the verdict
// schema the helper reads can name the pages and the parts without pulling the
// extraction into the content script.

import type { CompanionRoute } from '../../routing/registrationRoute';

/** The companion pages the host check gives a verdict for, each from its own parts. */
export const FINGERPRINT_PAGES = [
  'preRegistration',
  'registration',
] as const satisfies readonly CompanionRoute[];

export type FingerprintPage = (typeof FINGERPRINT_PAGES)[number];

/** The host route path of each companion page, as the host's router table writes it. */
export const PAGE_PATHS: Readonly<Record<FingerprintPage, string>> = {
  preRegistration: '/pre_registration',
  registration: '/registration',
};

/**
 * The page component parts, by the role each plays. A role names the component of that
 * role on the page being checked, so the route of pre registration and the route of
 * regular registration are both the route part, each in its own page's fingerprint.
 */
export const COMPONENT_PART_IDS = [
  'route',
  'header',
  'periods',
  'panel',
  'addSubject',
  'patternTable',
  'subjectDialog',
  'stepper',
  'consent',
  'flowChart',
  'complete',
  'addChangeDelete',
  'queuePanel',
  'queueTable',
  'maintainDrop',
] as const;

export type ComponentPart = (typeof COMPONENT_PART_IDS)[number];

/**
 * The components KCP reads or acts on, or that render beside them, on each companion
 * page, by the name the host gives each. Regular registration has no consent step; its
 * summary renders the add, change, and withdraw area and the queue panel, which hold the
 * write paths KCP never takes, and its panel can render the officer's maintain and drop
 * card, so a change in any of them is a change to the page.
 */
export const PAGE_COMPONENTS = {
  preRegistration: {
    route: 'PreRegistration',
    header: 'RegistrationHeader',
    periods: 'RegistrationPeriods',
    panel: 'PreRegistrationPanel',
    addSubject: 'PreRegisAddSubject',
    patternTable: 'PatternTable',
    subjectDialog: 'SubjectDialog',
    stepper: 'PreRegisStepper',
    consent: 'PreRegisConfirmConsent',
    flowChart: 'PreRegisFlowChart',
    complete: 'PreRegisComplete',
  },
  registration: {
    route: 'Registration',
    header: 'RegistrationHeader',
    periods: 'RegistrationPeriods',
    panel: 'RegistrationPanel',
    addSubject: 'RegisAddSubject',
    patternTable: 'PatternTable',
    subjectDialog: 'SubjectDialog',
    stepper: 'PreRegisStepper',
    flowChart: 'PreRegisFlowChart',
    complete: 'RegisComplete',
    addChangeDelete: 'AddChangeDelete',
    queuePanel: 'QueueTablePanel',
    queueTable: 'QueueTable',
    maintainDrop: 'RegisMD',
  },
} as const satisfies Record<
  FingerprintPage,
  Partial<Record<ComponentPart, string>>
>;

/**
 * The component parts found through the part that renders them rather than by their
 * name, which the host gives to more than one component: the regular registration summary
 * renders one AddChangeDelete and another registration page has its own (children.ts).
 * The part that renders one comes before it in its page's list.
 */
export const RENDERED_BY: Readonly<
  Partial<
    Record<FingerprintPage, Partial<Record<ComponentPart, ComponentPart>>>
  >
> = {
  registration: { addChangeDelete: 'complete' },
};

/** The parts that are no page component, which every page has. */
const SHARED_PARTS = [
  'gradeDialog',
  'periodCheck',
  'client',
  'writes',
  'store',
  'setup',
  'labels',
] as const;

export const PART_IDS = [...COMPONENT_PART_IDS, ...SHARED_PARTS] as const;

export type PartId = (typeof PART_IDS)[number];

/** The component parts of one page, with the name the host gives each. */
export function pageComponents(
  page: FingerprintPage,
): [ComponentPart, string][] {
  return Object.entries(PAGE_COMPONENTS[page]) as [ComponentPart, string][];
}

/** The parts one page's fingerprint has, in the order of PART_IDS. */
export function pageParts(page: FingerprintPage): PartId[] {
  const own = new Set<PartId>([
    ...pageComponents(page).map(([part]) => part),
    ...SHARED_PARTS,
  ]);
  return PART_IDS.filter((part) => own.has(part));
}
