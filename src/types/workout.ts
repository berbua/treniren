// Temporary types until we set up the database
export type WorkoutType = 'GYM' | 'BOULDERING' | 'CIRCUITS' | 'LEAD_ROCK' | 'LEAD_ARTIFICIAL' | 'MENTAL_PRACTICE' | 'FINGERBOARD' | 'OTHER_SPORT'

// Other sports (OTHER_SPORT workouts): which one and how much, stored in workout.details
export type Sport = 'SKIING' | 'SKI_TOURING' | 'RUNNING' | 'CYCLING' | 'HIKING' | 'SWIMMING' | 'YOGA' | 'OTHER'
export const SPORTS: Sport[] = ['SKIING', 'SKI_TOURING', 'RUNNING', 'CYCLING', 'HIKING', 'SWIMMING', 'YOGA', 'OTHER']
export interface OtherSportDetails {
  sport?: Sport
  customSport?: string // Name when sport is OTHER
  durationMin?: number
  distanceKm?: number
  elevationM?: number
}
/** "Skiing", or the custom name for OTHER; null when the workout isn't another sport. */
export const sportName = (
  workout: { type: string; details?: unknown },
  t: (key: string) => string,
): string | null => {
  if (workout.type !== 'OTHER_SPORT') return null
  const details = (workout.details ?? {}) as OtherSportDetails
  if (details.sport === 'OTHER' && details.customSport) return details.customSport
  return details.sport ? t(`workouts.sports.${details.sport}`) : null
}
/** "90 min · 12 km · 800 m" for an OTHER_SPORT workout ('' when nothing was entered). */
export const sportSummary = (workout: { type: string; details?: unknown }, locale?: string): string => {
  if (workout.type !== 'OTHER_SPORT') return ''
  const details = (workout.details ?? {}) as OtherSportDetails
  return [
    details.durationMin && `${details.durationMin} min`,
    details.distanceKm && `${details.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 })} km`,
    details.elevationM && `${details.elevationM.toLocaleString(locale)} m`,
  ].filter(Boolean).join(' · ')
}
export type TrainingVolume = 'TR1' | 'TR2' | 'TR3' | 'TR4' | 'TR5'
export type MentalPracticeType = 'MEDITATION' | 'REFLECTING' | 'OTHER'
export type TimeOfDay = 'MORNING' | 'MIDDAY' | 'EVENING'
export type FocusState = 'CHOKE' | 'DISTRACTION' | 'PRESENT' | 'FOCUSED' | 'CLUTCH' | 'FLOW'
export type ComfortZone = 'COMFORT' | 'STRETCH1' | 'STRETCH2' | 'PANIC'

// Wall angle and style, stored in workout.details (values match the Prisma Formation / BoulderType / BoulderFormation enums)
export type WallAngle = 'SLAB' | 'VERTICAL' | 'SLIGHT_OVERHANG' | 'STRONG_OVERHANG' | 'OVERHANG' | 'ROOF' | 'COMPSTYLE'
export type ClimbStyle = 'POWERFUL' | 'TECHNICAL' | 'COMPSTYLE'
export const LEAD_WALL_ANGLES: WallAngle[] = ['SLAB', 'VERTICAL', 'SLIGHT_OVERHANG', 'STRONG_OVERHANG']
export const BOULDER_WALL_ANGLES: WallAngle[] = ['SLAB', 'VERTICAL', 'OVERHANG', 'ROOF', 'COMPSTYLE']
export const BOULDER_STYLES: ClimbStyle[] = ['POWERFUL', 'TECHNICAL', 'COMPSTYLE']
export const wallAnglesFor = (type: WorkoutType): WallAngle[] =>
  type === 'BOULDERING' ? BOULDER_WALL_ANGLES : type === 'LEAD_ROCK' || type === 'LEAD_ARTIFICIAL' ? LEAD_WALL_ANGLES : []

