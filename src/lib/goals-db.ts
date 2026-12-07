// Server helpers for Strong Mind goals: maps database rows to the client shape and checks the nesting rules
import { Goal as GoalRow, Prisma } from '@prisma/client'
import { z } from 'zod'
import { Goal, TIMEFRAME_UNITS, fitsUnder, isLongTerm } from '@/lib/strong-mind-goals'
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
  constructor(public code: 'PARENT_NOT_FOUND' | 'PARENT_NOT_LONG_TERM' | 'PARENT_NOT_LONGER') {
    super(code)
  }
}

// The parent must be the user's own long-term process goal, longer than the goal itself if that's a process goal
// (strictly longer parents also mean a goal can't end up under its own subgoal)
export const checkParent = async (db: Db, userId: string, input: GoalInput, goalId?: string) => {
  if (!input.parentGoalId) return
  const parent = await db.goal.findFirst({ where: { id: input.parentGoalId, userId } })
  if (!parent || parent.id === goalId) throw new GoalRuleError('PARENT_NOT_FOUND')
  const parentTimeframe = { timeframeValue: parent.timeframeValue ?? 0, timeframeUnit: parent.timeframeUnit ?? '' }
  if (parent.kind !== 'PROCESS' || !isLongTerm(parentTimeframe.timeframeValue, parentTimeframe.timeframeUnit)) {
    throw new GoalRuleError('PARENT_NOT_LONG_TERM')
  }
  if (!fitsUnder(parentTimeframe, input)) throw new GoalRuleError('PARENT_NOT_LONGER')
}

// After a process goal's timeframe changes: subgoals that no longer fit under it become standalone goals
export const unlinkSubgoalsThatDontFit = async (
  db: Db,
  userId: string,
  goalId: string,
  timeframe: { timeframeValue: string | number; timeframeUnit: string },
) => {
  const children = await db.goal.findMany({ where: { userId, parentId: goalId } })
  const longTerm = isLongTerm(timeframe.timeframeValue, timeframe.timeframeUnit)
  const toUnlink = children.filter(child => !longTerm || (child.kind === 'PROCESS' && !fitsUnder(timeframe, {
    kind: 'process',
    timeframeValue: child.timeframeValue ?? 0,
    timeframeUnit: child.timeframeUnit ?? '',
  })))
  if (toUnlink.length === 0) return
  await db.goal.updateMany({ where: { userId, id: { in: toUnlink.map(child => child.id) } }, data: { parentId: null } })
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
