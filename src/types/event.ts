// Event types for tracking injuries, physio visits, competitions, trips, etc.

export type EventType = 'INJURY' | 'PHYSIO' | 'COMPETITION' | 'TRIP' | 'DELOAD' | 'ILLNESS' | 'ADAPTATION' | 'OTHER'

export const EVENT_TYPES: EventType[] = ['INJURY', 'ILLNESS', 'PHYSIO', 'COMPETITION', 'TRIP', 'DELOAD', 'ADAPTATION', 'OTHER']

// Events that span several days; they store their range in tripStartDate / tripEndDate
export const RANGE_EVENT_TYPES: EventType[] = ['TRIP', 'DELOAD', 'ILLNESS', 'ADAPTATION']
export const isRangeEventType = (type: EventType) => RANGE_EVENT_TYPES.includes(type)

// Injuries and illnesses may have no end date yet: a start without an end means still ongoing.
// (Injuries saved before ranges existed have no tripStartDate and stay single-day.)
export const OPEN_ENDED_EVENT_TYPES: EventType[] = ['INJURY', 'ILLNESS']
export const isOpenEndedEventType = (type: EventType) => OPEN_ENDED_EVENT_TYPES.includes(type)

export type IllnessType = 'COLD' | 'FLU' | 'STOMACH' | 'COVID' | 'FEVER' | 'OTHER'
export const ILLNESS_TYPES: IllnessType[] = ['COLD', 'FLU', 'STOMACH', 'COVID', 'FEVER', 'OTHER']

export type AdaptationAfter = 'DELOAD' | 'INJURY' | 'ILLNESS' | 'OTHER'
export const ADAPTATION_AFTER: AdaptationAfter[] = ['DELOAD', 'INJURY', 'ILLNESS', 'OTHER']

export type TripClimbingType = 'BOULDERING' | 'SPORT_CLIMBING'

export interface Event {
  id: string
  type: EventType
  title: string
  date: string
  startTime?: string
  endTime?: string
  description?: string
  location?: string
  severity?: number // 1-5 scale for injuries
  status?: string // e.g., "Recovering", "Healed", "Ongoing" for injuries
  notes?: string
  // Trip-specific fields
  tripStartDate?: string
  tripEndDate?: string
  destination?: string
  climbingType?: TripClimbingType
  showCountdown?: boolean
  illnessType?: IllnessType | null
  adaptationAfter?: AdaptationAfter | null
  // Cycle tracking for injuries
  cycleDay?: number // Manually set cycle day for injury events
  cycleDayManuallySet?: boolean // Flag to indicate if cycle day was manually set
  userId: string
  createdAt: string
  updatedAt: string
  tags?: Tag[] // Associated tags
  eventTags?: { tag: Tag }[] // Raw join rows as returned by /api/events
}

export interface EventFormData {
  type: EventType
  title: string
  date: string
  startTime?: string
  endTime?: string
  description?: string
  location?: string
  severity?: number
  status?: string
  notes?: string
  // Trip-specific fields
  tripStartDate?: string | null // null clears the range
  tripEndDate?: string | null
  destination?: string
  climbingType?: TripClimbingType
  showCountdown?: boolean
  illnessType?: IllnessType | null
  adaptationAfter?: AdaptationAfter | null
  // Cycle tracking for injuries
  cycleDay?: number | null // null clears a manually set cycle day
  cycleDayManuallySet?: boolean
  tagIds?: string[] // Array of tag IDs
}

export interface Tag {
  id: string
  userId: string
  name: string
  color: string
  createdAt: string
  updatedAt: string
}