// Bouldering: where the session was (workout.details.setting; none = WALL, as before the setting existed).
// On a system board also which board and its angle; a climb can have its own angle (ClimbSection.angle).
export type BoulderSetting = 'WALL' | 'BOARD' | 'OUTDOOR'
export const BOULDER_SETTINGS: BoulderSetting[] = ['WALL', 'BOARD', 'OUTDOOR']
export type SystemBoard = 'KILTER' | 'MOON' | 'TENSION' | 'OTHER'
export const SYSTEM_BOARDS: SystemBoard[] = ['KILTER', 'MOON', 'TENSION', 'OTHER']
export const BOARD_ANGLE_MAX = 90
export interface BoulderingDetails {
  setting?: BoulderSetting
  board?: SystemBoard
  customBoard?: string // Name when board is OTHER
  boardAngle?: number // Degrees, the session's angle
}
type WithDetails = { type: string; details?: unknown }
export const boulderSetting = (workout: WithDetails): BoulderSetting | null => {
  if (workout.type !== 'BOULDERING') return null
  const setting = ((workout.details ?? {}) as BoulderingDetails).setting
  return setting && BOULDER_SETTINGS.includes(setting) ? setting : 'WALL'
}
// Fingerboard: which device (workout.details.hangDevice; none = FINGERBOARD). Abrahang sessions get their own daily streak.
export type HangDevice = 'FINGERBOARD' | 'ABRAHANG'
export const HANG_DEVICES: HangDevice[] = ['FINGERBOARD', 'ABRAHANG']
export const hangDevice = (workout: WithDetails): HangDevice | null => {
  if (workout.type !== 'FINGERBOARD') return null
  return ((workout.details ?? {}) as { hangDevice?: HangDevice }).hangDevice === 'ABRAHANG' ? 'ABRAHANG' : 'FINGERBOARD'
}
export const isAbrahang = (workout: WithDetails) => hangDevice(workout) === 'ABRAHANG'
export const isMentalPractice = (workout: { type: string }) => workout.type === 'MENTAL_PRACTICE'
/** "Kilter 40°" for a board session ('' when it isn't one or nothing was entered). */
export const boardSummary = (workout: WithDetails, t: (key: string) => string): string => {
  if (boulderSetting(workout) !== 'BOARD') return ''
  const details = (workout.details ?? {}) as BoulderingDetails
  const board = details.board === 'OTHER' ? details.customBoard || '' : details.board ? t(`workouts.boards.${details.board}`) : ''
  const angle = typeof details.boardAngle === 'number' ? `${details.boardAngle}°` : ''
  return [board, angle].filter(Boolean).join(' ')
}
/** Training sessions (climbing, gym, fingerboard, ...). Mental practice and Abrahang are daily habits: statistics and
 *  the dashboard show them separately (own counts and daily streaks), so they don't inflate the training numbers. */
export const isTrainingWorkout = (workout: WithDetails) => !isMentalPractice(workout) && !isAbrahang(workout)
// What the calendar tells apart: the workout types, with bouldering split by where it was (like lead wall / rock).
// Plain BOULDERING is left for planned sessions, which don't say where.
export type WorkoutKind = WorkoutType | 'BOULDERING_WALL' | 'BOULDERING_BOARD' | 'BOULDERING_OUTDOOR'
export const BOULDERING_KINDS: WorkoutKind[] = ['BOULDERING_WALL', 'BOULDERING_BOARD', 'BOULDERING_OUTDOOR']
// Calendar legend and filter order
export const CALENDAR_KINDS: WorkoutKind[] = [
  ...BOULDERING_KINDS, 'LEAD_ARTIFICIAL', 'LEAD_ROCK', 'GYM', 'CIRCUITS', 'FINGERBOARD', 'MENTAL_PRACTICE', 'OTHER_SPORT',
]
/** Whether a planned session (type only) shows under the selected kinds: planned bouldering under any bouldering kind. */
export const planMatchesKinds = (type: WorkoutType, kinds: WorkoutKind[]) =>
  kinds.includes(type) || (type === 'BOULDERING' && kinds.some(kind => BOULDERING_KINDS.includes(kind)))
export const workoutKind = (workout: WithDetails): WorkoutKind => {
  const setting = boulderSetting(workout)
  return setting ? (`BOULDERING_${setting}` as WorkoutKind) : (workout.type as WorkoutType)
}
// training.types.* label keys
export const WORKOUT_KIND_LABEL_KEYS: Record<WorkoutKind, string> = {
  BOULDERING: 'bouldering',
  BOULDERING_WALL: 'boulderingWall',
  BOULDERING_BOARD: 'boulderingBoard',
  BOULDERING_OUTDOOR: 'boulderingOutdoor',
  LEAD_ARTIFICIAL: 'leadArtificial',
  LEAD_ROCK: 'leadRock',
  GYM: 'gym',
  CIRCUITS: 'circuits',
  FINGERBOARD: 'fingerboard',
  MENTAL_PRACTICE: 'mentalPractice',
  OTHER_SPORT: 'otherSport',
}
/** Name shown for a workout: the sport for other sports, else its kind ("Bouldering Board", "Lead Wall").
 *  `labels`: workouts.workoutTypes (cards, dashboard) or training.types (calendar), as each screen had before. */
