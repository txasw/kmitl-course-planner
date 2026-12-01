// The fingerprint of KCP's replica host bundle (tests/fixtures/host-fingerprint), one per
// companion page, which the debug build records beside the tested host builds so the end
// to end specs can serve the replica under a name KCP was never tested with and see the
// host check turn fill on (ADR-0079, ADR-0081). It is a debug only module: the replica's parts are KCP's own code,
// never on the host, and production records none of it. A unit test checks it against
// the fixture, so the two never drift.

import type { RecordedBuild } from '../../regis/fingerprint/fingerprint';
import type { FingerprintPage } from '../../regis/fingerprint/partIds';

/** @canary The marker the CI bundle check greps for (ADR-0014). */
export const DEBUG_CANARY = 'kcp-debug-canary';

export const REPLICA_BUILD: Readonly<Record<FingerprintPage, RecordedBuild>> = {
  preRegistration: {
    builds: ['app.replica.js'],
    parts: {
      route: '2dbc947d9c4e48830d46e0c70f4ea861dca12c232c564ac1b66006026b48a7a1',
      header:
        'a7c68c982b2da15a63d02b892a622f121718acaadd97584d7d203826da2b99a7',
      periods:
        'd96b464b195d6613857be64b0e27ffe592541073165b724fffa8bfbc70f990d0',
      panel: '758af2e522a08a2af8d00baab29486be15ff1b5fd7ef1245a0a6e4e418d4d8c7',
      addSubject:
        '439f053136440dc57970fb2223673283405c5a6f17ab8ca38132c0e47af46126',
      patternTable:
        '8d8d5d28ba99b58cd9dbb4111da327a4283f068bbcd6b0c650769950809dea08',
      subjectDialog:
        'c50ca8561d52179ec95c29c5e90b731b8b53708e0253777d872299ab9cf006df',
      stepper:
        'ec1d4d7cd75e51934635fe17ee3be3f2f7829f8f21f3c355a1cc65b02532db3c',
      consent:
        'f75fa9d7d9c062b6fac2ee08ec9930cd89df7ee9e3489fcaeb42492e3c4f4ec2',
      flowChart:
        'bdc5b78d9ed90162ed687a5ce5e6e32d52e2c702845450e22f5647761fd93974',
      complete:
        'd99ca808d2ab194c9f4e07d559baacfc9276536e39eeb3698fe5b092a1c3bbbb',
      gradeDialog:
        '5115143855b5f1ca6d8dda218d5681856990096f18f36662d10443757c538d04',
      periodCheck:
        '7b6a59abf5190e740b5752ff9befa73231b4d54b02bf881bba331af2f3bc88b6',
      client:
        '2a2f07630294a6c37d63957580daba1789bc5748b3c57c5924fbcd157d578d36',
      writes:
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      store: '8d65ab75fa74e901e1bba1cce3f3ee07065d1f1bfcfeec1f274514b0fcb7c61d',
      setup: '067e32502ba444ca15f761d1ca67e9513b3aa1062a75668bdecf9512c6b8e153',
      labels:
        '9252afcdbc474cfe6bb645f970ec23c01498add527aa06fe92bf9b679c8f7d4c',
    },
  },
  registration: {
    builds: ['app.replica.js'],
    parts: {
      route: '4931acb276a04ce11a9bacb3f06c8e7605a5f81bb4a81665eee310a2d1808230',
      header:
        'a7c68c982b2da15a63d02b892a622f121718acaadd97584d7d203826da2b99a7',
      periods:
        'd96b464b195d6613857be64b0e27ffe592541073165b724fffa8bfbc70f990d0',
      panel: '73dc325f4d4753ac2c26edaa7090659cd90f2f62cb8476da5dfe4d8447cd4a5e',
      addSubject:
        '1918966588fd1d68104b78b724288ea45c9ab0d7bfbc31e8175997a9a81fa17a',
      patternTable:
        '8d8d5d28ba99b58cd9dbb4111da327a4283f068bbcd6b0c650769950809dea08',
      subjectDialog:
        'c50ca8561d52179ec95c29c5e90b731b8b53708e0253777d872299ab9cf006df',
      stepper:
        'ec1d4d7cd75e51934635fe17ee3be3f2f7829f8f21f3c355a1cc65b02532db3c',
      flowChart:
        'bdc5b78d9ed90162ed687a5ce5e6e32d52e2c702845450e22f5647761fd93974',
      complete:
        '06a391aa8e06c7dab82897187cd447ff5bd38ea5694f051e24ba91fdff68345f',
      addChangeDelete:
        '366ce104ba14f8735f3e5102aec0cb3f84de4afdddc1593cda9ed5a2589070a4',
      queuePanel:
        'bd99011ed42941f55c83dbea6ffaa835b6241f8557d4c6a28c26c3a66c39c890',
      queueTable:
        '346716944dd93d0fefde1fe7476e98d9200fda203ff9202cadf0f7ba29062311',
      maintainDrop:
        'd8b6c3880fa573b58ea497e27fc0aafe068b30ebd486777ad1d40f32323a1c18',
      gradeDialog:
        '22c18a0ffae4d21b95d7ba3701d0a11d1b0dd26f181983e1e648bce3223b7ed9',
      periodCheck:
        '7b6a59abf5190e740b5752ff9befa73231b4d54b02bf881bba331af2f3bc88b6',
      client:
        '2a2f07630294a6c37d63957580daba1789bc5748b3c57c5924fbcd157d578d36',
      writes:
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      store: '8d65ab75fa74e901e1bba1cce3f3ee07065d1f1bfcfeec1f274514b0fcb7c61d',
      setup: '5d3cd24bc5d981ceabb6e5b5c0f7e9690b6b74b16f6313df0e0d15717f854cc3',
      labels:
        'af91932a900cf0469ca51d03340ba4950ff28930c6a8d6393b1789b81124279c',
    },
  },
};
