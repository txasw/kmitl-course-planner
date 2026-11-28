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
