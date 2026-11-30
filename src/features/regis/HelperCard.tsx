// The registration helper card (ADR-0076, design C2): a compact white card that rises
// above the launcher at the bottom right, a labelled region that is never modal, so the
// page stays usable while it is open. Its header holds the count, which opens the list of
// every subject, and the more menu; under it sits at most one bar, for a page KCP cannot
// read, a page of another term, or a plan with nothing prepared; then the queue of
// subjects and the subject in focus. A page of a term the student has no plan for shows
// one empty state that offers to make that plan, and a plan with no subjects shows one
// that opens the planner; both keep the header's more menu, so the plan picker and Hide on
// this page stay in reach. Escape inside it collapses it to the
// launcher. On a phone a tap anywhere on the page collapses it too, so the keyboard or a
// host dialog is never hidden behind it (kept from commit 036227e), except while a fill run
// is active, which a collapse would stop.

import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useStore } from 'zustand';
import {
  CalendarClock,
  CalendarDays,
  ChevronsDownUp,
  ChevronsUpDown,
  EyeOff,
  ListChecks,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import type { Locale, Translate } from '@/lib/i18n/t';
import { fillTemplate } from '@/lib/i18n/template';
import { termText, type Term } from '@/lib/routing/academicTerms';
import { FOCUS_RING } from '@/lib/ui/focus';
import {
  BREAKPOINTS,
  COARSE_POINTER_QUERY,
  minWidthQuery,
} from '@/lib/ui/breakpoints';
import { LAUNCHER_ID } from '@/features/shell/Launcher';
import { switchOrCreatePlanForTerm } from '@/features/plans/switchPlanTerm';
import { commitThenFocus } from '@/features/shell/restoreFocus';
import { rootOf } from '@/features/shell/useFocusTrap';
import { uiStore } from '@/features/shell/uiStore';
import { useMediaQuery } from '@/features/shell/useMediaQuery';
import { HostCheckDetailGate } from './HostCheckDetailGate';
import { useTranslation } from '@/features/shell/useTranslation';
import { FocusSection, STALE_TEXT_ID } from './FocusSection';
import {
  CARD_ID,
  COUNT_ID,
  chooseCollapsed,
  helperStore,
  setCollapsed,
  setCurrent,
  setView,
} from './helperStore';
import { HelperMoreMenu } from './HelperMoreMenu';
import { KitBar } from './KitBar';
import { hostStore } from './host/hostStore';
import { QueueChips } from './QueueChips';
import { LIST_ID, QueueList } from './QueueList';
import type { HelperModel } from './useHelperModel';
import { useOutsidePress } from './useOutsidePress';

function collapse() {
  setCollapsed(true);
}

/** Collapse to the launcher, which then takes focus, so focus never falls to the page. */
function collapseFrom(node: HTMLElement) {
  const root = rootOf(node);
  commitThenFocus(
    () => {
      chooseCollapsed(true);
    },
    () => [root?.getElementById(LAUNCHER_ID)],
  );
}

// Escape inside the card leaves the list for the card, or collapses the card to the
// launcher. It listens on the card's root after React's own handlers, so a section menu or
// the more menu that takes the key first keeps the card as it is; the host page keeps its
// own Escape everywhere else.
function useEscapeInside(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = ref.current;
    const root = node === null ? null : rootOf(node);
    if (node === null || root === null) return undefined;
    const handleKeyDown = (event: Event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (!event.composedPath().includes(node)) return;
      if (helperStore.getState().view === 'list') {
        commitThenFocus(
          () => {
            setView('card');
          },
          () => [root.getElementById(COUNT_ID)],
        );
        return;
      }
      collapseFrom(node);
    };
    root.addEventListener('keydown', handleKeyDown);
    return () => {
      root.removeEventListener('keydown', handleKeyDown);
    };
  }, [ref]);
}

