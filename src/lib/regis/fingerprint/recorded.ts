// The fingerprints of the host app builds KCP was tested against (ADR-0079, ADR-0081), per
// companion page, printed by scripts/host-fingerprint.mjs from the saved bundles. A page's
// entries are compared only with a fingerprint of that page. Builds that share every part's
// fingerprint share an entry: the redeploys of 2026-11-25 04:09 GMT and 2026-11-26
// 03:21 GMT changed staff pages only, so they read the same as the build before each.
// The route of 2026-11-25 09:53 GMT added the header, the periods, and the period check,
// and its labels, so it starts the second entry. The redeploy of 2026-11-26 09:38 GMT
// regrouped the menu data of the App's drawer, whose menu value the setup reads as one
// word since fingerprint version 4 (shell.ts, drawerMenu.ts; version 5 holds it to the
// drawer's own vocabulary), so it too reads the same as the build before it. The
// build last modified 2026-11-27 13:31 GMT reads the same as that entry in every part,
// so it joins it. The build last modified 2026-12-01 04:14 GMT starts the third entry:
// it gave a second subject lookup method of the shared API client, one that only the
// RegisX pages call, a fallback for an empty or failed answer, and the client class is
// part of the route, add subject, complete, period check and store parts, so those five
// read differently while the code of every component KCP reads or acts on is the same.
//
// Regular registration has its own entries (ADR-0081, amendment of 2026-12-01). The build
// last modified 2026-11-27 13:31 GMT, app.007fff85, is the one inspected live for that
// page on 2026-11-30 and approved by the owner; its registration parts were printed from
// the bundle saved that day. The saved app.2ef67281 reads the same in every registration
// part, so it shares the entry. The redeploy of 2026-12-01 04:14 GMT, app.5c472c25,
// starts the second entry for the same reason as on pre registration: the shared API
// client class it changed is part of the route, add subject, complete, add change and
// delete, queue panel, maintain and drop, period check and store parts. The older builds
// of the pre registration entries were never tested on this page, so they have no
// registration entry; a build of theirs on regular registration is checked like any other.
//
// A new build is added here only after a review, with the script's output for it.

import type { RecordedBuild, RecordedBuilds } from './fingerprint.ts';

