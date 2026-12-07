import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/auth-helpers'
import { applySecurity } from '@/lib/api-security'
import { GoalInputSchema, GoalRuleError, checkParent, goalInputToData, toGoalDto, unlinkSubgoalsThatDontFit } from '@/lib/goals-db'

// PUT /api/goals/[id] - Update a goal (the whole goal is sent)
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const securityResponse = await applySecurity(request, { rateLimit: 'normal', csrf: true })
    if (securityResponse) return securityResponse

    const user = await requireAuth(request)
    if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const { id } = await params
    const parsed = GoalInputSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({ error: 'Validation failed', details: parsed.error.errors }, { status: 400 })
    }
    const input = parsed.data

    const existing = await prisma.goal.findFirst({ where: { id, userId: user.id } })
    if (!existing) return NextResponse.json({ error: 'Goal not found' }, { status: 404 })
    if (existing.kind !== (input.kind === 'process' ? 'PROCESS' : 'PROJECT')) {
      return NextResponse.json({ error: 'Goal kind cannot change' }, { status: 400 })
    }

    const goal = await prisma.$transaction(async (tx) => {
      await checkParent(tx, user.id, input, id)
      // A shortened goal keeps only the subgoals that still fit under it; the rest become standalone goals
      if (input.kind === 'process') await unlinkSubgoalsThatDontFit(tx, user.id, id, input)
      return tx.goal.update({ where: { id }, data: goalInputToData(input) })
    })
    return NextResponse.json(toGoalDto(goal))
  } catch (error) {
    if (error instanceof GoalRuleError) return NextResponse.json({ error: error.code, code: error.code }, { status: 400 })
    console.error('Error updating goal:', error)
    return NextResponse.json({ error: 'Failed to update goal' }, { status: 500 })
  }
}

// DELETE /api/goals/[id] - Delete a goal; its subgoals stay as standalone goals
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const securityResponse = await applySecurity(request, { rateLimit: 'normal', csrf: true })
    if (securityResponse) return securityResponse

    const user = await requireAuth(request)
    if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const { id } = await params
    const { count } = await prisma.goal.deleteMany({ where: { id, userId: user.id } })
    if (count === 0) return NextResponse.json({ error: 'Goal not found' }, { status: 404 })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting goal:', error)
    return NextResponse.json({ error: 'Failed to delete goal' }, { status: 500 })
  }
}
