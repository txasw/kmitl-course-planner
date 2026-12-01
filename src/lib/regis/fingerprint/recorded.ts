// The fingerprints of the host app builds KCP was tested against (ADR-0079, ADR-0081), per
// companion page, printed by scripts/host-fingerprint.mjs from the saved bundles, at
// fingerprint version 6. A page's entries are compared only with a fingerprint of that
// page. Builds that share every part's fingerprint share an entry. On pre registration
// the redeploys of 2026-11-25 04:09 GMT and 2026-11-26 03:21 GMT changed staff pages only,
// so they read the same as the build before each. The route of 2026-11-25 09:53 GMT
// added the header, the periods, and the period check, and its labels, so it starts the
// second entry. The redeploy of 2026-11-26 09:38 GMT regrouped the menu data of the App's
// drawer, whose menu value the setup reads as one word (shell.ts, drawerMenu.ts), so it
// reads the same as the build before it, and so do the build last modified 2026-11-27
// 13:31 GMT and the redeploy of 2026-12-01 04:14 GMT. That redeploy gave the subject
// lookup only the RegisX pages call a fallback for an empty or failed answer; since
// version 6 a part reads the shared API class with only the methods it names
// (apiClasses.ts), so that method is in no part.
//
// Regular registration has its own entries (ADR-0081, amendment of 2026-12-01). The build
// last modified 2026-11-27 13:31 GMT, app.007fff85, is the one inspected live for that
// page on 2026-11-30 and approved by the owner. The saved app.2ef67281 and the redeploy
// app.5c472c25 read the same in every registration part, so they share the entry. The
// older builds of the pre registration entries were never tested on this page, so they
// have no registration entry; a build of theirs on regular registration is checked like
// any other.
//
// A new build is added here only after a review, with the script's output for it.

import type { RecordedBuild, RecordedBuilds } from './fingerprint.ts';

const PRE_REGISTRATION: readonly RecordedBuild[] = [
  {
    builds: ['app.454d9e95.js', 'app.020e81ed.js'],
    parts: {
      route: 'aea1a748eb5258ab192c8e4127f4d34a6761d63b0718fe8f1159892ad3056ef6',
      panel: '3ec5626a7e84a3f9ef9248d2413e688038aaf21755f1e5305fa291ca53f3f3cc',
      addSubject:
        '833c01da53d38d363774dd9465a8c05b8279d556f319775de13a1993eceb0b5f',
      patternTable:
        '3cb998ed7ee95610cd2a314c03fa9457b748d4e0f673a795fbe2aaf3a7e4ade3',
      subjectDialog:
        '36234aad1b6f8ae911c23fb9f0029a634a5d7db8c2339da76feeacf88ea08df7',
      stepper:
        '5185b5b93c9f70eaaaec726d0e5fe9cc003ea004b0ec2bc39e2d88aee4b43c72',
      consent:
        'b2dc5d2bea1194fb416c3b8cc04ae24c09658a71a0d7326f4c29787a466fe5fd',
      flowChart:
        '7e71a8bcf1e6df8320287fbbc9d4aed43b704c6a55cf0b6b08bb63c5d29b1c48',
      complete:
        'bb20f15b0b45a4f6934689a7b88d0193e6009255078079f544300a747f9d7465',
      gradeDialog:
        '4905d8099008a58af266da503185d877f29ca92ed19554787271bf98be175297',
      client:
        '7d4d8b504f29ff4c7e538481915e5bb847d278846009a173403fc60d22e2176b',
      writes:
        '4566a4d6a8ea5c3a35bfef4d1b3b4a32bae4659469541d0a93c2c239898dcb76',
      store: '983e7bf33176c6ac0174471135346b911dda5fb1d6990f04f9f91e2f859170d0',
      setup: 'be5b8b224fbe3ea894d753cb900003a2910f7cdd06f1ed859b47e45f0752a2f7',
      labels:
        '33a230da4818ec61e35dee38f078c94a79f88a5e5b23ece7e148f29e5c00135b',
    },
  },
  {
    builds: [
      'app.a1e43722.js',
      'app.ba450963.js',
      'app.2ef67281.js',
      'app.007fff85.js',
      'app.5c472c25.js',
    ],
    parts: {
      route: '01530351cfbc4910d19d30bb8439de3ff6aba9799f6e20343f315b3f57e8ad04',
      header:
        'd8ff3da2549ffd4d2d2fc36868b342c08caf219b48a8a70d05e39a8f7fa8892c',
      periods:
        '55f2c057e3748e974b752f6b4451f69769b84dcee23443be162c970c636b470e',
      panel: '3ec5626a7e84a3f9ef9248d2413e688038aaf21755f1e5305fa291ca53f3f3cc',
      addSubject:
        '833c01da53d38d363774dd9465a8c05b8279d556f319775de13a1993eceb0b5f',
      patternTable:
        '3cb998ed7ee95610cd2a314c03fa9457b748d4e0f673a795fbe2aaf3a7e4ade3',
      subjectDialog:
        '36234aad1b6f8ae911c23fb9f0029a634a5d7db8c2339da76feeacf88ea08df7',
      stepper:
        '5185b5b93c9f70eaaaec726d0e5fe9cc003ea004b0ec2bc39e2d88aee4b43c72',
      consent:
        'b2dc5d2bea1194fb416c3b8cc04ae24c09658a71a0d7326f4c29787a466fe5fd',
      flowChart:
        '7e71a8bcf1e6df8320287fbbc9d4aed43b704c6a55cf0b6b08bb63c5d29b1c48',
      complete:
        'bb20f15b0b45a4f6934689a7b88d0193e6009255078079f544300a747f9d7465',
      gradeDialog:
        '4905d8099008a58af266da503185d877f29ca92ed19554787271bf98be175297',
      periodCheck:
        '11dc237f7344f5a04735d7dd912b90ce16bb65169f664618ff01d4d64a4f91ac',
      client:
        '7d4d8b504f29ff4c7e538481915e5bb847d278846009a173403fc60d22e2176b',
      writes:
        '4566a4d6a8ea5c3a35bfef4d1b3b4a32bae4659469541d0a93c2c239898dcb76',
      store: '983e7bf33176c6ac0174471135346b911dda5fb1d6990f04f9f91e2f859170d0',
      setup: 'be5b8b224fbe3ea894d753cb900003a2910f7cdd06f1ed859b47e45f0752a2f7',
      labels:
        'a5a9e7fb69629a7eb389145f300d04c6310242035c17594e135ff74a5c2f4e35',
    },
  },
];

