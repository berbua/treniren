'use client';

import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { localDayNumber, storedDayNumber } from '@/lib/date-utils';
import { PlannedSession, PlanStatus, SkipReason, planStatus } from '@/types/plan';

interface StatsPlanAdherenceProps {
  start: Date;
  end: Date;
  /** Section card from Statistics (title + body). */
  renderSection: (title: ReactNode, subtitle: ReactNode, body: ReactNode) => ReactNode;
}

const TOP_REASONS = 3;

/**
 * Planned sessions in the stats range up to today: done / skipped / not marked, and the most common skip reasons.
 * Renders nothing for someone who has never planned or skipped a session.
 */
export const StatsPlanAdherence = ({ start, end, renderSection }: StatsPlanAdherenceProps) => {
  const { t } = useLanguage();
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
    const reasons = new Map<SkipReason, number>();
    plans.forEach(plan => {
      const day = storedDayNumber(plan.date);
      if (day < first || day > last) return;
      const status = planStatus(plan, day < today);
      if (status === 'planned') return; // today's, not done yet
      counts[status] += 1;
      if (status === 'skipped' && plan.skipReason) reasons.set(plan.skipReason, (reasons.get(plan.skipReason) ?? 0) + 1);
    });
    const topReasons = Array.from(reasons.entries()).sort((a, b) => b[1] - a[1]).slice(0, TOP_REASONS);
    return { counts, total: counts.done + counts.skipped + counts.missed, topReasons };
  }, [plans, start, end]);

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

  return renderSection(t('plans.adherenceTitle'), t('plans.adherenceSubtitle'), body);
};
