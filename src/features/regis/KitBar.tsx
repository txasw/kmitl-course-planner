// The helper card's bar for a plan with nothing prepared (ADR-0076). It says so once, on
// one line, and on the pre registration and regular registration pages it offers to
// prepare right there, since a student who reaches either page without preparing has
// nowhere else to go: Prepare data starts the same kit pipeline the planner's prepare
// card runs, one subject at a time with a pause and no retry, through the background
// gateway. While it reads, the line shows its progress and Cancel; a failed read says so
// and offers the press again, which is the student's own, never a retry KCP makes. For a
// plan the helper shows without having read the page term, and on the registered summary
// where nothing reads a kit, the bar only says that nothing is prepared. Data past the age
// limit is no fresh kit, so the same bar says it is older than 7 days and offers to
// prepare again where a press is offered, or names the course search page where none is;
// the checklist still shows the student's choices from it as older data, and fill never
// reads it. While another plan prepares, the press is held, with the reason on hover and,
// on a touch screen, in the error toast a press shows.

import { useStore } from 'zustand';
import { ClipboardList, LoaderCircle } from 'lucide-react';
import { fillTemplate } from '@/lib/i18n/template';
import type { Translate } from '@/lib/i18n/t';
import { canPrepareInHelper } from '@/lib/regis/helperBar';
import { FOCUS_OUTLINE, FOCUS_RING } from '@/lib/ui/focus';
import { Tooltip } from '@/components/Tooltip';
import { COARSE_POINTER_QUERY } from '@/lib/ui/breakpoints';
import { useOptionalSearchDeps } from '@/features/search/SearchDepsContext';
import { toastStore } from '@/features/shell/toastStore';
import { useMediaQuery } from '@/features/shell/useMediaQuery';
import { cancelPrepare, startHelperPrepare } from './prepareController';
import { regisStore } from './regisStore';
import type { HelperModel } from './useHelperModel';

/** The id of the bar's words, which a blocked Add for me points at. */
export const KIT_TEXT_ID = 'kcp-regis-kit';

const BAR =
  'mx-1 mb-2 flex min-h-8 items-center gap-2 rounded-kcp-sm py-1 pr-1 pl-2 text-xs font-semibold max-sm:min-h-11 bg-surface-alt text-ink-soft';

const BAR_BUTTON =
  'inline-flex min-h-8 shrink-0 items-center rounded-kcp px-3 text-xs font-semibold max-sm:min-h-10';

export function KitBar({ model, t }: { model: HelperModel; t: Translate }) {
  const deps = useOptionalSearchDeps();
  const coarse = useMediaQuery(COARSE_POINTER_QUERY);
  const run = useStore(regisStore, (state) => state.run);
  const { plan } = model;
  const older = model.staleKit !== null;
  const press = t(older ? 'regis.prepareAgain' : 'regis.prepareInline');
  const ours = run.status !== 'idle' && run.planId === plan?.id;
  const running = ours && run.status === 'running' ? run : null;
  const failed = ours && run.status === 'failed';
  // One prepare runs at a time, so while another plan's reads, this bar's press waits.
  const elsewhere = !ours && run.status === 'running';
  const offered =
    deps !== null &&
    plan !== null &&
    canPrepareInHelper({
      route: model.route,
      confirmed: model.pick.kind === 'plan' && model.pick.confirmed,
      bar: model.bar,
      samePlan: true,
      registered: model.registered,
    });

  if (running !== null) {
    return (
      <div className={BAR} data-kit-bar="preparing">
        <LoaderCircle
          size={16}
          aria-hidden
          className="shrink-0 motion-safe:animate-spin"
        />
        <span id={KIT_TEXT_ID} className="min-w-0 flex-1 text-left">
          {fillTemplate(t('regis.preparing'), {
            done: running.done,
            total: running.total,
          })}
        </span>
        <button
          type="button"
          onClick={cancelPrepare}
          className={`${BAR_BUTTON} border border-border bg-surface text-ink hover:bg-surface-alt ${FOCUS_RING}`}
        >
          {t('action.cancel')}
        </button>
      </div>
    );
  }
  return (
    <div
      className={BAR}
      data-kit-bar={failed ? 'failed' : older ? 'stale' : 'none'}
    >
      <ClipboardList size={16} aria-hidden className="shrink-0" />
      <span id={KIT_TEXT_ID} className="min-w-0 flex-1 text-left">
        {t(
          failed
            ? 'regis.prepareFailedShort'
            : older
              ? offered
                ? 'regis.kitStale'
                : 'regis.kitStaleSearch'
              : 'regis.noKitShort',
        )}
      </span>
      {offered && elsewhere ? (
        <Tooltip label={t('regis.preparingOther')} disabled={coarse}>
          {(triggerProps, ref) => (
            <button
              ref={ref}
              {...triggerProps}
              type="button"
              aria-disabled="true"
              aria-label={`${press}, ${t('regis.preparingOther')}`}
              onClick={() => {
                toastStore.getState().show('error', t('regis.preparingOther'));
              }}
              className={`${BAR_BUTTON} cursor-not-allowed bg-surface text-ink-muted ring-1 ring-border ring-inset ${FOCUS_RING}`}
            >
              {press}
            </button>
          )}
        </Tooltip>
      ) : offered ? (
        <button
          type="button"
          onClick={(event) => {
            startHelperPrepare(event.nativeEvent, plan, deps.send, t);
          }}
          className={`${BAR_BUTTON} bg-primary-strong text-white hover:bg-primary-hover ${FOCUS_OUTLINE}`}
        >
          {press}
        </button>
      ) : null}
    </div>
  );
}
