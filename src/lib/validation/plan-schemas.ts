import { z } from 'zod'
import { SKIP_REASONS } from '@/types/plan'

// Skipping a planned session: why, and an optional note
export const SkipFields = {
  skipReason: z.enum(SKIP_REASONS),
  skipNote: z.string().max(2000).trim().nullable().optional(),
}
