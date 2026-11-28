// Binds the plan store to storage. On mount it hydrates the saved plans, then
// autosaves the whole plan list on any change with a short debounce, and flushes a
// pending save on unmount so a last moment change is not lost. A quarantined or refused
// load is surfaced through the storage issue store for the card to render. The
// subscription attaches only after hydration, so a hydrated value is not written
// straight back. Every settled read, hydrated, refused, or failed, marks the plan store
// loaded.
//
// The autosave state goes to the autosave store for the header indicator: saving from
// the first change until the latest save settles, then saved or failed. A failed save
// hands one line to the status announcer, the panel's one status region, while the
// indicator's strip under the header shows the failure and offers the retry. There is no
// toast as well: the strip already says the same thing, and a toast at the panel foot
// would sit over the plan status row. Later failures stay quiet until a save succeeds or
// the student retries, so a run of failing autosaves never repeats the line. A
// successful save raises nothing. The announcer mounts with the panel, so a save that
// fails while the overlay is closed is not spoken; the strip still shows it on reopen.
//
// A stale tab refusal is not a failed save: another build of the web app owns the plans,
// so every later save would be refused as well. Autosave then turns off with no failure
// line and no retry, and the tab's reload notice is the one thing the student sees. A
// read refused that way, which only a boot over a database a newer build upgraded meets,
// shows the refused card as a newer schema does, since the stored plans belong to a
// newer build than this one.

import { useEffect } from 'react';
import { CURRENT_SCHEMA_VERSION } from '@/lib/storage/keys';
import { StaleTabRefusal } from '@/lib/storage/storageFailure';
import type { PlanRepository, StorageAdapter } from '@/lib/storage/repo';
import { createTranslator } from '@/lib/i18n/t';
import { statusStore } from '@/features/shell/statusStore';
import { uiStore } from '@/features/shell/uiStore';
import { autosaveStore } from './autosaveStore';
import { planStore } from './planStore';
import { storageIssueStore } from './storageIssueStore';

const AUTOSAVE_DEBOUNCE_MS = 300;

export interface PlanPersistenceDeps {
  repo: PlanRepository;
  adapter: StorageAdapter;
}

export function usePlanPersistence({
  repo,
  adapter,
}: PlanPersistenceDeps): void {
  useEffect(() => {
    let cancelled = false;
    // Read through a function so the flag is not narrowed to a literal after the
    // first guard, which would flag the later guards as always false.
    const isCancelled = () => cancelled;
    let unsubscribe: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The latest save started, so an older save that settles late does not overwrite
    // the state of a newer one.
    let latest = 0;
    let announceFailure = true;

    const settle = (run: number, saved: boolean): void => {
      // A newer save, started or still debounced, owns the state from here.
      if (isCancelled() || run !== latest || timer !== undefined) return;
      if (saved) {
        announceFailure = true;
        autosaveStore.getState().setStatus('saved');
        return;
      }
      autosaveStore.getState().setStatus('failed');
      if (announceFailure) {
        announceFailure = false;
        const t = createTranslator(uiStore.getState().language);
        statusStore.getState().say(t('save.failedNotice'));
      }
    };

    const stop = (): void => {
      if (isCancelled()) return;
      unsubscribe?.();
      unsubscribe = undefined;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      autosaveStore.getState().detach();
    };

    const save = (): void => {
      latest += 1;
      const run = latest;
      void repo
        .save({
          schemaVersion: CURRENT_SCHEMA_VERSION,
          plans: planStore.getState().plans,
          activePlanId: planStore.getState().activePlanId,
        })
        .then(
          (result) => {
            settle(run, result.ok);
          },
          (error: unknown) => {
            if (error instanceof StaleTabRefusal) {
              stop();
              return;
            }
            settle(run, false);
          },
        );
    };

    // A retry the student asks for is announced again when it fails, so pressing it
    // never meets silence.
    const retry = (): void => {
      if (isCancelled()) return;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      announceFailure = true;
      autosaveStore.getState().setStatus('saving');
      save();
    };

    const subscribe = (): void => {
      if (isCancelled() || unsubscribe !== undefined) return;
      autosaveStore.getState().attach(retry);
      unsubscribe = planStore.subscribe((state, previous) => {
        // Switching plans saves too, so a reload reopens the plan last switched to.
        if (
          state.plans !== previous.plans ||
          state.activePlanId !== previous.activePlanId
        ) {
          if (timer !== undefined) clearTimeout(timer);
          autosaveStore.getState().setStatus('saving');
          timer = setTimeout(() => {
            timer = undefined;
            save();
          }, AUTOSAVE_DEBOUNCE_MS);
        }
      });
    };

    void repo.load().then(
      (outcome) => {
        if (isCancelled()) return;
        if (outcome.status === 'refused') {
          // A newer schema is left untouched: do not hydrate and do not autosave, so a
          // later edit cannot overwrite the newer data the refusal exists to preserve.
          storageIssueStore
            .getState()
            .setIssue({ kind: 'refused', reason: outcome.reason });
          planStore.getState().markLoaded();
          return;
        }
        planStore
          .getState()
          .hydrate(outcome.root.plans, outcome.root.activePlanId);
        // Attach the autosave before the quarantine blob read, so a failed read cannot
        // leave persistence silently disabled.
        subscribe();
        if (outcome.status === 'quarantined') {
          void adapter.get(outcome.quarantineKey).then(
            (blob) => {
              if (isCancelled()) return;
              storageIssueStore.getState().setIssue({
                kind: 'quarantined',
                data: JSON.stringify(blob, null, 2),
              });
            },
            () => {
              if (isCancelled()) return;
              // The data is set aside on disk; the card just cannot offer its export.
              storageIssueStore
                .getState()
                .setIssue({ kind: 'quarantined', data: '' });
            },
          );
        }
      },
      (error: unknown) => {
        // The read failed, likely a transient storage error. Enable best effort saving
        // for this session rather than silently dropping every later edit, unless the
        // store refused as a stale tab, where no save could run.
        if (isCancelled()) return;
        planStore.getState().markLoaded();
        if (error instanceof StaleTabRefusal) {
          storageIssueStore
            .getState()
            .setIssue({ kind: 'refused', reason: error.message });
          return;
        }
        subscribe();
      },
    );

    return () => {
      cancelled = true;
      unsubscribe?.();
      if (timer !== undefined) {
        clearTimeout(timer);
        save();
      }
      autosaveStore.getState().detach();
    };
  }, [repo, adapter]);
}
