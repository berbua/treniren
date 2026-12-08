import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/auth-helpers'
import { applySecurity } from '@/lib/api-security'
import { z } from 'zod'
import { SkipFields, serializeSkipReasons, toPlanDto } from '@/lib/validation/plan-schemas'

// { skipReasons, skipNote } marks the session as skipped; { skipReasons: null } undoes it
const UpdatePlanSchema = z.union([
  z.object(SkipFields),
  z.object({ skipReasons: z.null() }),
])

// PATCH /api/plans/[id] - Mark a planned session as skipped (with reasons), or undo that
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const securityResponse = await applySecurity(request, { rateLimit: 'normal', csrf: true })
    if (securityResponse) return securityResponse

    const user = await requireAuth(request)
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const validationResult = UpdatePlanSchema.safeParse(await request.json())
    if (!validationResult.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validationResult.error.issues },
        { status: 400 }
      )
    }
    const input = validationResult.data
    const { id } = await params
    const { count } = await prisma.plan.updateMany({
      where: { id, userId: user.id },
      data: input.skipReasons
        ? { skippedAt: new Date(), skipReason: serializeSkipReasons(input.skipReasons), skipNote: ('skipNote' in input && input.skipNote) || null }
        : { skippedAt: null, skipReason: null, skipNote: null },
    })
    if (count === 0) {
      return NextResponse.json({ error: 'Plan not found' }, { status: 404 })
    }
    const plan = await prisma.plan.findFirst({ where: { id, userId: user.id }, include: { workouts: { select: { id: true } } } })
    return NextResponse.json(plan && toPlanDto(plan))
  } catch (error) {
    console.error('Error updating plan:', error)
    return NextResponse.json({ error: 'Failed to update plan' }, { status: 500 })
  }
}

// DELETE /api/plans/[id] - Remove a planned session (workouts logged from it are kept; their planId is cleared)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const securityResponse = await applySecurity(request, { rateLimit: 'normal', csrf: true })
    if (securityResponse) return securityResponse

    const user = await requireAuth(request)
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { id } = await params
    const { count } = await prisma.plan.deleteMany({ where: { id, userId: user.id } })
    if (count === 0) {
      return NextResponse.json({ error: 'Plan not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting plan:', error)
    return NextResponse.json({ error: 'Failed to delete plan' }, { status: 500 })
  }
}
