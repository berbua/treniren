'use client';

import { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiError } from '@/hooks/useApiError';
import { useCsrfToken } from '@/hooks/useCsrfToken';
import { extractApiError } from '@/lib/errors';
import { PlannedSession, SKIP_REASONS, SkipReason } from '@/types/plan';
import { WORKOUT_KIND_LABEL_KEYS, WorkoutType } from '@/types/workout';
import { BottomSheet, Button, ChoiceChip, FieldError, Label, Textarea, WorkoutTypeChip } from './ui';

// Types a skipped session can have (plans keep one bouldering type; where isn't asked here)
const SKIPPABLE_TYPES: WorkoutType[] = [
  'BOULDERING', 'LEAD_ARTIFICIAL', 'LEAD_ROCK', 'CIRCUITS', 'GYM', 'FINGERBOARD', 'MENTAL_PRACTICE', 'OTHER_SPORT',
];

interface SkipSessionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Skipping this planned session; without it a new skipped session is added on `date`. */
  plan?: PlannedSession | null;
  /** YYYY-MM-DD, for a new skipped session. */
  date?: string;
  onSaved: () => void;
}

/**
 * Mark a planned session as skipped, or add a session that was skipped without being planned in the app:
 * one or more reasons (at least one) and an optional note.
 */
export const SkipSessionSheet = ({ isOpen, onClose, plan, date, onSaved }: SkipSessionSheetProps) => {
  const { t } = useLanguage();
  const { handleError } = useApiError();
  const { getToken } = useCsrfToken();
  const [type, setType] = useState<WorkoutType | null>(null);
  const [reasons, setReasons] = useState<SkipReason[]>([]);
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isNew = !plan;

  // Fresh form each time it opens
  useEffect(() => {
    if (!isOpen) return;
    setType(null);
    setReasons([]);
    setNote('');
    setShowErrors(false);
  }, [isOpen]);

  const save = async () => {
    if (reasons.length === 0 || (isNew && (!type || !date))) {
      setShowErrors(true);
      return;
    }
    setIsSaving(true);
    try {
      const csrfToken = await getToken();
      const skip = { skipReasons: reasons, skipNote: note.trim() || null };
      const response = plan
        ? await fetch(`/api/plans/${plan.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
            credentials: 'include',
            body: JSON.stringify(skip),
          })
        : await fetch('/api/plans', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
            credentials: 'include',
            body: JSON.stringify({ plans: [{ date, type, title: '', ...skip }] }),
          });
      if (!response.ok) throw await extractApiError(response);
      onSaved();
    } catch (error) {
      handleError(error, 'Failed to save skipped session');
    } finally {
      setIsSaving(false);
    }
  };

  const planLabel = plan
    ? plan.title || (plan.type ? t(`training.types.${WORKOUT_KIND_LABEL_KEYS[plan.type]}`) : t('plans.planned'))
    : '';

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={isNew ? t('plans.addSkippedTitle') : t('plans.skipTitle')}
      closeLabel={t('common.close')}
      footer={
        <Button variant="primary" size="lg" className="w-full" onClick={save} isLoading={isSaving}>
          {t('plans.skipSave')}
        </Button>
      }
    >
      <div className="space-y-5">
        {plan && <p className="text-[15px] font-bold text-uc-text">{planLabel}</p>}

        {isNew && (
          <div role="group" aria-labelledby="skip-type">
            <Label id="skip-type">{t('workouts.workoutTypeLabel') || 'Workout Type'} *</Label>
            <div className="flex flex-wrap gap-2">
              {SKIPPABLE_TYPES.map(value => (
                <WorkoutTypeChip key={value} workoutType={value} selected={type === value} onClick={() => setType(value)}>
                  {t(`training.types.${WORKOUT_KIND_LABEL_KEYS[value]}`)}
                </WorkoutTypeChip>
              ))}
            </div>
            <FieldError>{showErrors && !type ? t('plans.typeRequired') : undefined}</FieldError>
          </div>
        )}

        <div role="group" aria-labelledby="skip-reason">
          <Label id="skip-reason">{t('plans.skipReason')} *</Label>
          <p className="-mt-1 mb-2 text-[13px] text-uc-text-muted">{t('plans.skipReasonHint')}</p>
          <div className="flex flex-wrap gap-2">
            {SKIP_REASONS.map(value => {
              const selected = reasons.includes(value);
              return (
                <ChoiceChip
                  key={value}
                  selected={selected}
                  onClick={() => setReasons(current => (selected ? current.filter(r => r !== value) : [...current, value]))}
                >
                  {t(`plans.skipReasons.${value}`)}
                </ChoiceChip>
              );
            })}
          </div>
          <FieldError>{showErrors && reasons.length === 0 ? t('plans.reasonRequired') : undefined}</FieldError>
        </div>

        <div>
          <Label htmlFor="skip-note">{t('plans.skipNote')}</Label>
          <Textarea
            id="skip-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('plans.skipNotePlaceholder')}
            rows={2}
            maxLength={2000}
          />
        </div>
      </div>
    </BottomSheet>
  );
};
