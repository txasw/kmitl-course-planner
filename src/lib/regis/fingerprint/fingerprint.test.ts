import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REGISTRATION_TESTED_BUILDS, TESTED_BUILDS } from '../hostContract';
import { REPLICA_BUILD } from '../../api/debug/replicaBuild';
import { sha256 } from './digest';
import {
  FINGERPRINT_VERSION,
  compareFingerprint,
  fingerprintScript,
  partTexts,
  type RecordedBuild,
} from './fingerprint';
import { FINGERPRINT_PAGES, PART_IDS, pageParts } from './partIds';
import { probePages } from './probeEdits';
import { PROBES } from './probes';
import { RECORDED_BUILDS } from './recorded';
import { NEUTRAL_EDITS } from './shellProbes';
import { API_NEUTRAL_EDITS } from './apiProbes';

// The replica bundle is KCP's own stand in for the host's app script, shaped as the
// host's build emits it, with every part the companion depends on, on both companion
// pages. It names no real write endpoint, so a test that needs one passes the digest of
// a replica name.
const REPLICA = readFileSync(
  resolve(process.cwd(), 'tests/fixtures/host-fingerprint/app.replica.js'),
  'utf8',
);
const REPLICA_WRITE = 'replica-send-list';

async function replicaDigests(): Promise<ReadonlySet<string>> {
  return new Set([await sha256(REPLICA_WRITE)]);
}

/** The replica with one option added to the component the name key names. */
function withOption(name: string): string {
  const edited = REPLICA.replace(
    `name:"${name}"`,
    `name:"${name}",kcpChange:1`,
  );
  expect(edited).not.toBe(REPLICA);
  return edited;
}