// One bar at a time under the header: a page KCP cannot read, a page of another term, or
// a plan with nothing prepared, which has its own bar that can prepare (KitBar). Only the
// first can offer Check again, and then the whole bar is that one press, its words
// included, so a tap on what the student reads is the Check again they meant. When no
// reading can help, on a host build KCP was not tested with or in a staff session, it is a
// plain bar that says so, with no control.
function Bar({ model, t }: { model: HelperModel; t: Translate }) {
  if (model.bar === null) return null;
  if (model.bar === 'kit') return <KitBar model={model} t={t} />;
  const [Icon, key, tone] =
    model.bar === 'stale'
      ? ([
          EyeOff,
          model.offReason === 'untestedBuild'
            ? 'regis.newHostBuild'
            : 'regis.unreadable',
          'bg-warn-soft text-warn',
        ] as const)
      : ([
          CalendarClock,
          'regis.state.termMismatch',
          'bg-warn-soft text-warn',
        ] as const);
  const bar = `mx-1 mb-2 flex min-h-8 items-center gap-2 rounded-kcp-sm pl-2 text-xs font-semibold max-sm:min-h-11 ${tone}`;
  const words = (
    <>
      <Icon size={16} aria-hidden className="shrink-0" />
      <span
        id={model.stale ? STALE_TEXT_ID : undefined}
        className="flex-1 text-left"
      >
        {t(key)}
      </span>
    </>
  );
  if (!model.stale || !model.recheckable) {
    return <div className={`${bar} py-1 pr-2`}>{words}</div>;
  }
  return (
    // The name is the bar's own words, the state and then Check again, with a space
    // between them so the name and the visible text read alike.
    <button
      type="button"
      onClick={() => {
        hostStore.getState().recheck();
      }}
      className={`${bar} w-[calc(100%-0.5rem)] hover:brightness-95 ${FOCUS_RING}`}
    >
      {words}{' '}
      <span className="inline-flex shrink-0 items-center gap-1 px-2">
        <span className="max-sm:sr-only">{t('regis.recheck')}</span>
        <RefreshCw size={16} aria-hidden />
      </span>
    </button>
  );
}

const EMPTY_ACTION = `inline-flex min-h-9 items-center gap-1.5 rounded-kcp bg-primary-strong px-3 text-sm font-semibold text-white hover:bg-primary-hover max-sm:min-h-11 ${FOCUS_RING}`;

// An empty state keeps the header row with the more menu alone at its end, so a student
// who picked a plan with no subjects can pick another, and Hide on this page and Check
// again stay where they are on every other state of the card.
function EmptyCard({
  model,
  t,
  children,
}: {
  model: HelperModel;
  t: Translate;
  children: ReactNode;
}) {
  return (
    <>
      <div className="flex min-h-10 shrink-0 items-center justify-end p-1">
        <HelperMoreMenu model={model} t={t} />
      </div>
      <div className="px-3 pb-3">{children}</div>
    </>
  );
}

// The page registers a term the student has no plan for. Its one action makes a plan of
// that term and opens the planner on it, on the student's own press, so the active plan
// changes only when they ask.
function NoPlanForTerm({ term, t }: { term: Term; t: Translate }) {
  const values = { term: termText(term) };
  return (
    <EmptyState
      icon={CalendarClock}
      title={fillTemplate(t('regis.noPlanForTerm'), values)}
      description={fillTemplate(t('regis.noPlanForTermBody'), values)}
      action={
        <button
          type="button"
          onClick={() => {
            switchOrCreatePlanForTerm(term);
            uiStore.getState().open();
          }}
          className={EMPTY_ACTION}
        >
          <CalendarDays size={16} aria-hidden />
          {fillTemplate(t('regis.createPlanForTerm'), values)}
        </button>
      }
    />
  );
}

// While the page term may still arrive, the card names no plan, so a reload never shows a
// plan of another term over a page still loading: one quiet row, with no subjects and no
// count, and the more menu so Hide on this page stays in reach.
function ReadingCard({ model, t }: { model: HelperModel; t: Translate }) {
  return (
    <EmptyCard model={model} t={t}>
      <p
        data-helper-reading
        className="flex items-center gap-2 text-sm text-ink-soft"
      >
        <LoaderCircle
          size={16}
          aria-hidden
          className="shrink-0 motion-safe:animate-spin"
        />
        <span>{t('regis.readingTerm')}</span>
      </p>
    </EmptyCard>
  );
}

