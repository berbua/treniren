import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/auth-helpers'
import { applySecurity } from '@/lib/api-security'
import { MAX_ROUTINE_ROWS } from '@/lib/routine-import'
import { routineExerciseRow } from '@/lib/routine-utils'

// The parsed CSV (lib/routine-import), checked again here
const ImportExerciseSchema = z.object({
  name: z.string().trim().min(1).max(200),
  category: z.string().trim().max(100).nullable().optional(),
  sets: z.number().int().positive().max(50).nullable().optional(),
  repsMin: z.number().int().positive().max(1000).nullable().optional(),
  repsMax: z.number().int().positive().max(1000).nullable().optional(),
  seconds: z.number().int().positive().max(36000).nullable().optional(),
  perSide: z.boolean().optional(),
  rir: z.number().int().min(0).max(10).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
})

const ImportRoutinesSchema = z.object({
  routines: z.array(z.object({
    name: z.string().trim().min(1).max(200),
    exercises: z.array(ImportExerciseSchema).min(1),
  })).min(1),
}).refine(
  data => data.routines.reduce((sum, routine) => sum + routine.exercises.length, 0) <= MAX_ROUTINE_ROWS,
  { message: `At most ${MAX_ROUTINE_ROWS} exercises` }
).refine(
  // A routine holds each exercise once
  data => data.routines.every(routine =>
    new Set(routine.exercises.map(ex => ex.name.toLowerCase())).size === routine.exercises.length),
  { message: 'Each exercise can only be in a routine once' }
)

const key = (name: string) => name.trim().toLowerCase()

// POST /api/routines/import - Create routines from an imported CSV ({ routines: [...] }).
// Exercises are matched to the library by name (ignoring case); missing ones are created. Seconds make an exercise
// timed and per_side makes it per side; for existing exercises the import only turns these on, never off.
export async function POST(request: NextRequest) {
  try {
    const securityResponse = await applySecurity(request, { rateLimit: 'normal', csrf: true })
    if (securityResponse) return securityResponse

    const user = await requireAuth(request)
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const validationResult = ImportRoutinesSchema.safeParse(await request.json())
    if (!validationResult.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validationResult.error.issues },
        { status: 400 }
      )
    }
    const { routines } = validationResult.data

    // What the file says about each exercise (by name): timed and per side if any of its rows say so
    const wanted = new Map<string, { name: string; category: string | null; isTimed: boolean; perSide: boolean }>()
    routines.flatMap(routine => routine.exercises).forEach(ex => {
      const current = wanted.get(key(ex.name))
      wanted.set(key(ex.name), {
        name: current?.name ?? ex.name,
        category: current?.category ?? ex.category ?? null,
        isTimed: (current?.isTimed ?? false) || !!ex.seconds,
        perSide: (current?.perSide ?? false) || !!ex.perSide,
      })
    })

    const result = await prisma.$transaction(async (tx) => {
      const library = await tx.exercise.findMany({
        where: { userId: user.id },
        select: { id: true, name: true, isTimed: true, perSide: true },
      })
      const idByName = new Map(library.map(ex => [key(ex.name), ex.id]))

      const missing = [...wanted.entries()].filter(([name]) => !idByName.has(name))
      const created = missing.length > 0
        ? await tx.exercise.createManyAndReturn({
          data: missing.map(([, ex]) => ({
            userId: user.id,
            name: ex.name,
            category: ex.category,
            defaultUnit: 'kg',
            isTimed: ex.isTimed,
            perSide: ex.perSide,
          })),
          select: { id: true, name: true },
        })
        : []
      created.forEach(ex => idByName.set(key(ex.name), ex.id))

      // Existing exercises the file marks as timed / per side
      const toUpdate = library.filter(ex => {
        const want = wanted.get(key(ex.name))
        return want && ((want.isTimed && !ex.isTimed) || (want.perSide && !ex.perSide))
      })
      for (const ex of toUpdate) {
        const want = wanted.get(key(ex.name))!
        await tx.exercise.update({
          where: { id: ex.id },
          data: { ...(want.isTimed && { isTimed: true }), ...(want.perSide && { perSide: true }) },
        })
      }

      for (const routine of routines) {
        await tx.routine.create({
          data: {
            userId: user.id,
            name: routine.name,
            routineExercises: {
              create: routine.exercises.map((ex, index) => routineExerciseRow({
                exerciseId: idByName.get(key(ex.name))!,
                notes: ex.notes,
                sets: ex.sets,
                repsMin: ex.repsMin,
                repsMax: ex.repsMax,
                seconds: ex.seconds,
                rir: ex.rir,
              }, index)),
            },
          },
        })
      }

      return { routines: routines.length, createdExercises: created.length, updatedExercises: toUpdate.length }
    })

    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    console.error('Error importing routines:', error)
    return NextResponse.json({ error: 'Failed to import routines' }, { status: 500 })
  }
}
