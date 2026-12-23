'use client';

import { useMemo, useRef, useState } from 'react';
import { Exercise } from '@/types/workout';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiError } from '@/hooks/useApiError';
import { useCsrfToken } from '@/hooks/useCsrfToken';
import { extractApiError } from '@/lib/errors';
import { ROUTINE_CSV_HEADER, ROUTINE_PROMPT_FOR_CLAUDE, RoutineRowError, parseRoutineCsv, prescriptionText } from '@/lib/routine-import';
import { BottomSheet, Button, Icon, Label, Textarea } from './ui';

export interface RoutineImportResult {
  routines: number;
  createdExercises: number;
  updatedExercises: number;
}

interface RoutineImportSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** The user's exercise library, to show which exercises are new or get marked timed / per side. */
  availableExercises: Exercise[];
  onImported: (result: RoutineImportResult) => void;
}

/** Import routines: paste CSV (e.g. from Claude) or pick a .csv file, check the preview, save. */
export const RoutineImportSheet = ({ isOpen, onClose, availableExercises, onImported }: RoutineImportSheetProps) => {
  const { t, tPlural } = useLanguage();
  const { handleError } = useApiError();
  const { getToken } = useCsrfToken();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const parsed = useMemo(() => (text.trim() ? parseRoutineCsv(text) : null), [text]);
  const routines = parsed?.routines ?? [];
  const exerciseCount = routines.reduce((sum, routine) => sum + routine.exercises.length, 0);
  const libraryByName = useMemo(
    () => new Map(availableExercises.map((ex) => [ex.name.trim().toLowerCase(), ex])),
    [availableExercises],
  );

  const close = () => {
    setText('');
    setCopied(false);
    onClose();
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(ROUTINE_PROMPT_FOR_CLAUDE);
      setCopied(true);
    } catch {
      handleError(new Error('Clipboard unavailable'), t('plans.copyFailed') || 'Could not copy — select the text below instead');
    }
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setText(await file.text());
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const save = async () => {
    if (routines.length === 0) return;
    setIsSaving(true);
    try {
      const csrfToken = await getToken();
      const response = await fetch('/api/routines/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
        credentials: 'include',
        body: JSON.stringify({ routines }),
      });
      if (!response.ok) throw await extractApiError(response);
      const result: RoutineImportResult = await response.json();
      setText('');
      setCopied(false);
      onImported(result);
    } catch (error) {
      handleError(error, t('routines.import.failed') || 'Failed to import routines');
    } finally {
      setIsSaving(false);
    }
  };

  const errorText = (error: RoutineRowError) => {
    const reason = t(`routines.import.errors.${error.reason}`);
    return error.row > 0 ? t('plans.errors.row', { row: error.row, reason }) : reason;
  };

  // "new" for exercises not in the library; "timed" / "per side" when the import turns that on for an existing one
  const exerciseBadges = (name: string, timed: boolean, perSide: boolean) => {
    const existing = libraryByName.get(name.trim().toLowerCase());
    if (!existing) return [t('routines.import.newExercise') || 'new'];
    return [
      timed && !existing.isTimed && `→ ${t('exercises.timed') || 'timed'}`,
      perSide && !existing.perSide && `→ ${t('routines.form.perSide') || 'per side'}`,
    ].filter((badge): badge is string => Boolean(badge));
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={close}
      title={t('routines.import.title') || 'Import routines'}
      closeLabel={t('common.close') || 'Close'}
      footer={
        <Button variant="accent" size="lg" className="w-full" onClick={save} disabled={routines.length === 0} isLoading={isSaving}>
          <Icon name="download" />
          {routines.length > 0
            ? tPlural('routines.import.importCount', routines.length)
            : t('plans.import') || 'Import'}
        </Button>
      }
    >
      <div className="space-y-5">
        {/* 1. Ask Claude (or write it in a spreadsheet) */}
        <div className="space-y-2">
          <p className="text-sm text-uc-text">
            {t('routines.import.step1') || 'Write the routine in a spreadsheet, or ask Claude for it with these instructions, so it comes in the format the app reads:'}
          </p>
          <Button variant="tonal" onClick={copyPrompt}>
            <Icon name={copied ? 'success' : 'duplicate'} />
            {copied ? t('plans.copied') || 'Copied' : t('plans.copyPrompt') || 'Copy instructions for Claude'}
          </Button>
          <details className="text-[13px] text-uc-text-muted">
            <summary className="min-h-11 cursor-pointer content-center font-bold">{t('plans.showFormat') || 'Show the format'}</summary>
            <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-xl bg-uc-elevated p-3 text-xs text-uc-text">
              {ROUTINE_PROMPT_FOR_CLAUDE}
            </pre>
          </details>
        </div>

        {/* 2. Paste or pick a file */}
        <div>
          <Label htmlFor="routine-import-text">{t('routines.import.step2') || 'Paste the CSV'}</Label>
          <Textarea
            id="routine-import-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`${ROUTINE_CSV_HEADER}\nKnee A,Wall sit,3,,60,,,\nKnee A,Bulgarian split squat,3,8-10,,yes,2,`}
            rows={6}
            spellCheck={false}
            className="font-mono text-xs"
          />
          <div className="mt-2 flex items-center gap-2">
            <Button variant="ghost" onClick={() => fileInputRef.current?.click()}>
              <Icon name="note" />
              {t('plans.chooseFile') || 'Or choose a .csv file'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv,text/plain"
              className="hidden"
              onChange={(e) => readFile(e.target.files?.[0])}
            />
          </div>
        </div>

        {/* 3. Preview */}
        {parsed && (
          <div className="space-y-3">
            {parsed.errors.length > 0 && (
              <div className="space-y-1 rounded-xl bg-uc-warning-bg p-3 text-[13px] text-uc-text">
                {parsed.errors.map((error, i) => (
                  <p key={i} className="flex gap-2">
                    <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-uc-warning" />
                    {errorText(error)}
                  </p>
                ))}
                {routines.length > 0 && (
                  <p className="pl-6 text-uc-text-muted">{t('plans.errorsSkipped') || 'Rows with problems are skipped.'}</p>
                )}
              </div>
            )}
            {routines.length > 0 && (
              <p className="text-[13px] font-semibold text-uc-text-muted uc-num">
                {tPlural('routines.import.summary', exerciseCount, { routines: routines.length })}
              </p>
            )}
            {routines.map((routine) => (
              <div key={routine.name} className="rounded-xl border border-uc-border">
                <p className="border-b border-uc-border px-3 py-2 text-sm font-extrabold text-uc-text">{routine.name}</p>
                <ul className="divide-y divide-uc-border">
                  {routine.exercises.map((ex) => (
                    <li key={ex.name} className="px-3 py-2">
                      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                        <span className="font-bold text-uc-text">{ex.name}</span>
                        <span className="font-semibold text-uc-text-muted uc-num">
                          {prescriptionText(ex, { perSide: ex.perSide, perSideLabel: t('routines.form.perSideShort') || '/ side' })}
                        </span>
                        {exerciseBadges(ex.name, ex.seconds !== null, ex.perSide).map((badge) => (
                          <span key={badge} className="rounded-md bg-uc-elevated px-1.5 text-xs font-bold text-uc-text">{badge}</span>
                        ))}
                      </p>
                      {ex.notes && <p className="line-clamp-2 text-[13px] text-uc-text-muted">{ex.notes}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
