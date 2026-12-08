import { ButtonHTMLAttributes, ReactNode } from 'react'
import { Icon, IconName } from './Icon'

export type WorkoutTypeKey =
  | 'GYM'
  | 'BOULDERING'
  | 'CIRCUITS'
  | 'LEAD_ROCK'
  | 'LEAD_ARTIFICIAL'
  | 'MENTAL_PRACTICE'
  | 'FINGERBOARD'
  | 'OTHER_SPORT'
  // Bouldering by where it was (see WorkoutKind in types/workout)
  | 'BOULDERING_WALL'
  | 'BOULDERING_BOARD'
  | 'BOULDERING_OUTDOOR'

// Full class strings so Tailwind can see them.
export const workoutBg: Record<WorkoutTypeKey, string> = {
  GYM: 'bg-uc-workout-gym',
  BOULDERING: 'bg-uc-workout-bouldering',
  CIRCUITS: 'bg-uc-workout-circuits',
  LEAD_ROCK: 'bg-uc-workout-lead-rock',
  LEAD_ARTIFICIAL: 'bg-uc-workout-lead-wall',
  MENTAL_PRACTICE: 'bg-uc-workout-mental',
  FINGERBOARD: 'bg-uc-workout-fingerboard',
  OTHER_SPORT: 'bg-uc-workout-sport',
  BOULDERING_WALL: 'bg-uc-workout-bouldering',
  BOULDERING_BOARD: 'bg-uc-workout-bouldering-board',
  BOULDERING_OUTDOOR: 'bg-uc-workout-bouldering-outdoor',
}

export const workoutText: Record<WorkoutTypeKey, string> = {
  GYM: 'text-uc-workout-gym',
  BOULDERING: 'text-uc-workout-bouldering',
  CIRCUITS: 'text-uc-workout-circuits',
  LEAD_ROCK: 'text-uc-workout-lead-rock',
  LEAD_ARTIFICIAL: 'text-uc-workout-lead-wall',
  MENTAL_PRACTICE: 'text-uc-workout-mental',
  FINGERBOARD: 'text-uc-workout-fingerboard',
  OTHER_SPORT: 'text-uc-workout-sport',
  BOULDERING_WALL: 'text-uc-workout-bouldering',
  BOULDERING_BOARD: 'text-uc-workout-bouldering-board',
  BOULDERING_OUTDOOR: 'text-uc-workout-bouldering-outdoor',
}

export const workoutIcon: Record<WorkoutTypeKey, IconName> = {
  GYM: 'type-gym',
  BOULDERING: 'type-bouldering',
  CIRCUITS: 'type-circuits',
  LEAD_ROCK: 'type-lead-rock',
  LEAD_ARTIFICIAL: 'type-lead-wall',
  MENTAL_PRACTICE: 'type-mental',
  FINGERBOARD: 'type-fingerboard',
  OTHER_SPORT: 'type-sport',
  BOULDERING_WALL: 'type-bouldering',
  BOULDERING_BOARD: 'type-board',
  BOULDERING_OUTDOOR: 'type-bouldering-outdoor',
}

/** The workout type's icon, or the gym icon for an unknown type. */
export function WorkoutIcon({ workoutType, size = 20, className }: { workoutType: string; size?: number; className?: string }) {
  return <Icon name={workoutIcon[workoutType as WorkoutTypeKey] ?? 'type-gym'} size={size} className={className} />
}

interface WorkoutTypeChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  workoutType: WorkoutTypeKey
  selected?: boolean
  /** Defaults to the workout type's icon; `null` hides it. */
  icon?: ReactNode
}

export function WorkoutTypeChip({
  workoutType,
  selected = false,
  icon,
  className = '',
  type = 'button',
  children,
  ...props
}: WorkoutTypeChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={`inline-flex items-center gap-2 min-h-11 px-3.5 rounded-[14px] border text-sm font-bold transition-colors disabled:opacity-50 ${
        selected
          ? `${workoutBg[workoutType]} border-transparent text-uc-chip-ink`
          : 'bg-uc-elevated border-uc-border text-uc-text hover:border-uc-text-muted'
      } ${className}`}
      {...props}
    >
      {icon !== null && (
        <span aria-hidden className={`inline-flex size-6 items-center justify-center ${selected ? '' : workoutText[workoutType]}`}>
          {icon ?? <WorkoutIcon workoutType={workoutType} />}
        </span>
      )}
      {children}
    </button>
  )
}

/** 44px rounded tile in the workout colour with the icon in chip ink (session rows, lists). Defaults to the type's icon. */
export function WorkoutIconTile({ workoutType, icon, className = '' }: { workoutType: WorkoutTypeKey; icon?: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-uc-chip-ink ${workoutBg[workoutType]} ${className}`}
    >
      {icon ?? <WorkoutIcon workoutType={workoutType} size={22} />}
    </span>
  )
}
