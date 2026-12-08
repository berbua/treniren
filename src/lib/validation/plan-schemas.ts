import { z } from 'zod'
import { SKIP_REASONS, SkipReason } from '@/types/plan'

// Skipping a planned session: why (one or more reasons), and an optional note
export const SkipFields = {
  skipReasons: z.array(z.enum(SKIP_REASONS)).min(1).max(SKIP_REASONS.length),
  skipNote: z.string().max(2000).trim().nullable().optional(),
}

// The reasons are stored comma-separated in plans.skipReason ("TIRED,ILLNESS"); a single one is a plain value
export const serializeSkipReasons = (reasons: SkipReason[]) => Array.from(new Set(reasons)).join(',')

const parseSkipReasons = (value: string | null): SkipReason[] =>
  (value ?? '').split(',').filter((reason): reason is SkipReason => (SKIP_REASONS as readonly string[]).includes(reason))

/** A plan row as the client gets it: skipReasons as a list instead of the stored skipReason text. */
export const toPlanDto = <T extends { skipReason: string | null }>({ skipReason, ...plan }: T) => ({
  ...plan,
  skipReasons: parseSkipReasons(skipReason),
})
