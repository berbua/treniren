import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/auth-helpers'
import { applySecurity } from '@/lib/api-security'
import { toGoalDto } from '@/lib/goals-db'
import { TIMEFRAME_UNITS, isLongTerm } from '@/lib/strong-mind-goals'
import { toStoredDateString } from '@/lib/date-utils'

// One-time import of the goals a device kept in localStorage before goals moved to the database.
// Goals get new ids, so the workouts that point at the old ids ("goal-3", "project-5") are rewritten too.

const text = (max: number) => z.string().max(max).catch('')
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const LegacyProcessSchema = z.object({
  id: z.string().max(100),
  timeframeValue: z.coerce.number().int().min(1).max(12).catch(1),
  timeframeUnit: z.enum(TIMEFRAME_UNITS).catch('weeks'),
  startDate: day.catch(''),
  goalDescription: text(2000),
  createdAt: z.string().datetime().optional().catch(undefined),
  achievedAt: day.nullable().optional().catch(undefined),
})

const LegacyProjectSchema = z.object({
  id: z.string().max(100),
  climbingType: z.enum(['route', 'boulder']).catch('route'),
  gradeSystem: text(20),
  routeGrade: text(20),
  routeName: text(200),
  sectorLocation: text(200),
  relatedProcessGoal: z.string().max(100).optional().catch(undefined),
  createdAt: z.string().datetime().optional().catch(undefined),
  achievedAt: day.nullable().optional().catch(undefined),
})

const ImportSchema = z.object({
  processGoals: z.array(LegacyProcessSchema).max(500),
  projectGoals: z.array(LegacyProjectSchema).max(500),
})

type GoalRef = { goalId?: unknown; achieved?: unknown; completed?: unknown }
type MentalState = { processGoals?: GoalRef[]; projectGoals?: GoalRef[] }

// POST /api/goals/import
export async function POST(request: NextRequest) {
  try {
    const securityResponse = await applySecurity(request, { rateLimit: 'normal', csrf: true })
    if (securityResponse) return securityResponse

    const user = await requireAuth(request)
    if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const parsed = ImportSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({ error: 'Validation failed', details: parsed.error.errors }, { status: 400 })
    }
    const { processGoals, projectGoals } = parsed.data

    const result = await prisma.$transaction(async (tx) => {
      const workouts = await tx.workout.findMany({
        where: { userId: user.id, mentalState: { not: Prisma.DbNull } },
        select: { id: true, startTime: true, mentalState: true },
        orderBy: { startTime: 'asc' },
      })
      const refs = (w: { mentalState: unknown }, key: keyof MentalState) => {
        const list = (w.mentalState as MentalState | null)?.[key]
        return Array.isArray(list) ? list : []
      }

      // Goals saved before they could be marked achieved: take the day of the first workout that achieved them
      const achievedAt = (legacy: { id: string; achievedAt?: string | null }, key: keyof MentalState) => {
        if (legacy.achievedAt !== undefined) return legacy.achievedAt
        const first = workouts.find(w =>
          refs(w, key).some(ref => ref?.goalId === legacy.id && (key === 'processGoals' ? ref.achieved : ref.completed)))
        return first ? toStoredDateString(first.startTime) : null
      }

      const processIds = new Map<string, string>()
      const longTermIds = new Set<string>()
      for (const legacy of processGoals) {
        if (!legacy.goalDescription.trim()) continue
        const row = await tx.goal.create({
          data: {
            userId: user.id,
            kind: 'PROCESS',
            description: legacy.goalDescription,
            timeframeValue: legacy.timeframeValue,
            timeframeUnit: legacy.timeframeUnit,
            startDate: legacy.startDate || null,
            achievedAt: achievedAt(legacy, 'processGoals'),
            ...(legacy.createdAt && { createdAt: new Date(legacy.createdAt) }),
          },
        })
        processIds.set(legacy.id, row.id)
        if (isLongTerm(legacy.timeframeValue, legacy.timeframeUnit)) longTermIds.add(legacy.id)
      }

      // A project linked to a short-term goal loses the link: only long-term goals have subgoals now
      let droppedLinks = 0
      const projectIds = new Map<string, string>()
      for (const legacy of projectGoals) {
        if (!legacy.routeName.trim()) continue
        const related = legacy.relatedProcessGoal
        const parentId = related && longTermIds.has(related) ? processIds.get(related) ?? null : null
        if (related && processIds.has(related) && !parentId) droppedLinks++
        const row = await tx.goal.create({
          data: {
            userId: user.id,
            kind: 'PROJECT',
            parentId,
            climbingType: legacy.climbingType,
            gradeSystem: legacy.gradeSystem,
            grade: legacy.routeGrade,
            name: legacy.routeName,
            location: legacy.sectorLocation,
            achievedAt: achievedAt(legacy, 'projectGoals'),
            ...(legacy.createdAt && { createdAt: new Date(legacy.createdAt) }),
          },
        })
        projectIds.set(legacy.id, row.id)
      }

      // Point the workouts at the new ids
      const remap = (list: GoalRef[], ids: Map<string, string>) =>
        list.map(ref => (typeof ref?.goalId === 'string' && ids.has(ref.goalId) ? { ...ref, goalId: ids.get(ref.goalId) } : ref))
      let updatedWorkouts = 0
      for (const workout of workouts) {
        const state = workout.mentalState as MentalState
        const touches = [...refs(workout, 'processGoals').map(r => processIds.has(r?.goalId as string)),
          ...refs(workout, 'projectGoals').map(r => projectIds.has(r?.goalId as string))].some(Boolean)
        if (!touches) continue
        await tx.workout.update({
          where: { id: workout.id },
          data: {
            mentalState: {
              ...state,
              ...(Array.isArray(state.processGoals) && { processGoals: remap(state.processGoals, processIds) }),
              ...(Array.isArray(state.projectGoals) && { projectGoals: remap(state.projectGoals, projectIds) }),
            } as Prisma.InputJsonValue,
          },
        })
        updatedWorkouts++
      }

      const goals = await tx.goal.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'asc' } })
      return { goals: goals.map(toGoalDto), imported: processIds.size + projectIds.size, updatedWorkouts, droppedLinks }
    }, { timeout: 30000 })

    return NextResponse.json(result)
  } catch (error) {
    console.error('Error importing goals:', error)
    return NextResponse.json({ error: 'Failed to import goals' }, { status: 500 })
  }
}
