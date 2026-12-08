'use client';

import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useCycle } from '@/contexts/CycleContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { CyclePhase, eventCyclePosition, getPhaseDayRange } from '@/lib/cycle-utils';
import { localDayNumber, storedDayNumber } from '@/lib/date-utils';
import { PlannedSession, PlanStatus, SkipReason, planStatus } from '@/types/plan';
import { Overline, phaseBandBg, phaseTranslationKey } from './ui';

interface StatsPlanAdherenceProps {
  start: Date;
  end: Date;
  /** Section card from Statistics (title + body). */
  renderSection: (title: ReactNode, subtitle: ReactNode, body: ReactNode) => ReactNode;
}

const TOP_REASONS = 3;
const PHASES: CyclePhase[] = ['menstrual', 'follicular', 'ovulation', 'early-luteal', 'late-luteal'];

/** Reasons sorted by how often they occur, most common first (a skip with two reasons counts for both). */
const countReasons = (plans: PlannedSession[]) => {
  const reasons = new Map<SkipReason, number>();
  plans.forEach(plan => {
    plan.skipReasons.forEach(reason => reasons.set(reason, (reasons.get(reason) ?? 0) + 1));
  });
  return Array.from(reasons.entries()).sort((a, b) => b[1] - a[1]);
};

/**
 * Planned sessions in the stats range up to today: done / skipped / not marked, and the most common skip reasons.
 * With cycle tracking, a second card shows skips by cycle phase (all history, like injuries: skips are rare).
 * Renders nothing for someone who has never planned or skipped a session.
 */
export const StatsPlanAdherence = ({ start, end, renderSection }: StatsPlanAdherenceProps) => {
  const { t } = useLanguage();
  const { cycleSettings, isCycleTrackingEnabled } = useCycle();
  const [plans, setPlans] = useState<PlannedSession[] | null>(null);

  useEffect(() => {
    fetch('/api/plans', { credentials: 'include' })
      .then(response => (response.ok ? response.json() : []))
      .then(setPlans)
      .catch(error => {
        console.error('Error loading plans for statistics:', error);
        setPlans([]);
      });
  }, []);

  const summary = useMemo(() => {
    if (!plans) return null;
    const today = localDayNumber();
    const first = localDayNumber(start);
    const last = Math.min(localDayNumber(end), today);
    const counts: Record<Exclude<PlanStatus, 'planned'>, number> = { done: 0, skipped: 0, missed: 0 };
    const skipped: PlannedSession[] = [];
    plans.forEach(plan => {
      const day = storedDayNumber(plan.date);
      if (day < first || day > last) return;
      const status = planStatus(plan, day < today);
      if (status === 'planned') return; // today's, not done yet
      counts[status] += 1;
      if (status === 'skipped') skipped.push(plan);
    });
    const topReasons = countReasons(skipped).slice(0, TOP_REASONS);
    return { counts, total: counts.done + counts.skipped + counts.missed, topReasons };
  }, [plans, start, end]);

  // Skips by the cycle phase of their date; a skipped plan that was logged after all counts as done, not here
  const byPhase = useMemo(() => {
    if (!plans || !isCycleTrackingEnabled || !cycleSettings) return null;
    const skipped = plans.filter(plan => plan.skippedAt && plan.workouts.length === 0);
    if (skipped.length === 0) return null;
    const groups = new Map<CyclePhase, PlannedSession[]>(PHASES.map(phase => [phase, []]));
    skipped.forEach(plan => groups.get(eventCyclePosition(cycleSettings, { date: plan.date }).phase)?.push(plan));
    const max = Math.max(...PHASES.map(phase => groups.get(phase)!.length));
    return PHASES.map(phase => ({
      phase,
      count: groups.get(phase)!.length,
      reasons: countReasons(groups.get(phase)!),
      isMost: groups.get(phase)!.length === max,
    }));
  }, [plans, isCycleTrackingEnabled, cycleSettings]);

  if (!plans || plans.length === 0 || !summary) return null;

  const { counts, total, topReasons } = summary;
  const tiles = [
    { key: 'done', value: counts.done, label: t('plans.done'), dot: 'bg-uc-success' },
    { key: 'skipped', value: counts.skipped, label: t('plans.skipped'), dot: 'bg-uc-text-muted' },
    { key: 'missed', value: counts.missed, label: t('plans.notMarked'), dot: 'bg-uc-warning' },
  ];

  const body = total === 0 ? (
    <p className="rounded-uc-card border border-dashed border-uc-border px-4 py-5 text-center text-sm text-uc-text-muted">
      {t('plans.noPlansInRange')}
    </p>
  ) : (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {tiles.map(tile => (
          <div key={tile.key} className="rounded-xl bg-uc-elevated p-3">
            <p className="text-[22px] font-extrabold text-uc-text uc-num">{tile.value}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-semibold text-uc-text-muted">
              <span aria-hidden className={`size-2 shrink-0 rounded-full ${tile.dot}`} />
              {tile.label}
            </p>
          </div>
        ))}
      </div>
      <div aria-hidden className="flex h-2 overflow-hidden rounded-uc-pill bg-uc-skeleton">
        {tiles.map(tile => (
          <div key={tile.key} className={tile.dot} style={{ width: `${(tile.value / total) * 100}%` }} />
        ))}
      </div>
      {topReasons.length > 0 && (
        <p className="text-[13px] font-semibold text-uc-text-muted">
          {t('plans.topSkipReasons')}:{' '}
          <span className="text-uc-text uc-num">
            {topReasons.map(([reason, count]) => `${t(`plans.skipReasons.${reason}`)} ${count}`).join(' · ')}
          </span>
        </p>
      )}
    </div>
  );

  const cycleLength = cycleSettings?.cycleLength || 28;
  const phaseName = (phase: CyclePhase) => t(`cycle.phases.${phaseTranslationKey[phase]}`);
  const phaseBody = byPhase && (
    <div>
      <Overline className="mb-2">{t('plans.skipsPerPhase')}</Overline>
      <div className="grid grid-cols-5 gap-1.5">
        {byPhase.map(({ phase, count, isMost }) => (
          <div
            key={phase}
            className={`flex flex-col items-center rounded-xl px-1 py-2.5 text-center ${phaseBandBg[phase]} ${
              isMost ? 'ring-2 ring-inset ring-uc-text-muted' : ''
            }`}
          >
            <span className="text-[22px] font-extrabold leading-7 text-uc-text uc-num">{count}</span>
            <span className="mt-1 text-[11px] font-bold leading-tight text-uc-text break-words hyphens-auto">{phaseName(phase)}</span>
            <span className="mt-0.5 text-[10px] font-semibold text-uc-text-muted uc-num">
              {t('stats.daysRange', { range: getPhaseDayRange(phase, cycleLength) })}
            </span>
          </div>
        ))}
      </div>
      <Overline className="mb-2 mt-5">{t('plans.skipReasonsPerPhase')}</Overline>
      <ul className="space-y-1.5">
        {byPhase.filter(({ count }) => count > 0).map(({ phase, reasons }) => (
          <li key={phase} className="text-[13px] text-uc-text-muted">
            <span className="font-bold text-uc-text">{phaseName(phase)}:</span>{' '}
            <span className="uc-num">{reasons.map(([reason, count]) => `${t(`plans.skipReasons.${reason}`)} ${count}`).join(' · ')}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <>
      {renderSection(t('plans.adherenceTitle'), t('plans.adherenceSubtitle'), body)}
      {phaseBody && renderSection(t('plans.skipsByPhase'), t('stats.allHistoryNote'), phaseBody)}
    </>
  );
};
