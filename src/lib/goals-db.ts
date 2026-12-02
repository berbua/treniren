// Server helpers for Strong Mind goals: maps database rows to the client shape and checks the one-level rule
import { Goal as GoalRow, Prisma } from '@prisma/client'
import { z } from 'zod'
import { Goal, TIMEFRAME_UNITS, isLongTerm } from '@/lib/strong-mind-goals'
import { toStoredDateString } from '@/lib/date-utils'

type Db = Prisma.TransactionClient

export const toGoalDto = (row: GoalRow): Goal => {
  const base = {
    id: row.id,
    parentGoalId: row.parentId,
    createdAt: row.createdAt.toISOString(),
    achievedAt: row.achievedAt,
  }
  return row.kind === 'PROCESS'
    ? {
        ...base,
        kind: 'process',
        goalDescription: row.description ?? '',
        timeframeValue: String(row.timeframeValue ?? 1),
        timeframeUnit: row.timeframeUnit ?? 'weeks',
        startDate: row.startDate ?? '',
      }
    : {
        ...base,
        kind: 'project',
        climbingType: row.climbingType ?? 'route',
        gradeSystem: row.gradeSystem ?? 'french',
        routeGrade: row.grade ?? '',
        routeName: row.name ?? '',
        sectorLocation: row.location ?? '',
      }
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const processFields = {
  goalDescription: z.string().trim().min(1).max(2000),
  timeframeValue: z.coerce.number().int().min(1).max(12),
  timeframeUnit: z.enum(TIMEFRAME_UNITS),
  startDate: day.or(z.literal('')),
}

const projectFields = {
  climbingType: z.enum(['route', 'boulder']),
  gradeSystem: z.string().max(20),
  routeGrade: z.string().min(1).max(20),
  routeName: z.string().trim().min(1).max(200),
  sectorLocation: z.string().trim().min(1).max(200),
}

const common = {
  parentGoalId: z.string().max(100).nullable().optional(),
  achievedAt: day.nullable().optional(),
}

export const GoalInputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('process'), ...processFields, ...common }),
  z.object({ kind: z.literal('project'), ...projectFields, ...common }),
])
export type GoalInput = z.infer<typeof GoalInputSchema>

export const goalInputToData = (input: GoalInput) => {
  const shared = {
    ...(input.parentGoalId !== undefined && { parentId: input.parentGoalId }),
    ...(input.achievedAt !== undefined && { achievedAt: input.achievedAt }),
  }
  return input.kind === 'process'
    ? {
        ...shared,
        kind: 'PROCESS' as const,
        description: input.goalDescription,
        timeframeValue: input.timeframeValue,
        timeframeUnit: input.timeframeUnit,
        startDate: input.startDate || null,
      }
    : {
        ...shared,
        kind: 'PROJECT' as const,
        climbingType: input.climbingType,
        gradeSystem: input.gradeSystem,
        grade: input.routeGrade,
        name: input.routeName,
        location: input.sectorLocation,
      }
}

export class GoalRuleError extends Error {
  constructor(public code: 'PARENT_NOT_FOUND' | 'PARENT_NOT_LONG_TERM' | 'LONG_TERM_CANNOT_BE_SUBGOAL') {
    super(code)
  }
}

// One level only: the parent must be the user's own long-term process goal, and a long-term goal can't be a subgoal
export const checkParent = async (db: Db, userId: string, input: GoalInput, goalId?: string) => {
  if (!input.parentGoalId) return
  if (input.kind === 'process' && isLongTerm(input.timeframeValue, input.timeframeUnit)) {
    throw new GoalRuleError('LONG_TERM_CANNOT_BE_SUBGOAL')
  }
  const parent = await db.goal.findFirst({ where: { id: input.parentGoalId, userId } })
  if (!parent || parent.id === goalId) throw new GoalRuleError('PARENT_NOT_FOUND')
  if (parent.kind !== 'PROCESS' || !isLongTerm(parent.timeframeValue ?? 0, parent.timeframeUnit ?? '')) {
    throw new GoalRuleError('PARENT_NOT_LONG_TERM')
  }
}

// Goals ticked as achieved in a workout move to Strong Mind's achieved goals, dated with the workout's day
export const markGoalsAchievedFromWorkout = async (db: Db, userId: string, mentalState: unknown, workoutDate: string | Date) => {
  const state = mentalState as {
    processGoals?: Array<{ goalId?: unknown; achieved?: unknown }>
    projectGoals?: Array<{ goalId?: unknown; completed?: unknown }>
  } | null | undefined
  if (!state || typeof state !== 'object') return
  const ids = [
    ...(Array.isArray(state.processGoals) ? state.processGoals.filter(pg => pg?.achieved).map(pg => pg.goalId) : []),
    ...(Array.isArray(state.projectGoals) ? state.projectGoals.filter(pg => pg?.completed).map(pg => pg.goalId) : []),
  ].filter((id): id is string => typeof id === 'string')
  if (ids.length === 0) return
  await db.goal.updateMany({
    where: { userId, id: { in: ids }, achievedAt: null },
    data: { achievedAt: toStoredDateString(workoutDate) },
  })
}
