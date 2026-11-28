// The captured answers both end to end harnesses serve in place of KMITL: the mock
// server the extension reaches through its host resolver rules, and the page routes the
// web app's same origin proxy requests meet. Each reference list has one capture, and a
// teach table query gets its answer from its parameters alone, so a search shows the
// same courses through either harness.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReferenceName } from '../../../src/lib/api/upstream';
import { denseCatalogJson } from './denseCatalog';

const FIXTURE_DIR = resolve(process.cwd(), 'tests/fixtures');

export function fixtureBody(name: string): string {
  return readFileSync(resolve(FIXTURE_DIR, name), 'utf8');
}

/** The capture of each reference list. */
export const REFERENCE_FIXTURES: Readonly<Record<ReferenceName, string>> = {
  faculty: 'faculty.capture.json',
  department: 'department.capture.json',
  curriculum: 'curriculum.level1.capture.json',
  subjectOwner: 'subject-owner.capture.json',
  currentTerm: 'year-semester-now.capture.json',
};

export interface FixtureAnswer {
  status: number;
  body: string;
}

function ok(name: string): FixtureAnswer {
  return { status: 200, body: fixtureBody(name) };
}

// Subject ids a spec reserves for a catalog of its own, each served for that id only so
// no other spec sees it.
const RESERVED_SUBJECTS: Readonly<Record<string, string>> = {
  // Two courses on different days whose midterm windows overlap, for the exam overlap
  // spec.
  '90000010': 'synthetic.exam-overlap.json',
  // The real by_subject_id capture, 499 raw rows that dedupe to 44 unique sections, so
  // the profiling spec measures the normalize path at its real scale.
  '90000499': 'teach-table.by_subject_id.capture.json',
  // Three hour blocks with long Thai and English names, Thai place strings, a 34 and 35
  // pair, and exam windows on three of its four subjects, the shape the export fit guard
  // measures so no block foot and no exam line clips at any preset.
  '90000600': 'regressions/teach-table.fit-regression.json',
  // The real capture with exam windows, 331 rows whose meetings reach 20:00 and both
  // weekend days, so the grid window spec loads a result that widens the edit grid.
  '90000700': 'teach-table.with-exams.capture.json',
};

/**
 * The teach table answer for a query. Fresh serves the moved time variant of the
 * synthetic catalog, so a revalidation replay sees a changed section.
 */
export function teachTableAnswer(
  params: URLSearchParams,
  fresh: boolean,
): FixtureAnswer {
  // Mirror the real API: a present but empty selected_class_year is rejected as "not
  // integer". Absent (by_subject_id) or 0 is accepted.
  if (params.get('selected_class_year') === '') {
    return {
      status: 400,
      body: fixtureBody('regressions/teach-table.class-year-empty.error.json'),
    };
  }
  const byClass = params.get('mode') === 'by_class';
  // The by_class all curricula query returns a broader result that includes unscheduled
  // rows with a null teachtime_str, so the regression capture exercises the schema.
  if (byClass && params.get('search_all_curriculum') === 'true') {
    return ok(
      'regressions/teach-table.by_class-null-teachtime-str.capture.json',
    );
  }
  // The real by_class capture, the computer engineering and cybersecurity curriculum
  // 137 of faculty 01, department 05, whose group 2 courses the plan suggestion spec
  // searches.
  if (byClass && params.get('selected_curriculum') === '137') {
    return ok('teach-table.by_class.capture.json');
  }
  const subjectId = params.get('selected_subject_id') ?? '';
  // A synthetic catalog of overlapping and multi section courses for the block move and
  // swap specs. The prepare action reads each planned synthetic subject by its own id,
  // so a read for 90000001 to 90000009 gets the same catalog, which holds it.
  if (/^9000000\d$/.test(subjectId)) {
    return ok(
      fresh
        ? 'synthetic.block-interactions.fresh.json'
        : 'synthetic.block-interactions.json',
    );
  }
  // The synthetic dense catalog, hundreds of open sections, for the render and drag
  // profile at the acceptance scale the real capture cannot reach.
  if (subjectId === '90000500') {
    return { status: 200, body: denseCatalogJson() };
  }
  const reserved = RESERVED_SUBJECTS[subjectId];
  if (reserved !== undefined) {
    return ok(reserved);
  }
  return ok('teach-table.by_subject_owner_id-32.capture.json');
}
