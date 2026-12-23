// Routine import: a CSV (pasted or uploaded) with one exercise per row; several routines can share a file.
//
//   routine,exercise,sets,reps,seconds,per_side,rir,notes
//   Knee A,Spanish squat,5,,45,,,isometric
//   Knee A,Bulgarian split squat,3,8-10,,yes,2,
//
// Columns are matched by header name (any order, English or Polish); routine and exercise are required.
// reps: a number or a range ("8-10"); seconds instead of reps make the exercise timed; per_side: yes / tak / 1 / x.

import { readCsv } from './csv'

export interface RoutineImportExercise {
  name: string
  category: string | null
  sets: number | null
  repsMin: number | null
  repsMax: number | null
  seconds: number | null // Set = a timed exercise
  perSide: boolean
  rir: number | null
  notes: string | null
}

export interface RoutineImport {
  name: string
  exercises: RoutineImportExercise[]
}

export interface RoutineRowError {
  row: number // 1 = first exercise row under the header; 0 = the file / header
  reason: 'empty' | 'header' | 'routine' | 'exercise' | 'sets' | 'reps' | 'seconds' | 'repsAndSeconds' | 'rir' | 'duplicate' | 'tooMany'
}

export const MAX_ROUTINE_ROWS = 200

// Header names, English and Polish (lowercase, spaces and dashes as _, without Polish letters)
const COLUMNS = {
  routine: ['routine', 'rutyna', 'routine_name'],
  exercise: ['exercise', 'cwiczenie', 'exercise_name', 'name'],
  sets: ['sets', 'serie'],
  reps: ['reps', 'powtorzenia', 'rep_range'],
  seconds: ['seconds', 'sec', 'time', 'time_s', 'sekundy', 'czas'],
  perSide: ['per_side', 'perside', 'side', 'na_strone', 'unilateral'],
  rir: ['rir'],
  notes: ['notes', 'note', 'notatki', 'notatka'],
  category: ['category', 'kategoria'],
} as const

const normalizeHeader = (value: string) =>
  value.trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l')
    .replace(/[\s-]+/g, '_')

const YES = ['yes', 'y', 'tak', 't', '1', 'x', 'true']

/** Whole number in [min, max]; null when empty; undefined when it isn't one. */
const parseNumber = (value: string, min: number, max: number): number | null | undefined => {
  const text = value.trim().replace(/\s*s$/i, '') // "45s" / "45 s" for seconds
  if (text === '') return null
  if (!/^\d+$/.test(text)) return undefined
  const number = parseInt(text, 10)
  return number >= min && number <= max ? number : undefined
}

/** "8" → 8–8 shown as 8; "8-10" / "8–10" → 8–10; empty → nulls; undefined when invalid. */
const parseReps = (value: string): { min: number | null; max: number | null } | undefined => {
  const text = value.trim()
  if (text === '') return { min: null, max: null }
  const match = text.match(/^(\d+)\s*(?:[-–—]\s*(\d+))?$/)
  if (!match) return undefined
  const min = parseInt(match[1], 10)
  const max = match[2] ? parseInt(match[2], 10) : null
  if (min < 1 || min > 1000 || (max !== null && (max < min || max > 1000))) return undefined
  return { min, max }
}