const PRE_REGISTRATION: readonly RecordedBuild[] = [
  {
    builds: ['app.454d9e95.js', 'app.020e81ed.js'],
    parts: {
      route: 'd28d385c71516fb73e5cd4a36f82e8a6c7d631368392d8ca6658841ce93a9e39',
      panel: '700d0271f372419f4ec08f1d152322b17acb78d12dca7d73b246748098f07467',
      addSubject:
        '04f1ed02d34aa1200cb080e0564b4f4d6513973d63651559f3159afd0f0733fe',
      patternTable:
        '7b3d4fdfa2a8a9158d572b0185b65ad8e1118ab2d5639415ed5edc8c962b492b',
      subjectDialog:
        'e1deeec5102d764af01620cf11b0511ee13effd1e9fc4a7b0cb3ac1666cf4f21',
      stepper:
        '17a9a9ff858db5a2ea9ad03a1a424ea494eedf89ef6c8cc91655ced097140d62',
      consent:
        '1a07dfcc2c34e0c9de22def88e3a04a99d9e53406ab7681b0c3ee250c7d27397',
      flowChart:
        '7e71a8bcf1e6df8320287fbbc9d4aed43b704c6a55cf0b6b08bb63c5d29b1c48',
      complete:
        '9b5de63e577fc3e490e0f7d9b50258e3ca5402338a0d973765fad67b41f74474',
      gradeDialog:
        '1aeed084e86f2b911c29e2ccb8e487f19fe7850d6f14b1d2ede96bf1bd46ae0c',
      client:
        'c101a0afde53f6cf5e851c500d9ecad99e7160674f3f7699c16d9983b90b35a1',
      writes:
        '4566a4d6a8ea5c3a35bfef4d1b3b4a32bae4659469541d0a93c2c239898dcb76',
      store: 'ebbcfaeeacfef4fc23d171533b36c39654373b1c98f6e7d3a12b914bc601c074',
      setup: '4a05338b23829540c117505d35f98a027b9eff45d5ba27e4e5c00699f995cb23',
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
    ],
    parts: {
      route: '976dfe4336a2eaa35f1494fa73742549c590e1c9dc834efadbb22d080d53a7b5',
      header:
        'd8ff3da2549ffd4d2d2fc36868b342c08caf219b48a8a70d05e39a8f7fa8892c',
      periods:
        '5f91508436279fe06cf59dcf4866c7ae0234a228b09367584583a0653867affa',
      panel: '700d0271f372419f4ec08f1d152322b17acb78d12dca7d73b246748098f07467',
      addSubject:
        '04f1ed02d34aa1200cb080e0564b4f4d6513973d63651559f3159afd0f0733fe',
      patternTable:
        '7b3d4fdfa2a8a9158d572b0185b65ad8e1118ab2d5639415ed5edc8c962b492b',
      subjectDialog:
        'e1deeec5102d764af01620cf11b0511ee13effd1e9fc4a7b0cb3ac1666cf4f21',
      stepper:
        '17a9a9ff858db5a2ea9ad03a1a424ea494eedf89ef6c8cc91655ced097140d62',
      consent:
        '1a07dfcc2c34e0c9de22def88e3a04a99d9e53406ab7681b0c3ee250c7d27397',
      flowChart:
        '7e71a8bcf1e6df8320287fbbc9d4aed43b704c6a55cf0b6b08bb63c5d29b1c48',
      complete:
        '9b5de63e577fc3e490e0f7d9b50258e3ca5402338a0d973765fad67b41f74474',
      gradeDialog:
        '1aeed084e86f2b911c29e2ccb8e487f19fe7850d6f14b1d2ede96bf1bd46ae0c',
      periodCheck:
        'bd0e99163d846e00f5357160cc64cc2393a1fe7552ba15e791a91601ed202024',
      client:
        'c101a0afde53f6cf5e851c500d9ecad99e7160674f3f7699c16d9983b90b35a1',
      writes:
        '4566a4d6a8ea5c3a35bfef4d1b3b4a32bae4659469541d0a93c2c239898dcb76',
      store: 'ebbcfaeeacfef4fc23d171533b36c39654373b1c98f6e7d3a12b914bc601c074',
      setup: '4a05338b23829540c117505d35f98a027b9eff45d5ba27e4e5c00699f995cb23',
      labels:
        'a5a9e7fb69629a7eb389145f300d04c6310242035c17594e135ff74a5c2f4e35',
    },
  },
  {
    builds: ['app.5c472c25.js'],
    parts: {
      route: 'e06539dfd32b7758f3c2ee170fd37ec212604a475f136fe125608545a9ad8234',
      header:
        'd8ff3da2549ffd4d2d2fc36868b342c08caf219b48a8a70d05e39a8f7fa8892c',
      periods:
        '5f91508436279fe06cf59dcf4866c7ae0234a228b09367584583a0653867affa',
      panel: '700d0271f372419f4ec08f1d152322b17acb78d12dca7d73b246748098f07467',
      addSubject:
        '934b19173e3d4ba50c387c288d455d71ee51d814bd901b63fbb45ea13edafd1f',
      patternTable:
        '7b3d4fdfa2a8a9158d572b0185b65ad8e1118ab2d5639415ed5edc8c962b492b',
      subjectDialog:
        'e1deeec5102d764af01620cf11b0511ee13effd1e9fc4a7b0cb3ac1666cf4f21',
      stepper:
        '17a9a9ff858db5a2ea9ad03a1a424ea494eedf89ef6c8cc91655ced097140d62',
      consent:
        '1a07dfcc2c34e0c9de22def88e3a04a99d9e53406ab7681b0c3ee250c7d27397',
      flowChart:
        '7e71a8bcf1e6df8320287fbbc9d4aed43b704c6a55cf0b6b08bb63c5d29b1c48',
      complete:
        '2361c3216f294e1adb7f26cd6191e8d5aec1a9958182be9022042b4ad188219d',
      gradeDialog:
        '1aeed084e86f2b911c29e2ccb8e487f19fe7850d6f14b1d2ede96bf1bd46ae0c',
      periodCheck:
        'edc503b0c060b15014e1aead8f011da67667e8b93621f06336c31ff5c6a07d23',
      client:
        'c101a0afde53f6cf5e851c500d9ecad99e7160674f3f7699c16d9983b90b35a1',
      writes:
        '4566a4d6a8ea5c3a35bfef4d1b3b4a32bae4659469541d0a93c2c239898dcb76',
      store: '1b3cbf7b0e454f34efce998bc50695a8b0c9e02d6af332c8701325eb37814131',
      setup: '4a05338b23829540c117505d35f98a027b9eff45d5ba27e4e5c00699f995cb23',
      labels:
        'a5a9e7fb69629a7eb389145f300d04c6310242035c17594e135ff74a5c2f4e35',
    },
  },
];