const REGISTRATION: readonly RecordedBuild[] = [
  {
    builds: ['app.007fff85.js', 'app.2ef67281.js', 'app.5c472c25.js'],
    parts: {
      route: '277f69c16f240fc15e300e0dbfa2220babf1663100dc36c10bc243d99479cf5b',
      header:
        'd8ff3da2549ffd4d2d2fc36868b342c08caf219b48a8a70d05e39a8f7fa8892c',
      periods:
        '55f2c057e3748e974b752f6b4451f69769b84dcee23443be162c970c636b470e',
      panel: '7cba5c77e4bcfd7b4c395b2a8255da24dd9aceac8574de92c4f8b57429d6ab9f',
      addSubject:
        '8fc32da7bf56dd70487a40dfed2a222a276a29262f8abffd36ddc4f84e002dca',
      patternTable:
        '3cb998ed7ee95610cd2a314c03fa9457b748d4e0f673a795fbe2aaf3a7e4ade3',
      subjectDialog:
        '36234aad1b6f8ae911c23fb9f0029a634a5d7db8c2339da76feeacf88ea08df7',
      stepper:
        '5185b5b93c9f70eaaaec726d0e5fe9cc003ea004b0ec2bc39e2d88aee4b43c72',
      flowChart:
        '7e71a8bcf1e6df8320287fbbc9d4aed43b704c6a55cf0b6b08bb63c5d29b1c48',
      complete:
        '1e52c5f00ac9517ac418527c1341bb24e609ed051890210d8bd8e08239516d14',
      addChangeDelete:
        '7ff05b96f336e437444cbebf4c4b9e036d0f929d939f8a4a3fd19c6db9dda697',
      queuePanel:
        '341d8987fe820692db33db95dc5c05d95425f1858b63d2f8ef7db223ddde19b2',
      queueTable:
        '44b73a0b83a4c7b1028b011ca84e55a3c8addbd9b46d889c12c60e85ba589ce6',
      maintainDrop:
        'ae06519e62602d3012959f13cd7a40cd3fe1e7d75d9c7014b0ae7d18e5f4167a',
      gradeDialog:
        '4905d8099008a58af266da503185d877f29ca92ed19554787271bf98be175297',
      periodCheck:
        '11dc237f7344f5a04735d7dd912b90ce16bb65169f664618ff01d4d64a4f91ac',
      client:
        '7d4d8b504f29ff4c7e538481915e5bb847d278846009a173403fc60d22e2176b',
      writes:
        '4566a4d6a8ea5c3a35bfef4d1b3b4a32bae4659469541d0a93c2c239898dcb76',
      store: '983e7bf33176c6ac0174471135346b911dda5fb1d6990f04f9f91e2f859170d0',
      setup: '9b57fe114cffe63291f4ebe4e50df837edd5fd0e410215c7b325705ae1295f4c',
      labels:
        'bf0600b5ce0dd8fda36b92e54dbebb4ebb2f296648a33a51b9511d7544f42201',
    },
  },
];

export const RECORDED_BUILDS: RecordedBuilds = {
  preRegistration: PRE_REGISTRATION,
  registration: REGISTRATION,
};