describe('fingerprintScript on the replica bundle', () => {
  it.each(FINGERPRINT_PAGES)(
    'finds every part of %s and matches the replica build the debug build records',
    async (page) => {
      const fingerprint = (await fingerprintScript(REPLICA))?.[page] ?? {};
      expect(Object.keys(fingerprint).sort()).toEqual(pageParts(page).sort());
      expect(compareFingerprint(fingerprint, [REPLICA_BUILD[page]])).toEqual({
        status: 'verified',
        build: 'app.replica.js',
      });
    },
  );

  it('gives each page its own route, panel, add card, and complete step', async () => {
    const fingerprints = await fingerprintScript(REPLICA);
    for (const part of ['route', 'panel', 'addSubject', 'complete'] as const) {
      expect(fingerprints?.registration?.[part]).not.toBe(
        fingerprints?.preRegistration?.[part],
      );
    }
    for (const part of ['header', 'stepper', 'client', 'store'] as const) {
      expect(fingerprints?.registration?.[part]).toBe(
        fingerprints?.preRegistration?.[part],
      );
    }
  });

  it('places the AddChangeDelete the summary renders, not the other of that name', async () => {
    const texts = await partTexts(REPLICA);
    expect(texts?.registration?.addChangeDelete).toContain('withdraw_period');
    expect(texts?.registration?.addChangeDelete).not.toContain('level_id');
    const other = REPLICA.replace(
      'props:{level_id:',
      'props:{kcpChange:1,level_id:',
    );
    expect(other).not.toBe(REPLICA);
    expect(await fingerprintScript(other)).toEqual(
      await fingerprintScript(REPLICA),
    );
  });

  it('cannot place a child through an entry whose options give another name', async () => {
    const renamed = REPLICA.replace(
      'name:"AddChangeDelete",props:{withdraw_period',
      'name:"ChangeArea",props:{withdraw_period',
    );
    expect(renamed).not.toBe(REPLICA);
    const fingerprints = await fingerprintScript(renamed);
    expect(fingerprints?.registration?.addChangeDelete).toBeUndefined();
    expect(fingerprints?.registration?.complete).toBeDefined();
  });

  it('keeps regular registration verified after a change only pre registration renders', async () => {
    const after = await fingerprintScript(withOption('PreRegisComplete'));
    expect(
      compareFingerprint(after?.registration ?? {}, [
        REPLICA_BUILD.registration,
      ]),
    ).toEqual({ status: 'verified', build: 'app.replica.js' });
    expect(
      compareFingerprint(after?.preRegistration ?? {}, [
        REPLICA_BUILD.preRegistration,
      ]),
    ).toEqual({ status: 'mismatch', parts: ['complete'] });
  });

  it('keeps pre registration verified after a change only regular registration renders', async () => {
    const after = await fingerprintScript(withOption('QueueTable'));
    expect(
      compareFingerprint(after?.preRegistration ?? {}, [
        REPLICA_BUILD.preRegistration,
      ]),
    ).toEqual({ status: 'verified', build: 'app.replica.js' });
    expect(
      compareFingerprint(after?.registration ?? {}, [
        REPLICA_BUILD.registration,
      ]),
    ).toEqual({ status: 'mismatch', parts: ['queueTable'] });
  });

  it('holds the regular registration labels KCP matches in the labels of that page', async () => {
    const labels = (await partTexts(REPLICA))?.registration?.labels ?? '';
    for (const label of [
      'Regular registration may only be completed once.',
      'การลงทะเบียนปกติสามารถลงได้ครั้งเดียว',
      'Confirmation',
      'ยืนยันการทำรายการ',
      'Change',
      'เปลี่ยน',
      'Withdraw',
      'ถอน',
      'Continuous',
      'Cancel the queue',
      'ยกเลิกคิว',
      'View Add / Change / Withdraw Transactions',
      'ดูประวัติการลงทะเบียน / เพิ่ม / เปลี่ยน / ถอน',
    ]) {
      expect(labels).toContain(label);
    }
  });

  it('reads the same after a function is renamed and its locals with it', async () => {
    const helper =
      'function Ql(A,e){return A.some((A=>e.some((e=>A.day===e.day&&A.start<e.end&&e.start<A.end))))}';
    expect(REPLICA).toContain(helper);
    const renamed = REPLICA.replace(
      helper,
      'function Ql(x,y){return x.some((z=>y.some((w=>z.day===w.day&&z.start<w.end&&w.start<z.end))))}',
    ).replaceAll('Ql(', 'Zq(');
    expect(await fingerprintScript(renamed)).toEqual(
      await fingerprintScript(REPLICA),
    );
  });

  it('sees a swap of two bindings in a helper the card calls', async () => {
    const swapped = REPLICA.replace('e.start<A.end', 'A.start<e.end');
    const before = await fingerprintScript(REPLICA);
    const after = await fingerprintScript(swapped);
    for (const page of FINGERPRINT_PAGES) {
      expect(after?.[page]?.addSubject).not.toBe(before?.[page]?.addSubject);
      expect(after?.[page]?.panel).toBe(before?.[page]?.panel);
    }
  });

  it('reads the write part from the methods that name a write endpoint', async () => {
    const digests = await replicaDigests();
    const texts = await partTexts(REPLICA, digests);
    const plain = await partTexts(REPLICA);
    for (const page of FINGERPRINT_PAGES) {
      expect(texts?.[page]?.writes).toContain('"replica-send-list"');
      expect(texts?.[page]?.writes).toContain('async sendList');
      expect(plain?.[page]?.writes).toBe('');
    }
  });

  it.each(PROBES.map((probe) => [probe.id, probe] as const))(
    'sees the synthetic edit %s in its part',
    async (_id, probe) => {
      const digests = await replicaDigests();
      const edited = await probe.apply(REPLICA, digests);
      expect(edited).not.toBeNull();
      const before = await fingerprintScript(REPLICA, digests);
      const after = await fingerprintScript(edited ?? '', digests);
      for (const page of probePages(probe)) {
        expect(after?.[page]?.[probe.part]).toBeDefined();
        expect(after?.[page]?.[probe.part]).not.toBe(
          before?.[page]?.[probe.part],
        );
      }
    },
  );

  it.each(NEUTRAL_EDITS.map((edit) => [edit.id, edit] as const))(
    'reads the same after the shell data edit %s',
    async (_id, edit) => {
      const digests = await replicaDigests();
      const edited = await edit.apply(REPLICA, digests);
      expect(edited).not.toBeNull();
      expect(edited).not.toBe(REPLICA);
      expect(await fingerprintScript(edited ?? '', digests)).toEqual(
        await fingerprintScript(REPLICA, digests),
      );
    },
  );

  it.each(API_NEUTRAL_EDITS.map((edit) => [edit.id, edit] as const))(
    'reads the same after the API method edit %s',
    async (_id, edit) => {
      const digests = await replicaDigests();
      const edited = await edit.apply(REPLICA, digests);
      expect(edited).toContain('kcpProbe');
      expect(await fingerprintScript(edited ?? '', digests)).toEqual(
        await fingerprintScript(REPLICA, digests),
      );
    },
  );

  it('has no fingerprint for a script it cannot read', async () => {
    expect(await fingerprintScript('var a="unclosed')).toBeNull();
    expect(await fingerprintScript('var a=1;')).toBeNull();
  });

  it('leaves out a part it cannot find, and the comparison names it', async () => {
    const without = REPLICA.replace('name:"PreRegisStepper"', 'name:"Other"');
    const fingerprints = await fingerprintScript(without);
    for (const page of FINGERPRINT_PAGES) {
      const fingerprint = fingerprints?.[page] ?? {};
      expect(fingerprint.stepper).toBeUndefined();
      const verdict = compareFingerprint(fingerprint, [REPLICA_BUILD[page]]);
      expect(verdict.status).toBe('mismatch');
      expect(verdict.status === 'mismatch' && verdict.parts).toContain(
        'stepper',
      );
    }
  });

  it('leaves out a page it cannot place and keeps the other', async () => {
    const without = REPLICA.replace(
      'name:"Registration"',
      'name:"Other"',
    ).replace('name:"RegisAddSubject"', 'name:"OtherCard"');
    const fingerprints = await fingerprintScript(without);
    expect(fingerprints?.registration).toBeUndefined();
    expect(fingerprints?.preRegistration).toEqual(
      (await fingerprintScript(REPLICA))?.preRegistration,
    );
  });

  it('cannot place a page component defined twice', async () => {
    const twice = `${REPLICA};var Zz={name:"PreRegisAddSubject"};`;
    expect(
      (await fingerprintScript(twice))?.preRegistration?.addSubject,
    ).toBeUndefined();
  });
});