// The term of a plan the helper shows without having read the page's own term, so it is
// never taken for the term of the page. KCP tried to read the term and could not, or it
// reads nothing on the page, on a host build it was not tested with for that page or in a
// staff session, and the words say which.
function UnconfirmedTerm({ model, t }: { model: HelperModel; t: Translate }) {
  const { pick } = model;
  if (pick.kind !== 'plan' || pick.confirmed) return null;
  const term = termText({ year: pick.plan.year, semester: pick.plan.semester });
  return (
    <span
      data-helper-plan-term
      className="mr-auto ml-1 inline-flex min-h-6 items-center rounded-full bg-warn-soft px-2 text-xs font-semibold text-warn"
    >
      <span aria-hidden>{fillTemplate(t('regis.planTerm'), { term })}</span>
      <span className="sr-only">
        {fillTemplate(
          t(
            model.offReason === 'untestedBuild' ||
              model.offReason === 'surrogate'
              ? 'regis.planTermNotRead'
              : 'regis.planTermUnread',
          ),
          { term },
        )}
      </span>
    </span>
  );
}

// The one line that hands the submit to the student once the page lists every planned
// subject (owner answer B1). It names the host's continue control by its label as text
// only: it points at nothing on the page, highlights nothing, and takes no focus. It
// names the registration the page sends, pre registration or regular registration.
function HandOffLine({
  route,
  t,
}: {
  route: HelperModel['route'];
  t: Translate;
}) {
  return (
    <p
      data-helper-handoff
      className="flex shrink-0 items-start gap-2 border-t border-border px-3 py-2 text-xs text-ink"
    >
      <ListChecks
        size={16}
        aria-hidden
        className="mt-px shrink-0 text-success"
      />
      <span className="min-w-0 flex-1">
        {t(
          route === 'registration'
            ? 'regis.handOff.registration'
            : 'regis.handOff',
        )}
      </span>
    </p>
  );
}

interface CardViewProps {
  model: HelperModel;
  coarse: boolean;
  locale: Locale;
  t: Translate;
  onPick: (subjectId: string) => void;
}

// The queue and the subject in focus scroll together on a short screen, while the header
// and the action row stay in view.
function CardView({ model, coarse, locale, t, onPick }: CardViewProps) {
  const { checklist, current } = model;
  const queue = (
    <QueueChips
      rows={checklist?.rows ?? []}
      statuses={model.statuses}
      currentId={current?.subjectId ?? null}
      stale={model.stale}
      coarse={coarse}
      locale={locale}
      t={t}
      onPick={onPick}
    />
  );
  return current === null ? (
    <div className="kcp-scroll min-h-0 flex-1 overflow-y-auto kcp-fade-in">
      {queue}
    </div>
  ) : (
    <FocusSection
      queue={queue}
      model={model}
      row={current}
      status={model.statuses[current.subjectId] ?? 'todo'}
      coarse={coarse}
      locale={locale}
      t={t}
    />
  );
}

