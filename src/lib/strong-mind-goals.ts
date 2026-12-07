// Strong Mind goals, stored in the database (/api/goals). Until 2026-12-02 they lived in localStorage
// ('processGoals' / 'projectGoals'); useGoals imports those once per device.
//
// Nesting: a long-term process goal can have subgoals (process goals shorter than it, and project goals).
// A long-term goal can be a subgoal of a longer one (6 months under 1 year), so chains can go several levels deep.
// Every parent is strictly longer than its process subgoals, which also rules out cycles.
// achievedAt: the date (YYYY-MM-DD) the goal was achieved, null = not achieved.

export interface ProcessGoal {
  id: string
  kind: 'process'
  parentGoalId: string | null
  timeframeValue: string
  timeframeUnit: string
  startDate: string
  goalDescription: string
  createdAt: string
  achievedAt: string | null
}

export interface ProjectGoal {
  id: string
  kind: 'project'
  parentGoalId: string | null
  climbingType: string
  gradeSystem: string
  routeGrade: string
  routeName: string
  sectorLocation: string
  createdAt: string
  achievedAt: string | null
}

export type Goal = ProcessGoal | ProjectGoal
export type GoalKind = Goal['kind']

export const TIMEFRAME_UNITS = ['days', 'weeks', 'months', 'quarters', 'year', 'years'] as const

export const isGoalAchieved = (goal: { achievedAt?: string | null }) => typeof goal.achievedAt === 'string'

// Timeframes of 3+ months, quarters or years are long-term
export const isLongTerm = (value: string | number, unit: string): boolean => {
  if (unit === 'quarters' || unit === 'year' || unit === 'years') return true
  return unit === 'months' && Number(value) >= 3
}

export const isLongTermGoal = (goal: Goal): goal is ProcessGoal =>
  goal.kind === 'process' && isLongTerm(goal.timeframeValue, goal.timeframeUnit)

// Length in twelfths of a day, only used to compare timeframes: whole numbers, and 12 months = 4 quarters = 1 year
const UNIT_LENGTH: Record<string, number> = { days: 12, weeks: 84, months: 365, quarters: 1095, year: 4380, years: 4380 }
const timeframeLength = (value: string | number, unit: string): number => (Number(value) || 0) * (UNIT_LENGTH[unit] ?? 0)

// Only long-term goals can have subgoals
export const canBeParent = isLongTermGoal

type Timeframe = { timeframeValue: string | number; timeframeUnit: string }
type GoalShape = Pick<Goal, 'kind'> & Partial<Timeframe>

// A goal fits under a long-term goal if it's a project goal or a process goal with a shorter timeframe
export const fitsUnder = (
  parent: Timeframe,
  child: GoalShape,
): boolean =>
  child.kind === 'project'
  || timeframeLength(parent.timeframeValue, parent.timeframeUnit) > timeframeLength(child.timeframeValue ?? '', child.timeframeUnit ?? '')

export const subgoalsOf = (goals: Goal[], parentId: string) => goals.filter(goal => goal.parentGoalId === parentId)

// A long-term goal whose subgoals are all achieved but which isn't marked achieved itself
export const shouldSuggestAchieved = (goal: Goal, goals: Goal[]) => {
  if (isGoalAchieved(goal) || !canBeParent(goal)) return false
  const subgoals = subgoalsOf(goals, goal.id)
  return subgoals.length > 0 && subgoals.every(isGoalAchieved)
}

// Goals as they were saved in localStorage before the move to the database
export interface LegacyProcessGoal {
  id: string
  timeframeValue: string
  timeframeUnit: string
  startDate: string
  goalDescription: string
  createdAt?: string
  achievedAt?: string | null // undefined = saved before goals could be marked achieved
}

export interface LegacyProjectGoal {
  id: string
  climbingType: string
  gradeSystem: string
  routeGrade: string
  routeName: string
  sectorLocation: string
  relatedProcessGoal?: string
  createdAt?: string
  achievedAt?: string | null
}