/** Parses pasted or uploaded routine CSV. Code fences (```csv … ```) around it are ignored. */
export const parseRoutineCsv = (input: string): { routines: RoutineImport[]; errors: RoutineRowError[] } => {
  const errors: RoutineRowError[] = []
  const rows = readCsv(input)
  if (rows.length === 0) return { routines: [], errors: [{ row: 0, reason: 'empty' }] }

  const header = rows[0].map(normalizeHeader)
  const column = (names: readonly string[]) => header.findIndex(name => names.includes(name))
  const cols = Object.fromEntries(Object.entries(COLUMNS).map(([key, names]) => [key, column(names)])) as Record<keyof typeof COLUMNS, number>
  if (cols.routine === -1 || cols.exercise === -1) {
    return { routines: [], errors: [{ row: 0, reason: 'header' }] }
  }

  const routines: RoutineImport[] = []
  let rowCount = 0
  rows.slice(1).forEach((fields, index) => {
    const row = index + 1
    const get = (col: number) => (col === -1 ? '' : (fields[col] ?? '').trim())
    const routineName = get(cols.routine).slice(0, 200)
    const name = get(cols.exercise).slice(0, 200)
    const sets = parseNumber(get(cols.sets), 1, 50)
    const reps = parseReps(get(cols.reps))
    const seconds = parseNumber(get(cols.seconds), 1, 36000)
    const rir = parseNumber(get(cols.rir), 0, 10)

    if (!routineName) return errors.push({ row, reason: 'routine' })
    if (!name) return errors.push({ row, reason: 'exercise' })
    if (sets === undefined) return errors.push({ row, reason: 'sets' })
    if (reps === undefined) return errors.push({ row, reason: 'reps' })
    if (seconds === undefined) return errors.push({ row, reason: 'seconds' })
    if (seconds !== null && reps.min !== null) return errors.push({ row, reason: 'repsAndSeconds' })
    if (rir === undefined) return errors.push({ row, reason: 'rir' })

    let routine = routines.find(r => r.name.toLowerCase() === routineName.toLowerCase())
    if (!routine) {
      routine = { name: routineName, exercises: [] }
      routines.push(routine)
    }
    // A routine holds each exercise once
    if (routine.exercises.some(ex => ex.name.toLowerCase() === name.toLowerCase())) {
      return errors.push({ row, reason: 'duplicate' })
    }
    if (++rowCount > MAX_ROUTINE_ROWS) {
      if (rowCount === MAX_ROUTINE_ROWS + 1) errors.push({ row: 0, reason: 'tooMany' })
      return
    }
    routine.exercises.push({
      name,
      category: get(cols.category).slice(0, 100) || null,
      sets,
      repsMin: reps.min,
      repsMax: reps.max,
      seconds,
      perSide: YES.includes(get(cols.perSide).toLowerCase()),
      rir,
      notes: get(cols.notes).slice(0, 1000) || null,
    })
  })
  return { routines: routines.filter(r => r.exercises.length > 0), errors }
}

export const ROUTINE_CSV_HEADER = 'routine,exercise,sets,reps,seconds,per_side,rir,notes'

/** Instructions to paste into a chat with Claude so the routine comes back in the import format. */
export const ROUTINE_PROMPT_FOR_CLAUDE = `Please give me the routine as CSV, in a code block, in exactly this format:

${ROUTINE_CSV_HEADER}
Knee A,Spanish squat,5,,45,,,isometric hold
Knee A,Bulgarian split squat,3,8-10,,yes,2,
Upper A,Bench press,5,5,,,2,"pause 1 s, controlled"

- routine: the routine's name; several routines can be in one file
- exercise: the exercise name, one row per exercise, in the order they're done
- sets: number of sets
- reps: a number or a range like 8-10; leave empty for timed exercises
- seconds: for timed exercises (wall sit, plank, isometric holds) instead of reps
- per_side: yes when reps or seconds are per side (single-leg or single-arm exercises), else empty
- rir: reps in reserve (0-5), or empty
- notes: optional; put the field in double quotes if it contains a comma
- no other text inside the code block`

/** "3 × 8–10" / "5 × 45 s", with "/ side" when per side (prescription summary for previews and lists). */
export const prescriptionText = (
  p: { sets?: number | null; repsMin?: number | null; repsMax?: number | null; seconds?: number | null; rir?: number | null },
  options: { perSide?: boolean; perSideLabel: string },
): string => {
  const amount = p.seconds
    ? `${p.seconds} s`
    : p.repsMin
      ? p.repsMax && p.repsMax !== p.repsMin ? `${p.repsMin}–${p.repsMax}` : `${p.repsMin}`
      : ''
  const main = [p.sets ? `${p.sets}` : '', amount].filter(Boolean).join(' × ')
  return [
    main && options.perSide && amount ? `${main} ${options.perSideLabel}` : main,
    p.rir !== null && p.rir !== undefined ? `RIR ${p.rir}` : '',
  ].filter(Boolean).join(' · ')
}
