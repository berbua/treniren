import { prisma } from '@/lib/prisma'

/**
 * Checks the exercises a routine links to: each id may appear only once (unique per routine in the DB)
 * and must be one of the user's own exercises. Returns an error message, or null when all are fine.
 */
export async function validateRoutineExercises(
  userId: string,
  exercises: { exerciseId: string }[] | undefined
): Promise<string | null> {
  if (!exercises || exercises.length === 0) return null

  const exerciseIds = exercises.map((e) => e.exerciseId)
  const uniqueIds = new Set(exerciseIds)
  if (uniqueIds.size !== exerciseIds.length) {
    return 'Each exercise can only be added to a routine once'
  }

  const ownedCount = await prisma.exercise.count({
    where: { id: { in: [...uniqueIds] }, userId },
  })
  if (ownedCount !== uniqueIds.size) {
    return 'One or more exercises not found or do not belong to user'
  }

  return null
}

/** Exercise fields returned with each routine exercise (what the routine screens and Load routine need). */
export const ROUTINE_EXERCISE_FIELDS = {
  id: true,
  name: true,
  category: true,
  defaultUnit: true,
  isTimed: true,
  perSide: true,
} as const

interface RoutineExerciseInput {
  exerciseId: string
  order?: number
  notes?: string | null
  sets?: number | null
  repsMin?: number | null
  repsMax?: number | null
  seconds?: number | null
  rir?: number | null
}

/** A routine exercise as stored: order and notes, plus its own prescription (empty = the variation's defaults). */
export const routineExerciseRow = (ex: RoutineExerciseInput, index: number) => ({
  exerciseId: ex.exerciseId,
  order: ex.order !== undefined ? ex.order : index,
  notes: ex.notes || null,
  sets: ex.sets ?? null,
  repsMin: ex.repsMin ?? null,
  repsMax: ex.repsMax ?? null,
  seconds: ex.seconds ?? null,
  rir: ex.rir ?? null,
})