export const workoutTitle = (
  workout: WithDetails,
  t: (key: string) => string,
  labels: 'workoutTypes' | 'trainingTypes' = 'workoutTypes',
): string => {
  const kind = workoutKind(workout)
  const label = labels === 'trainingTypes' ? t(`training.types.${WORKOUT_KIND_LABEL_KEYS[kind]}`) : t(`workouts.workoutTypes.${kind}`)
  if (isAbrahang(workout)) return t('workouts.hangDevices.ABRAHANG') || 'Abrahang'
  return sportName(workout, t) ?? (label || workout.type)
}

export type SendStyle = 'ONSIGHT' | 'FLASH' | 'REDPOINT' | 'REPEAT' | 'NOT_SENT'

export interface ClimbSection {
  id: string
  name?: string // Empty = "Climb N"
  gradeSystem?: string // 'french' | 'polish' | 'american' (see lib/grades)
  grade?: string
  style?: SendStyle
  tries?: number // Attempts on this climb in the session
  focusState?: FocusState
  tookFall?: boolean
  comfortZone?: ComfortZone
  angle?: number // Board sessions: degrees, only when it differs from the session's angle
  notes?: string
}

export interface ProcessGoalProgress {
  goalId: string
  progress: 1 | 2 | 3 // 1 = minimal progress, 2 = good progress, 3 = excellent progress
  achieved?: boolean // Goal achieved in this workout
}

export interface ProjectGoalCompletion {
  goalId: string
  completed: boolean
}

export interface MentalState {
  beforeClimbing?: number // 1-5 scale
  duringClimbing?: number // 1-5 scale
  tookFalls?: boolean
  reflections?: string
  climbSections?: ClimbSection[] // For lead climbing
  processGoals?: ProcessGoalProgress[] // Progress on process goals
  projectGoals?: ProjectGoalCompletion[] // Completed project goals
}

export interface Workout {
  id: string
  type: WorkoutType
  startTime: string
  endTime?: string
  trainingVolume?: TrainingVolume
  notes?: string
  preSessionFeel?: number
  dayAfterTiredness?: number
  focusLevel?: number // 1-5 scale for mental practice
  mentalState?: MentalState
  sector?: string // For lead_rock workouts
  mentalPracticeType?: MentalPracticeType // For mental practice workouts
  timeOfDay?: TimeOfDay[] // For mental practice workouts - can be multiple times
  gratitude?: string // 3 things I am grateful for
  improvements?: string // 3 things to do better next time
  planId?: string
  userId: string
  createdAt: string
  updatedAt: string
  tags?: Tag[] // Associated tags
  workoutTags?: { tag: Tag }[] // Raw join rows as returned by /api/workouts
  details?: any // JSON field for type-specific data (e.g., routineVariation for gym workouts)
}

export interface Exercise {
  id: string
  name: string
  category?: string
  defaultUnit: string
  isTimed?: boolean // Sets are held for seconds instead of reps (wall sit, Spanish squat)
  perSide?: boolean // Reps / seconds are per side (Bulgarian split squat)
  userId: string
  createdAt: string
  updatedAt: string
  stats?: {
    timesUsed: number
    lastUsed: string | null
    lastWeight?: number | null
    lastReps?: number | null
  }
}

export interface Tag {
  id: string
  userId: string
  name: string
  color: string
  createdAt: string
  updatedAt: string
}

export interface WorkoutTag {
  workoutId: string
  tagId: string
}

export interface WorkoutSet {
  reps?: number
  timeSeconds?: number // Timed exercises, instead of reps
  weight: number
  rir?: number // Reps in Reserve
  notes?: string
}

export interface WorkoutExerciseData {
  exerciseId: string
  exerciseName: string
  order: number
  sets: WorkoutSet[]
}

