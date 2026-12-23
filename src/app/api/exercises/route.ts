import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/auth-helpers'
import { CreateExerciseSchema, formatValidationError } from '@/lib/validation'

// GET /api/exercises - Get all exercises for a user with usage stats
export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request)
    
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }
    
    const exercises = await prisma.exercise.findMany({
      where: { userId: user.id },
      include: {
        workoutExercises: {
          include: {
            workout: {
              select: {
                startTime: true,
              }
            }
          }
        }
      },
      orderBy: { name: 'asc' },
    })

    // Add usage stats to each exercise
    const exercisesWithStats = exercises.map(exercise => {
      const timesUsed = exercise.workoutExercises.length
      const lastUsed = exercise.workoutExercises.length > 0
        ? exercise.workoutExercises
            .map(we => new Date(we.workout.startTime))
            .sort((a, b) => b.getTime() - a.getTime())[0]
        : null

      return {
        id: exercise.id,
        name: exercise.name,
        category: exercise.category,
        defaultUnit: exercise.defaultUnit,
        isTimed: exercise.isTimed,
        perSide: exercise.perSide,
        userId: exercise.userId,
        createdAt: exercise.createdAt.toISOString(),
        updatedAt: exercise.updatedAt.toISOString(),
        stats: {
          timesUsed,
          lastUsed: lastUsed?.toISOString() || null,
        }
      }
    })

    return NextResponse.json(exercisesWithStats)
  } catch (error) {
    console.error('Error fetching exercises:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    const errorStack = error instanceof Error ? error.stack : undefined
    console.error('Error details:', { errorMessage, errorStack })
    return NextResponse.json(
      { 
        error: 'Failed to fetch exercises',
        details: process.env.NODE_ENV === 'development' ? errorMessage : undefined
      },
      { status: 500 }
    )
  }
}

// POST /api/exercises - Create a new exercise
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request)

    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const body = await request.json()
    
    // Validate input
    const validationResult = CreateExerciseSchema.safeParse(body)
    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: 'Validation failed',
          details: formatValidationError(validationResult.error),
        },
        { status: 400 }
      )
    }

    const { name, category, defaultUnit, isTimed, perSide } = validationResult.data

    const exercise = await prisma.exercise.create({
      data: {
        userId: user.id,
        name,
        category: category || null,
        defaultUnit: defaultUnit || 'kg',
        isTimed: isTimed ?? false,
        perSide: perSide ?? false,
      },
    })

    return NextResponse.json(exercise, { status: 201 })
  } catch (error) {
    console.error('Error creating exercise:', error)
    return NextResponse.json(
      { error: 'Failed to create exercise' },
      { status: 500 }
    )
  }
}