const REGISTRATION: readonly RecordedBuild[] = [
  {
    builds: ['app.007fff85.js', 'app.2ef67281.js'],
    parts: {
      route: 'fbd71501b0b11ed70dc7e6abf09407784d27beafaad47e2d1f3351fa9b6b5e6d',
      header:
        'd8ff3da2549ffd4d2d2fc36868b342c08caf219b48a8a70d05e39a8f7fa8892c',
      periods:
        '5f91508436279fe06cf59dcf4866c7ae0234a228b09367584583a0653867affa',
      panel: '4f828cd3b98de75066a5063d76226432238a1ce567787494401dfa797e8ff423',
      addSubject:
        '6bafddfc228e1ddff23167eda854f6635de6488914cce43b4761efdcd9d495ed',
      patternTable:
        '7b3d4fdfa2a8a9158d572b0185b65ad8e1118ab2d5639415ed5edc8c962b492b',
      subjectDialog:
        'e1deeec5102d764af01620cf11b0511ee13effd1e9fc4a7b0cb3ac1666cf4f21',
      stepper:
        '17a9a9ff858db5a2ea9ad03a1a424ea494eedf89ef6c8cc91655ced097140d62',
      flowChart:
        '7e71a8bcf1e6df8320287fbbc9d4aed43b704c6a55cf0b6b08bb63c5d29b1c48',
      complete:
        'ee2e125c1ffcf72c3f8c52a19f9232d0a474498bc4f0b55aff570830ab61f30d',
      addChangeDelete:
        'f1bc5c171b1fd57a99a5640c64fafe7d0a5ea31663c47598944799642346b337',
      queuePanel:
        'f70f349404c07359694350b7fd7a0713190882a4079ad39eb4a90646abbfb5a9',
      queueTable:
        'a7f82ac30ad48c054aa8ee24e1357e910730a2d7873f522adfc7ef2a491745b3',
      maintainDrop:
        'a9f83b3f41824bb0eb770158eb5b8b2e767e162a8f16dcaf6d7042b52c660ba1',
      gradeDialog:
        '7728052d06f19304ad5d0e8c047dfdb77050cb3ec9ff713ec55582ef752586d8',
      periodCheck:
        'bd0e99163d846e00f5357160cc64cc2393a1fe7552ba15e791a91601ed202024',
      client:
        'c101a0afde53f6cf5e851c500d9ecad99e7160674f3f7699c16d9983b90b35a1',
      writes:
        '4566a4d6a8ea5c3a35bfef4d1b3b4a32bae4659469541d0a93c2c239898dcb76',
      store: 'ebbcfaeeacfef4fc23d171533b36c39654373b1c98f6e7d3a12b914bc601c074',
      setup: 'd68195faf2b56af488b8f105c88eca47108478e6286eb54adfa47107394a2e5b',
      labels:
        'bf0600b5ce0dd8fda36b92e54dbebb4ebb2f296648a33a51b9511d7544f42201',
    },
  },
  {
    builds: ['app.5c472c25.js'],
    parts: {
      route: '6ef32460d5986cc741d0d2f470fd985d456376f0e979d0ec5a1e7a1cb3a08341',
      header:
        'd8ff3da2549ffd4d2d2fc36868b342c08caf219b48a8a70d05e39a8f7fa8892c',
      periods:
        '5f91508436279fe06cf59dcf4866c7ae0234a228b09367584583a0653867affa',
      panel: '4f828cd3b98de75066a5063d76226432238a1ce567787494401dfa797e8ff423',
      addSubject:
        '1f49a82458df2d30f6bffa31ec1c558585a009039df8388e52e964fa7b5e0314',
      patternTable:
        '7b3d4fdfa2a8a9158d572b0185b65ad8e1118ab2d5639415ed5edc8c962b492b',
      subjectDialog:
        'e1deeec5102d764af01620cf11b0511ee13effd1e9fc4a7b0cb3ac1666cf4f21',
      stepper:
        '17a9a9ff858db5a2ea9ad03a1a424ea494eedf89ef6c8cc91655ced097140d62',
      flowChart:
        '7e71a8bcf1e6df8320287fbbc9d4aed43b704c6a55cf0b6b08bb63c5d29b1c48',
      complete:
        '5e862f351a064cb53c2d68283d0e455c63bd9f2a3f5c0f8b1334c05dbb71aa10',
      addChangeDelete:
        '09a18a92a42c0127a9058c4e2304e3d4d3ea5b918613c5b479dd99016ac8acca',
      queuePanel:
        'fe1fef4fce413860a9c38e08649ca6aff3e73ae51e7bf21154023f5e91f46578',
      queueTable:
        'a7f82ac30ad48c054aa8ee24e1357e910730a2d7873f522adfc7ef2a491745b3',
      maintainDrop:
        '8ddb72b9057341ae0ae43f74b74883cd3a6e07d3fa2c5f59dd607621de29ea5f',
      gradeDialog:
        '7728052d06f19304ad5d0e8c047dfdb77050cb3ec9ff713ec55582ef752586d8',
      periodCheck:
        'edc503b0c060b15014e1aead8f011da67667e8b93621f06336c31ff5c6a07d23',
      client:
        'c101a0afde53f6cf5e851c500d9ecad99e7160674f3f7699c16d9983b90b35a1',
      writes:
        '4566a4d6a8ea5c3a35bfef4d1b3b4a32bae4659469541d0a93c2c239898dcb76',
      store: '1b3cbf7b0e454f34efce998bc50695a8b0c9e02d6af332c8701325eb37814131',
      setup: 'd68195faf2b56af488b8f105c88eca47108478e6286eb54adfa47107394a2e5b',
      labels:
        'bf0600b5ce0dd8fda36b92e54dbebb4ebb2f296648a33a51b9511d7544f42201',
    },
  },
];

export const RECORDED_BUILDS: RecordedBuilds = {
  preRegistration: PRE_REGISTRATION,
  registration: REGISTRATION,
};