export interface WorkoutFormData {
  type: WorkoutType
  date: string
  trainingVolume?: TrainingVolume
  focusLevel?: number // 1-5 scale for mental practice
  notes: string
  mentalState?: MentalState
  sector?: string // For lead_rock workouts
  mentalPracticeType?: MentalPracticeType // For mental practice workouts
  timeOfDay?: TimeOfDay[] // For mental practice workouts - can be multiple times
  tagIds?: string[] // Array of tag IDs
  exercises?: WorkoutExerciseData[] // Exercises and sets for GYM workouts
  fingerboardHangs?: FingerboardWorkoutHang[] // Hangs for FINGERBOARD workouts
  gratitude?: string | null // 3 things I am grateful for
  improvements?: string | null // 3 things to do better next time
  preSessionFeel?: number // 1-5 scale
  dayAfterTiredness?: number // 1-5 scale
  planId?: string // Planned session this workout was logged from
}

export interface RoutineVariation {
  id?: string
  name: string
  description?: string
  defaultSets?: number
  defaultRepRangeMin?: number
  defaultRepRangeMax?: number
  defaultRIR?: number
}

export interface RoutineExercise {
  id?: string
  exerciseId: string
  exercise?: Exercise
  order: number
  notes?: string
  // The exercise's own prescription; empty = the variation's defaults
  sets?: number
  repsMin?: number
  repsMax?: number
  seconds?: number // Timed exercises, instead of reps
  rir?: number
}

export interface Routine {
  id: string
  userId: string
  name: string
  description?: string
  routineExercises: RoutineExercise[]
  variations: RoutineVariation[]
  createdAt: string
  updatedAt: string
}

export interface RoutineFormData {
  name: string
  description?: string
  exercises: RoutineExercise[]
  variations: RoutineVariation[]
}

export type HandType = 'ONE_HAND' | 'BOTH_HANDS'
export type GripType = 'OPEN_HAND' | 'CRIMP' | 'SLOPER'

export interface FingerboardProtocolHang {
  id?: string
  order: number
  handType: HandType
  gripType: GripType
  crimpSize?: number // crimp size in mm (only used when gripType is CRIMP)
  customDescription?: string // optional custom description
  defaultLoad?: number // kg to add
  defaultUnload?: number // kg to remove
  defaultReps?: number
  defaultTimeSeconds?: number // hang duration in seconds
  notes?: string
}

export interface FingerboardProtocol {
  id: string
  userId: string
  name: string
  description?: string
  hangs: FingerboardProtocolHang[]
  createdAt: string
  updatedAt: string
}

export interface FingerboardProtocolFormData {
  name: string
  description?: string
  hangs: FingerboardProtocolHang[]
}

export interface FingerboardWorkoutHang {
  id?: string
  order: number
  handType: HandType
  gripType: GripType
  crimpSize?: number // crimp size in mm (only used when gripType is CRIMP)
  customDescription?: string // optional custom description
  load?: number // actual kg added
  unload?: number // actual kg removed
  reps?: number // actual reps
  timeSeconds?: number // actual time in seconds
  notes?: string
}

export interface FingerboardTestHang {
  id?: string
  order: number
  handType: HandType
  gripType: GripType
  crimpSize?: number
  customDescription?: string
  targetLoad?: number // optional target load
  targetTimeSeconds?: number // optional target time
  notes?: string
}

export interface FingerboardTestingProtocol {
  id: string
  userId: string
  name: string
  description?: string
  testHangs: FingerboardTestHang[]
  createdAt: string
  updatedAt: string
  _count?: {
    testResults: number
  }
}

export interface FingerboardTestingProtocolFormData {
  name: string
  description?: string
  testHangs: FingerboardTestHang[]
}

export interface FingerboardTestResult {
  id?: string
  protocolId: string
  testHangId: string
  date: string
  handType: HandType
  gripType: GripType
  crimpSize?: number
  customDescription?: string
  load?: number
  unload?: number
  timeSeconds?: number // how long they hung
  success?: boolean
  notes?: string
}

export interface FingerboardTestResultFormData {
  protocolId: string
  date: string
  results: Array<{
    testHangId: string
    load?: number
    unload?: number
    timeSeconds?: number
    success?: boolean
    notes?: string
  }>
}