export function HelperCard({ model }: { model: HelperModel }) {
  const { t, language } = useTranslation();
  const phone = !useMediaQuery(minWidthQuery(BREAKPOINTS.sm));
  const coarse = useMediaQuery(COARSE_POINTER_QUERY);
  const view = useStore(helperStore, (state) => state.view);
  const ref = useRef<HTMLElement>(null);
  // A tap outside KCP collapses the card on a phone, so the keyboard or a host dialog is
  // never hidden behind it. A scroll of the page is no tap, and while Add for me runs no
  // tap outside collapses it at all: collapsing ends the run, and a stray touch on the
  // page is no reason to stop. Stop and Escape remain the ways to stop; a press of the
  // launcher during a run hands focus to Stop rather than collapsing the card.
  const running = model.run.status === 'running';
  useOutsidePress(ref, phone && !running, collapse, true);
  const { checklist, current } = model;
  // The list shows no step progress and no Stop, so a run keeps the card view: a stray tap
  // on the count never leaves a run going with no Stop on screen.
  const list = view === 'list' && !running;
  const countLabel = t(model.sent ? 'regis.count.sent' : 'regis.short.added');
  const figure = `${String(model.done)}/${String(model.total)}`;

  const pick = (subjectId: string) => {
    setCurrent(subjectId);
  };
  // Leaving the list for a subject hands focus to that subject's chip.
  const backToCard = (subjectId: string) => {
    commitThenFocus(
      () => {
        setCurrent(subjectId);
        setView('card');
      },
      () => [
        ref.current?.querySelector<HTMLElement>('[data-status][aria-current]'),
      ],
    );
  };

  useEscapeInside(ref);

  return (
    <section
      ref={ref}
      id={CARD_ID}
      aria-label={t('regis.launcherEmpty')}
      lang={language}
      data-observer={model.observer}
      data-fill={model.run.status}
      className="kcp-regis-card z-host flex flex-col rounded-kcp border border-border bg-surface text-sm text-ink shadow-kcp"
    >
      {model.pick.kind === 'reading' ? (
        <ReadingCard model={model} t={t} />
      ) : model.pick.kind === 'noPlanForTerm' ? (
        <EmptyCard model={model} t={t}>
          <NoPlanForTerm term={model.pick.term} t={t} />
        </EmptyCard>
      ) : checklist === null || checklist.total === 0 ? (
        <EmptyCard model={model} t={t}>
          <EmptyState
            icon={CalendarDays}
            title={t('regis.noPlan')}
            description={t('regis.noPlanBody')}
            action={
              <button
                type="button"
                onClick={() => {
                  uiStore.getState().open();
                }}
                className={EMPTY_ACTION}
              >
                <CalendarDays size={16} aria-hidden />
                {t('regis.openPlanner')}
              </button>
            }
          />
        </EmptyCard>
      ) : (
        <>
          <div className="flex min-h-10 shrink-0 items-center justify-between p-1">
            <button
              type="button"
              id={COUNT_ID}
              aria-expanded={list}
              aria-controls={LIST_ID}
              aria-disabled={running || undefined}
              // The name keeps the visible count first and says what a press does.
              aria-label={`${countLabel} ${figure}, ${t(running ? 'regis.count.listAfterRun' : list ? 'regis.count.showCard' : 'regis.count.showList')}`}
              onClick={() => {
                if (!running) setView(list ? 'card' : 'list');
              }}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-kcp px-2 text-ink-soft max-sm:min-h-11 ${running ? 'cursor-default' : 'hover:bg-surface-alt hover:text-ink'} ${FOCUS_RING}`}
            >
              <span className="text-xs">{countLabel}</span>{' '}
              <span
                className={`text-base font-semibold tabular-nums ${model.stale ? 'text-ink-muted' : 'text-ink'}`}
              >
                {figure}
              </span>
              {running ? null : list ? (
                <ChevronsDownUp size={16} aria-hidden />
              ) : (
                <ChevronsUpDown size={16} aria-hidden />
              )}
            </button>
            <UnconfirmedTerm model={model} t={t} />
            <HelperMoreMenu model={model} t={t} />
          </div>
          <Bar model={model} t={t} />
          {model.offReason === 'untestedBuild' ? <HostCheckDetailGate /> : null}
          {list ? (
            <QueueList
              model={model}
              currentId={current?.subjectId ?? null}
              locale={language}
              t={t}
              onPick={backToCard}
            />
          ) : (
            <CardView
              model={model}
              coarse={coarse}
              locale={language}
              t={t}
              onPick={pick}
            />
          )}
          {model.handOff ? <HandOffLine route={model.route} t={t} /> : null}
        </>
      )}
    </section>
  );
}
