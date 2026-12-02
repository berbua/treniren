import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/auth-helpers'
import { applySecurity } from '@/lib/api-security'
import { GoalInputSchema, GoalRuleError, checkParent, goalInputToData, toGoalDto } from '@/lib/goals-db'

// GET /api/goals - All Strong Mind goals of the user
export async function GET(request: NextRequest) {
  try {
    const securityResponse = await applySecurity(request, { csrf: false, rateLimit: false })
    if (securityResponse) return securityResponse

    const user = await requireAuth(request)
    if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const goals = await prisma.goal.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'asc' } })
    return NextResponse.json(goals.map(toGoalDto))
  } catch (error) {
    console.error('Error fetching goals:', error)
    return NextResponse.json({ error: 'Failed to fetch goals' }, { status: 500 })
  }
}

// POST /api/goals - Create a goal
export async function POST(request: NextRequest) {
  try {
    const securityResponse = await applySecurity(request, { rateLimit: 'normal', csrf: true })
    if (securityResponse) return securityResponse

    const user = await requireAuth(request)
    if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const parsed = GoalInputSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({ error: 'Validation failed', details: parsed.error.errors }, { status: 400 })
    }

    await checkParent(prisma, user.id, parsed.data)
    const goal = await prisma.goal.create({ data: { ...goalInputToData(parsed.data), userId: user.id } })
    return NextResponse.json(toGoalDto(goal), { status: 201 })
  } catch (error) {
    if (error instanceof GoalRuleError) return NextResponse.json({ error: error.code, code: error.code }, { status: 400 })
    console.error('Error creating goal:', error)
    return NextResponse.json({ error: 'Failed to create goal' }, { status: 500 })
  }
}
