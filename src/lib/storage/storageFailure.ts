// The rejection a storage adapter raises when it cannot do what was asked. The
// adapter contract is promise based, so a failure has to travel as a rejection; it
// carries the tagged StorageError of the shared taxonomy, so a caller that catches
// it can report the failure the same way as any other storage error.

import { storageError, type StorageError } from '../utils/result';

export class StorageFailure extends Error {
  readonly detail: StorageError;

  constructor(message: string) {
    super(message);
    this.name = 'StorageFailure';
    this.detail = storageError(message);
  }
}

/**
 * The refusal a web tab meets once another build of the app owns the store. It is
 * a StorageFailure, so a caller that only knows storage failures still reports it,
 * and its own class, so the plan autosave can tell it from a failed save and stop
 * rather than offer a retry that cannot succeed; the tab's reload notice is then
 * the one thing the student sees.
 */
export class StaleTabRefusal extends StorageFailure {
  constructor(message: string) {
    super(message);
    this.name = 'StaleTabRefusal';
  }
}
