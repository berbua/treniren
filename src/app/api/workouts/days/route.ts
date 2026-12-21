import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/auth-helpers'
import { applySecurity } from '@/lib/api-security'

// GET /api/workouts/days - Date, type and fingerboard device of every workout, for the dashboard's streaks
// (the dashboard loads only the newest workouts in full, which would cut long streaks short)
export async function GET(request: NextRequest) {
  try {
    const securityResponse = await applySecurity(request, { csrf: false, rateLimit: false })
    if (securityResponse) return securityResponse

    const user = await requireAuth(request)
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const workouts = await prisma.workout.findMany({
      where: { userId: user.id },
      select: { startTime: true, type: true, details: true },
      orderBy: { startTime: 'desc' },
    })

    return NextResponse.json({
      workouts: workouts.map(({ startTime, type, details }) => {
        const device = (details as { hangDevice?: string } | null)?.hangDevice
        return { startTime: startTime.toISOString(), type, ...(device && { details: { hangDevice: device } }) }
      }),
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'Authentication required') {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    console.error('Error fetching workout days:', error)
    return NextResponse.json({ error: 'Failed to fetch workout days' }, { status: 500 })
  }
}
