'use client';

import { CALENDAR_KINDS, WORKOUT_KIND_LABEL_KEYS, WorkoutKind } from '@/types/workout';
import { useLanguage } from '@/contexts/LanguageContext';
import { Overline, WorkoutTypeChip } from '@/components/ui';

interface TrainingTypeFilterProps {
  selectedTypes: WorkoutKind[];
  onTypesChange: (types: WorkoutKind[]) => void;
}

export default function TrainingTypeFilter({ selectedTypes, onTypesChange }: TrainingTypeFilterProps) {
  const { t } = useLanguage();
  const handleTypeToggle = (type: WorkoutKind) => {
    if (selectedTypes.includes(type)) {
      onTypesChange(selectedTypes.filter(t => t !== type));
    } else {
      onTypesChange([...selectedTypes, type]);
    }
  };

  const handleSelectAll = () => {
    onTypesChange([...CALENDAR_KINDS]);
  };

  const handleSelectNone = () => {
    onTypesChange([]);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Overline>{t('calendar.filterByTrainingType')}</Overline>
        <div className="flex shrink-0">
          <button
            type="button"
            onClick={handleSelectAll}
            className="min-h-11 px-2 text-sm font-bold text-uc-primary hover:underline"
          >
            {t('calendar.filterAll')}
          </button>
          <button
            type="button"
            onClick={handleSelectNone}
            className="min-h-11 px-2 text-sm font-bold text-uc-primary hover:underline"
          >
            {t('calendar.filterNone')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {CALENDAR_KINDS.map(type => (
          <WorkoutTypeChip
            key={type}
            workoutType={type}
            selected={selectedTypes.includes(type)}
            onClick={() => handleTypeToggle(type)}
          >
            {t(`training.types.${WORKOUT_KIND_LABEL_KEYS[type]}`)}
          </WorkoutTypeChip>
        ))}
      </div>

      {selectedTypes.length === 0 && (
        <p className="text-[13px] text-uc-text-muted">
          {t('calendar.noTrainingTypesSelected')}
        </p>
      )}
    </div>
  );
}
