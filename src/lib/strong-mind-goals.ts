// Strong Mind goals, stored in the database (/api/goals). Until 2026-12-02 they lived in localStorage
// ('processGoals' / 'projectGoals'); useGoals imports those once per device.
//
// One level of nesting: a long-term process goal can have subgoals (short-term process goals and project goals).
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

// Only long-term goals can have subgoals, and a long-term goal can't be a subgoal itself
export const canBeParent = isLongTermGoal
export const canHaveParent = (goal: Pick<Goal, 'kind'> & Partial<Pick<ProcessGoal, 'timeframeValue' | 'timeframeUnit'>>) =>
  goal.kind === 'project' || !isLongTerm(goal.timeframeValue ?? '', goal.timeframeUnit ?? '')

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