describe('compareFingerprint', () => {
  const recorded: RecordedBuild[] = [
    { builds: ['app.00000001.js'], parts: { route: 'a', panel: 'b' } },
    {
      builds: ['app.00000002.js'],
      parts: { route: 'a', panel: 'c', header: 'd' },
    },
  ];

  it('matches a recorded build only with the same parts and hashes', () => {
    expect(compareFingerprint({ route: 'a', panel: 'b' }, recorded)).toEqual({
      status: 'verified',
      build: 'app.00000001.js',
    });
    expect(
      compareFingerprint({ route: 'a', panel: 'b', header: 'd' }, recorded),
    ).toEqual({ status: 'mismatch', parts: ['header'] });
  });

  it('names the parts that differ from the closest recorded build', () => {
    expect(
      compareFingerprint({ route: 'x', panel: 'c', header: 'd' }, recorded),
    ).toEqual({ status: 'mismatch', parts: ['route'] });
  });

  it('names every part when nothing is recorded', () => {
    expect(compareFingerprint({}, [])).toEqual({
      status: 'mismatch',
      parts: [...PART_IDS],
    });
  });

  it('names only the parts of the page when nothing is recorded for it', () => {
    expect(compareFingerprint({}, [], pageParts('registration'))).toEqual({
      status: 'mismatch',
      parts: pageParts('registration'),
    });
    expect(pageParts('registration')).not.toContain('consent');
    expect(pageParts('preRegistration')).not.toContain('addChangeDelete');
  });
});

describe('RECORDED_BUILDS', () => {
  it.each(FINGERPRINT_PAGES)(
    'records each app build of %s once, with full hashes of that page',
    (page) => {
      const own = new Set<string>(pageParts(page));
      const builds = RECORDED_BUILDS[page].flatMap((build) => build.builds);
      expect(new Set(builds).size).toBe(builds.length);
      for (const build of RECORDED_BUILDS[page]) {
        expect(
          Object.keys(build.parts).filter((part) => !own.has(part)),
        ).toEqual([]);
        for (const hash of Object.values(build.parts)) {
          expect(hash).toMatch(/^[0-9a-f]{64}$/);
        }
      }
    },
  );

  it('records every build tested by name on its page', () => {
    expect(
      RECORDED_BUILDS.preRegistration.flatMap((build) => build.builds).sort(),
    ).toEqual([...new Set(TESTED_BUILDS.map(([app]) => app))].sort());
    const registration = RECORDED_BUILDS.registration.flatMap(
      (build) => build.builds,
    );
    for (const [app] of REGISTRATION_TESTED_BUILDS) {
      expect(registration).toContain(app);
    }
  });

  it('is of the current fingerprint version', () => {
    expect(FINGERPRINT_VERSION).toBe(6);
  });
});
