import type { TrainingVolume, WorkoutType } from './workout'

// A planned session (Plan row) as returned by /api/plans
export interface PlannedSession {
  id: string
  date: string // stored date (UTC midnight)
  title: string
  type: WorkoutType | null
  trainingVolume: TrainingVolume | null
  notes: string | null
  skippedAt: string | null // Marked as skipped; workouts logged from it still make it done
  skipReasons: SkipReason[] // Why it was skipped (one or more); empty when not skipped
  skipNote: string | null
  workouts: { id: string }[] // Workouts logged from this plan; non-empty = done
}

export const SKIP_REASONS = ['TIRED', 'PAIN', 'ILLNESS', 'NO_TIME', 'WEATHER', 'MOTIVATION', 'OTHER'] as const
export type SkipReason = (typeof SKIP_REASONS)[number]

/** done (a workout was logged from it), skipped (marked), missed (past, nothing done) or planned. */
export type PlanStatus = 'done' | 'skipped' | 'missed' | 'planned'
export const planStatus = (plan: Pick<PlannedSession, 'workouts' | 'skippedAt'>, isPast: boolean): PlanStatus =>
  plan.workouts.length > 0 ? 'done' : plan.skippedAt ? 'skipped' : isPast ? 'missed' : 'planned'
