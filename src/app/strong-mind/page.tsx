'use client'

import { ReactNode, useState, useEffect } from 'react'
import AuthGuard from '@/components/AuthGuard'
import { useLanguage } from '@/contexts/LanguageContext'
import { GoalProgressDisplay } from '@/components/GoalProgressDisplay'
import { statisticsService, StatisticsData, TimeFrame } from '@/lib/statistics-service'
import { Workout } from '@/types/workout'
import { ConfirmationDialog } from '@/components/ConfirmationDialog'
import { toLocalDateString } from '@/lib/date-utils'
import {
  Goal,
  GoalKind,
  ProcessGoal,
  ProjectGoal,
  canBeParent,
  fitsUnder,
  isGoalAchieved,
  isLongTerm,
  shouldSuggestAchieved,
  subgoalsOf,
} from '@/lib/strong-mind-goals'
import { GoalDraft, useGoals } from '@/hooks/useGoals'
import { useApiError } from '@/hooks/useApiError'
import { gradeOptions } from '@/lib/grades'
import {
  BottomSheet,
  Button,
  buttonClasses,
  Card,
  Chip,
  ChoiceChip,
  EmptyState,
  Input,
  Label,
  Icon,
  Overline,
  SegmentedControl,
  Select,
  SkeletonRows,
  Textarea,
  workoutBg,
} from '@/components/ui'

const typeLabelKey: Record<string, string> = {
  GYM: 'gym',
  BOULDERING: 'bouldering',
  CIRCUITS: 'circuits',
  LEAD_ROCK: 'leadRock',
  LEAD_ARTIFICIAL: 'leadArtificial',
  MENTAL_PRACTICE: 'mentalPractice',
  FINGERBOARD: 'fingerboard',
  OTHER_SPORT: 'otherSport',
}

export default function StrongMindPage() {
  return (
    <AuthGuard>
      <StrongMindPageContent />
    </AuthGuard>
  )
}

function StrongMindPageContent() {
  const { t, tPlural, language } = useLanguage()
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB'
  const [activeTab, setActiveTab] = useState<'goals' | 'gratitude' | 'statistics'>('goals')
  const [processSheetOpen, setProcessSheetOpen] = useState(false)
  const [projectSheetOpen, setProjectSheetOpen] = useState(false)
  const [deletingGoal, setDeletingGoal] = useState<{ kind: GoalKind; id: string } | null>(null)
  const [gratitudeFilter, setGratitudeFilter] = useState<'all' | 'gratitude' | 'improvements'>('all')
  const [gratitudeWorkouts, setGratitudeWorkouts] = useState<Array<{
    id: string
    type: string
    startTime: string
    sector?: string
    gratitude?: string
    improvements?: string
  }>>([])
  const [timeframeValue, setTimeframeValue] = useState<string>('1')
  const [timeframeUnit, setTimeframeUnit] = useState<string>('weeks')
  const [startDate, setStartDate] = useState<string>('')
  const [goalDescription, setGoalDescription] = useState<string>('')
  const [editingProcessGoalId, setEditingProcessGoalId] = useState<string | null>(null)
  
  // Project goal form state
  const [climbingType, setClimbingType] = useState<string>('route')
  const [routeGrade, setRouteGrade] = useState<string>('')
  const [gradeSystem, setGradeSystem] = useState<string>('french')
  const [routeName, setRouteName] = useState<string>('')
  const [sectorLocation, setSectorLocation] = useState<string>('')
  const [editingProjectGoalId, setEditingProjectGoalId] = useState<string | null>(null)
  // Both sheets: the long-term goal this one is part of ('' = none) and the date it was achieved ('' = not achieved)
  const [parentGoalId, setParentGoalId] = useState<string>('')
  const [achievedDate, setAchievedDate] = useState<string>('')
  const [isSavingGoal, setIsSavingGoal] = useState(false)

  const { goals, processGoals, projectGoals, isLoading: goalsLoading, createGoal, updateGoal, deleteGoal } = useGoals()
  const { handleError } = useApiError()

  // Client-side only state to prevent hydration issues
  const [isClient, setIsClient] = useState(false)
  
  // Statistics state
  const [workouts, setWorkouts] = useState<Workout[]>([])
  const [statsData, setStatsData] = useState<StatisticsData | null>(null)
  const [statsTimeframe, setStatsTimeframe] = useState<TimeFrame>('1month')
  const [statsLoading, setStatsLoading] = useState(false)

  useEffect(() => {
    setIsClient(true)

    // Fetch workouts with gratitude data
    const fetchGratitudeWorkouts = async () => {
      try {
        // Fetch all workouts for gratitude (use large limit)
        const response = await fetch('/api/workouts?page=1&limit=1000', { credentials: 'include' })
        if (response.ok) {
          const data = await response.json()
          // Handle both new paginated format and old format
          const workouts = Array.isArray(data) ? data : (data.workouts || [])
          // Filter workouts that have gratitude or improvements, sort by date descending
          const workoutsWithGratitude = workouts
            .filter((w: any) => w.gratitude || w.improvements)
            .sort((a: any, b: any) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
          setGratitudeWorkouts(workoutsWithGratitude)
        }
      } catch (error) {
        console.error('Error fetching gratitude workouts:', error)
      }
    }
    fetchGratitudeWorkouts()
    
    // Fetch workouts for statistics
    const fetchWorkouts = async () => {
      try {
        // Fetch all workouts for statistics (use large limit)
        const response = await fetch('/api/workouts?page=1&limit=1000', { credentials: 'include' })
        if (response.ok) {
          const data = await response.json()
          // Handle both new paginated format and old format
          const workoutsData = Array.isArray(data) ? data : (data.workouts || [])
          setWorkouts(workoutsData)
        }
      } catch (error) {
        console.error('Error fetching workouts:', error)
      }
    }
    fetchWorkouts()
  }, [])
  
  // Calculate statistics when workouts or timeframe changes
  useEffect(() => {
    if (workouts.length === 0) return
    
    const calculateStats = async () => {
      setStatsLoading(true)
      try {
        const stats = statisticsService.calculateStatistics(workouts, [], statsTimeframe, undefined, [], undefined)
        setStatsData(stats)
      } catch (error) {
        console.error('Error calculating statistics:', error)
      } finally {
        setStatsLoading(false)
      }
    }
    
    calculateStats()
  }, [workouts, statsTimeframe])

  // Separate active goals into long-term and short-term (only on client); achieved goals get their own section
  const activeProcessGoals = processGoals.filter(goal => !isGoalAchieved(goal))
  const activeProjectGoals = projectGoals.filter(goal => !isGoalAchieved(goal))

  const longTermGoals = isClient ? activeProcessGoals.filter(goal => 
    isLongTerm(goal.timeframeValue, goal.timeframeUnit)
  ) : []
  
  const shortTermGoals = isClient ? activeProcessGoals.filter(goal => 
    !isLongTerm(goal.timeframeValue, goal.timeframeUnit)
  ) : []

  const goalById = new Map(goals.map(goal => [goal.id, goal]))
  // The goal being edited in the open sheet, as far as choosing its parent goes
  const processDraftShape = { kind: 'process' as const, timeframeValue, timeframeUnit }
  const projectDraftShape = { kind: 'project' as const }
  // Long-term goals a goal can be part of: longer than it (so never one of its own subgoals);
  // the current parent stays listed even once it's achieved
  const parentOptions = (selfId: string | null, draft: typeof processDraftShape | typeof projectDraftShape) =>
    processGoals.filter(goal =>
      canBeParent(goal)
      && goal.id !== selfId
      && fitsUnder(goal, draft)
      && (!isGoalAchieved(goal) || goal.id === parentGoalId))
  // Shortening a goal unlinks the subgoals that no longer fit under it (all of them if it becomes short-term)
  const draftIsLongTerm = isLongTerm(timeframeValue, timeframeUnit)
  const subgoalsToUnlink = editingProcessGoalId
    ? subgoalsOf(goals, editingProcessGoalId).filter(sub => !draftIsLongTerm || !fitsUnder(processDraftShape, sub)).length
    : 0

  const achievedGoals = [
    ...processGoals.filter(isGoalAchieved).map(goal => ({ kind: 'process' as const, goal })),
    ...projectGoals.filter(isGoalAchieved).map(goal => ({ kind: 'project' as const, goal })),
  ].sort((a, b) => b.goal.achievedAt!.localeCompare(a.goal.achievedAt!))

  const resetProcessForm = () => {
    setEditingProcessGoalId(null)
    setTimeframeValue('1')
    setTimeframeUnit('weeks')
    setStartDate('')
    setGoalDescription('')
    setParentGoalId('')
    setAchievedDate('')
  }

  const resetProjectForm = () => {
    setEditingProjectGoalId(null)
    setClimbingType('route')
    setRouteGrade('')
    setGradeSystem('french')
    setRouteName('')
    setSectorLocation('')
    setParentGoalId('')
    setAchievedDate('')
  }

  const closeProcessSheet = () => {
    setProcessSheetOpen(false)
    resetProcessForm()
  }

  const closeProjectSheet = () => {
    setProjectSheetOpen(false)
    resetProjectForm()
  }

  const saveGoal = async (id: string | null, draft: GoalDraft, close: () => void) => {
    setIsSavingGoal(true)
    try {
      if (id) await updateGoal(id, draft)
      else await createGoal(draft)
      close()
    } catch (error) {
      handleError(error, 'Failed to save goal')
    } finally {
      setIsSavingGoal(false)
    }
  }

  const handleAddGoal = () => {
    if (!goalDescription.trim()) return
    saveGoal(editingProcessGoalId, {
      kind: 'process',
      timeframeValue,
      timeframeUnit,
      startDate,
      goalDescription,
      // A parent that's no longer longer than this goal (its timeframe was changed) is dropped
      parentGoalId: parentOptions(editingProcessGoalId, processDraftShape).some(goal => goal.id === parentGoalId)
        ? parentGoalId
        : null,
      achievedAt: editingProcessGoalId ? achievedDate || null : null,
    }, closeProcessSheet)
  }

  const handleEditProcessGoal = (goalId: string) => {
    const goal = processGoals.find(g => g.id === goalId)
    if (goal) {
      setTimeframeValue(goal.timeframeValue)
      setTimeframeUnit(goal.timeframeUnit)
      setStartDate(goal.startDate)
      setGoalDescription(goal.goalDescription)
      setParentGoalId(goal.parentGoalId || '')
      setAchievedDate(goal.achievedAt || '')
      setEditingProcessGoalId(goalId)
      setProcessSheetOpen(true)
    }
  }

  const handleAddRouteGoal = () => {
    if (!routeGrade || !routeName.trim() || !sectorLocation.trim()) return
    saveGoal(editingProjectGoalId, {
      kind: 'project',
      climbingType,
      gradeSystem,
      routeGrade,
      routeName,
      sectorLocation,
      parentGoalId: parentGoalId || null,
      achievedAt: editingProjectGoalId ? achievedDate || null : null,
    }, closeProjectSheet)
  }

  const handleEditProjectGoal = (goalId: string) => {
    const goal = projectGoals.find(g => g.id === goalId)
    if (goal) {
      setClimbingType(goal.climbingType)
      setGradeSystem(goal.gradeSystem)
      setRouteGrade(goal.routeGrade)
      setRouteName(goal.routeName)
      setSectorLocation(goal.sectorLocation)
      setParentGoalId(goal.parentGoalId || '')
      setAchievedDate(goal.achievedAt || '')
      setEditingProjectGoalId(goalId)
      setProjectSheetOpen(true)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingGoal) return
    try {
      await deleteGoal(deletingGoal.id)
      if (editingProcessGoalId === deletingGoal.id) resetProcessForm()
      if (editingProjectGoalId === deletingGoal.id) resetProjectForm()
    } catch (error) {
      handleError(error, 'Failed to delete goal')
    }
    setDeletingGoal(null)
  }

  // All subgoals achieved: the user confirms the long-term goal is achieved too (never automatic)
  const markAchievedToday = async (goal: ProcessGoal) => {
    try {
      const { id, createdAt, ...draft } = goal
      void createdAt
      await updateGoal(id, { ...draft, achievedAt: toLocalDateString() })
    } catch (error) {
      handleError(error, 'Failed to save goal')
    }
  }

  // Get available grade systems based on climbing type
  const getAvailableGradeSystems = (type: string) => {
    if (type === 'boulder') {
      return [
        { value: 'french', label: t('strongMind.frenchGrades') || 'French (6a, 7b, etc.)' },
        { value: 'american', label: t('strongMind.americanBoulderGrades') || 'American (V0, V8, etc.)' }
      ]
    } else { // route
      return [
        { value: 'french', label: t('strongMind.frenchGrades') || 'French (6a, 7b, etc.)' },
        { value: 'polish', label: t('strongMind.polishGrades') || 'Polish (VI.1, VI.2, etc.)' },
        { value: 'american', label: t('strongMind.americanRouteGrades') || 'American (5.10a, 5.12b, etc.)' }
      ]
    }
  }

  const getGradeOptions = (system: string, type: string) => gradeOptions(system, type === 'boulder' ? 'boulder' : 'route')

  const formatShortDate = (value: string) =>
    new Date(value).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  const formatFullDate = (value: string) =>
    new Date(value).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const timeframeLabel = (value: string, unit: string) =>
    `${value} ${(t(`strongMind.${unit}`) || unit).toLowerCase()}`
  const workoutTypeLabel = (type: string) =>
    typeLabelKey[type] ? t(`training.types.${typeLabelKey[type]}`) || type : type

  const header = (
    <h1 className="flex items-center gap-2.5 text-[28px] font-extrabold leading-tight text-uc-text">
      <Icon name="strong-mind" size={28} className="text-uc-primary" />
      {t('strongMind.title') || 'Strong Mind'}
    </h1>
  )

  // Show loading state until client-side hydration is complete and the goals are loaded
  if (!isClient || goalsLoading) {
    return (
      <div className="min-h-screen bg-uc-bg">
        <div className="mx-auto max-w-[1120px] px-5 py-6 lg:px-8 lg:py-8">
          {header}
          <SkeletonRows />
        </div>
      </div>
    )
  }

  const editDeleteButtons = (kind: GoalKind, id: string) => (
    <div className="flex shrink-0 -mr-2 -mt-2">
      <button
        type="button"
        onClick={() => (kind === 'process' ? handleEditProcessGoal(id) : handleEditProjectGoal(id))}
        aria-label={t('common.edit') || 'Edit'}
        className="inline-flex size-11 items-center justify-center rounded-uc-input text-uc-text-muted hover:bg-uc-elevated hover:text-uc-text"
      >
        <Icon name="edit" />
      </button>
      <button
        type="button"
        onClick={() => setDeletingGoal({ kind, id })}
        aria-label={t('common.delete') || 'Delete'}
        className="inline-flex size-11 items-center justify-center rounded-uc-input text-uc-text-muted hover:bg-uc-elevated hover:text-uc-error"
      >
        <Icon name="delete" />
      </button>
    </div>
  )

  const projectGradeBadge = (goal: ProjectGoal) => (
    <span
      className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-xl px-1.5 text-[17px] font-extrabold text-uc-chip-ink uc-num ${
        workoutBg[goal.climbingType === 'boulder' ? 'BOULDERING' : 'LEAD_ARTIFICIAL']
      }`}
    >
      {goal.routeGrade}
    </span>
  )

  const projectTypeLabel = (goal: ProjectGoal) =>
    goal.climbingType === 'boulder' ? (t('strongMind.boulder') || 'Boulder') : (t('strongMind.route') || 'Route')

  // Shown in both edit sheets: mark the goal achieved (or not) and pick the date
  const achievedField = (
    <div>
      <ChoiceChip
        selected={!!achievedDate}
        onClick={() => setAchievedDate(achievedDate ? '' : toLocalDateString())}
      >
        <Icon name="achieved" size={18} /> {t('strongMind.goalAchieved') || 'Goal achieved'}
      </ChoiceChip>
      {achievedDate && (
        <div className="mt-3">
          <Label htmlFor="goal-achieved-date">{t('strongMind.achievedDate') || 'Date achieved'}</Label>
          <Input id="goal-achieved-date" type="date" value={achievedDate} onChange={(e) => setAchievedDate(e.target.value)} />
        </div>
      )}
    </div>
  )

  const goalTitle = (goal: Goal) =>
    goal.kind === 'process' ? goal.goalDescription : `${goal.routeGrade} ${goal.routeName}`

  // "Part of: <long-term goal>" on a subgoal
  const partOfLine = (goal: Goal) => {
    const parent = goal.parentGoalId ? goalById.get(goal.parentGoalId) : undefined
    if (!parent) return null
    return (
      <p className="mt-2 flex items-start gap-1.5 text-[13px] text-uc-text-muted">
        <Icon name="goal" size={16} className="mt-px shrink-0" />
        <span className="min-w-0">
          {t('strongMind.partOf') || 'Part of'}: <span className="font-semibold text-uc-text">{goalTitle(parent)}</span>
        </span>
      </p>
    )
  }

  // Long-term goal: its subgoals with how many are achieved, and the "mark achieved?" suggestion once all are
  const subgoalSteps = (goal: ProcessGoal) => {
    const subgoals = subgoalsOf(goals, goal.id)
    if (subgoals.length === 0) return null
    const achievedCount = subgoals.filter(isGoalAchieved).length
    return (
      <div className="mt-3 rounded-xl bg-uc-elevated p-3">
        <div className="flex items-center justify-between gap-2">
          <Overline>{t('strongMind.subgoals') || 'Subgoals'}</Overline>
          <span className="text-[13px] font-bold text-uc-text-muted uc-num">
            {t('strongMind.subgoalsAchieved', { achieved: String(achievedCount), total: String(subgoals.length) })
              || `${achievedCount}/${subgoals.length} achieved`}
          </span>
        </div>
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-uc-border"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={subgoals.length}
          aria-valuenow={achievedCount}
        >
          <div className="h-full rounded-full bg-uc-success" style={{ width: `${(achievedCount / subgoals.length) * 100}%` }} />
        </div>
        <ul className="mt-2 space-y-1">
          {subgoals.map(subgoal => {
            const done = isGoalAchieved(subgoal)
            return (
              <li key={subgoal.id} className="flex items-start gap-2 py-1 text-[14px] leading-5">
                <Icon
                  name={done ? 'success' : subgoal.kind === 'project' ? 'type-lead-rock' : 'goal'}
                  size={18}
                  className={`mt-px shrink-0 ${done ? 'text-uc-success' : 'text-uc-text-muted'}`}
                />
                <span className={`min-w-0 flex-1 ${done ? 'text-uc-text-muted' : 'font-semibold text-uc-text'}`}>
                  {goalTitle(subgoal)}
                </span>
              </li>
            )
          })}
        </ul>
        {shouldSuggestAchieved(goal, goals) && (
          <div className="mt-3 rounded-xl bg-uc-success-bg p-3">
            <p className="text-[14px] font-semibold text-uc-success">
              {t('strongMind.allSubgoalsAchieved') || 'All subgoals are achieved. Have you reached this goal too?'}
            </p>
            <Button variant="tonal" className="mt-2" onClick={() => markAchievedToday(goal)}>
              <Icon name="achieved" size={18} /> {t('strongMind.confirmGoalAchieved') || 'Mark as achieved'}
            </Button>
          </div>
        )}
      </div>
    )
  }

  // Both sheets: pick the long-term goal this one is a step towards
  const parentSelect = (id: string, selfId: string | null, draft: typeof processDraftShape | typeof projectDraftShape) => {
    const options = parentOptions(selfId, draft)
    const value = options.some(goal => goal.id === parentGoalId) ? parentGoalId : ''
    return (
      <div>
        <Label htmlFor={id}>{t('strongMind.parentGoal') || 'Part of long-term goal (optional)'}</Label>
        <Select id={id} value={value} onChange={(e) => setParentGoalId(e.target.value)}>
          <option value="">{t('strongMind.noParentGoal') || 'Not part of a long-term goal'}</option>
          {options.map(goal => (
            <option key={goal.id} value={goal.id}>
              {timeframeLabel(goal.timeframeValue, goal.timeframeUnit)}: {goal.goalDescription}
            </option>
          ))}
          {options.length === 0 && (
            <option disabled>
              {draft.kind === 'process' && isLongTerm(draft.timeframeValue, draft.timeframeUnit)
                ? t('strongMind.noLongerGoalsToLink') || 'No longer goals yet'
                : t('strongMind.noLongTermGoalsToLink') || 'No long-term goals yet'}
            </option>
          )}
        </Select>
      </div>
    )
  }

  const renderProcessGoals = (goals: typeof processGoals, title: string, emptyText: string) => (
    <div>
      <Overline className="mb-2 mt-4">
        {title} <span className="uc-num">({goals.length})</span>
      </Overline>
      {goals.length === 0 ? (
        <p className="rounded-uc-card border border-dashed border-uc-border px-4 py-5 text-center text-sm text-uc-text-muted">
          {emptyText}
        </p>
      ) : (
        <div className="space-y-3">
          {goals.map(goal => (
            <Card key={goal.id}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap text-[17px] font-bold leading-6 text-uc-text">{goal.goalDescription}</p>
                  <p className="mt-1 text-[13px] font-semibold text-uc-text-muted uc-num">
                    {timeframeLabel(goal.timeframeValue, goal.timeframeUnit)}
                    {goal.startDate && <> · {t('strongMind.startingFrom') || 'starting from'} {formatShortDate(goal.startDate)}</>}
                  </p>
                </div>
                {editDeleteButtons('process', goal.id)}
              </div>
              {partOfLine(goal)}
              {canBeParent(goal) && subgoalSteps(goal)}
              <GoalProgressDisplay goalId={goal.id} goalType="process" goalName={goal.goalDescription} />
            </Card>
          ))}
        </div>
      )}
    </div>
  )

  const gratitudeCard = (workout: typeof gratitudeWorkouts[number], kind: 'gratitude' | 'improvements') => (
    <Card key={`${kind}-${workout.id}`} className="flex flex-col gap-2">
      <Icon
        name={kind === 'gratitude' ? 'gratitude' : 'improve'}
        className={kind === 'gratitude' ? 'text-uc-accent-text' : 'text-uc-primary'}
      />
      <p className="flex-1 whitespace-pre-wrap text-[15px] font-semibold leading-snug text-uc-text">
        {kind === 'gratitude' ? workout.gratitude : workout.improvements}
      </p>
      <p className="text-[12px] font-semibold text-uc-text-muted">
        {formatShortDate(workout.startTime)} · {workoutTypeLabel(workout.type)}
        {workout.sector && <> · <Icon name="event-trip" size={13} className="inline -mt-0.5" /> {workout.sector}</>}
      </p>
    </Card>
  )

  const renderGratitudeSection = (kind: 'gratitude' | 'improvements') => {
    const entries = gratitudeWorkouts.filter(w => (kind === 'gratitude' ? w.gratitude : w.improvements))
    const isGratitude = kind === 'gratitude'
    return (
      <section>
        <Overline className="mb-2 flex items-center gap-1.5">
          <Icon name={isGratitude ? 'gratitude' : 'improve'} size={16} />
          {isGratitude
            ? (t('strongMind.gratefulFor') || '3 things I am grateful for')
            : (t('strongMind.improvements') || '3 things to do better next time')}
        </Overline>
        {entries.length === 0 ? (
          <Card className="border-dashed">
            <EmptyState
              icon={<Icon name={isGratitude ? 'gratitude' : 'improve'} size={28} />}
              title={isGratitude
                ? (t('strongMind.noGratitude') || 'No gratitude entries yet')
                : (t('strongMind.noImprovements') || 'No improvement notes yet')}
              description={isGratitude
                ? (t('strongMind.noGratitudeDescription') || 'Start adding gratitude notes to your workouts to reflect on what you\'re thankful for in your training journey.')
                : (t('strongMind.noImprovementsDescription') || 'Track what you\'re working on improving in your workouts. Add improvement notes to see your progress over time.')}
              action={
                <a href="/workouts" className={buttonClasses('accent')}>
                  {isGratitude
                    ? (t('strongMind.addGratitude') || 'Add Gratitude to Workout')
                    : (t('strongMind.addImprovements') || 'Add Improvements to Workout')}
                </a>
              }
            />
          </Card>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {entries.map(workout => gratitudeCard(workout, kind))}
          </div>
        )}
      </section>
    )
  }

  return (
    <div className="min-h-screen bg-uc-bg">
      <div className="mx-auto max-w-[1120px] px-5 py-6 lg:px-8 lg:py-8">
        {header}
        <p className="mt-1 mb-5 text-sm text-uc-text-muted">
          {t('strongMind.description') || 'Set your climbing goals and track your mental journey'}
        </p>

        <SegmentedControl
          className="mb-5 lg:max-w-xl"
          ariaLabel={t('strongMind.title') || 'Strong Mind'}
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { value: 'goals', label: t('strongMind.goals') || 'Goals' },
            { value: 'gratitude', label: t('strongMind.gratitudeAndImprovements') || 'Gratitude & Improvements' },
            { value: 'statistics', label: t('strongMind.statistics') || 'Statistics' },
          ]}
        />

        {/* Goals */}
        {activeTab === 'goals' && (
          <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
            {/* Process goals */}
            <section>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-extrabold text-uc-text">{t('strongMind.processGoals') || 'Process Goals'}</h2>
                <Button variant="tonal" onClick={() => { resetProcessForm(); setProcessSheetOpen(true) }}>
                  + {t('common.add') || 'Add'}
                </Button>
              </div>
              <p className="mt-1 text-[13px] text-uc-text-muted">
                {t('strongMind.processGoalsDescription') || 'Goals that support your climbing development'}
              </p>
              {renderProcessGoals(
                longTermGoals,
                t('strongMind.longTermGoals') || 'Long-term Goals',
                t('strongMind.noLongTermGoals') || 'No long-term goals set yet. Add your first goal above!',
              )}
              {renderProcessGoals(
                shortTermGoals,
                t('strongMind.shortTermGoals') || 'Short-term Goals',
                t('strongMind.noShortTermGoals') || 'No short-term goals set yet. Add your first goal above!',
              )}
            </section>

            {/* Project goals */}
            <section>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-extrabold text-uc-text">
                  {t('strongMind.projectGoals') || 'Project Goals'} <span className="text-uc-text-muted uc-num">({activeProjectGoals.length})</span>
                </h2>
                <Button variant="tonal" onClick={() => { resetProjectForm(); setProjectSheetOpen(true) }}>
                  + {t('common.add') || 'Add'}
                </Button>
              </div>
              <p className="mt-1 mb-4 text-[13px] text-uc-text-muted">
                {t('strongMind.projectGoalsSubtitle') || 'Specific routes or boulders that support achieving your process goals'}
              </p>
              {activeProjectGoals.length === 0 ? (
                <p className="rounded-uc-card border border-dashed border-uc-border px-4 py-5 text-center text-sm text-uc-text-muted">
                  {t('strongMind.noProjectGoals') || 'No project goals set yet. Add your first project goal above!'}
                </p>
              ) : (
                <div className="space-y-3">
                  {activeProjectGoals.map(goal => {
                    return (
                      <Card key={goal.id}>
                        <div className="flex items-start gap-3">
                          {projectGradeBadge(goal)}
                          <div className="min-w-0 flex-1">
                            <p className="text-[17px] font-bold leading-6 text-uc-text">{goal.routeName}</p>
                            <p className="text-[13px] font-semibold text-uc-text-muted">
                              {projectTypeLabel(goal)}
                              {' · '}
                              {goal.sectorLocation}
                            </p>
                          </div>
                          {editDeleteButtons('project', goal.id)}
                        </div>
                        {partOfLine(goal)}
                        <GoalProgressDisplay goalId={goal.id} goalType="project" goalName={`${goal.routeGrade} ${goal.routeName}`} />
                      </Card>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Achieved goals */}
            <section className="lg:col-span-2">
              <h2 className="flex items-center gap-2 text-xl font-extrabold text-uc-text">
                <Icon name="achieved" className="text-uc-success" />
                {t('strongMind.achievedGoals') || 'Achieved Goals'} <span className="text-uc-text-muted uc-num">({achievedGoals.length})</span>
              </h2>
              <p className="mt-1 mb-4 text-[13px] text-uc-text-muted">
                {t('strongMind.achievedGoalsDescription') || 'Mark a goal as achieved during a workout or when editing it'}
              </p>
              {achievedGoals.length === 0 ? (
                <p className="rounded-uc-card border border-dashed border-uc-border px-4 py-5 text-center text-sm text-uc-text-muted">
                  {t('strongMind.noAchievedGoals') || 'No achieved goals yet.'}
                </p>
              ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                  {achievedGoals.map(({ kind, goal }) => (
                    <Card key={goal.id}>
                      <div className="flex items-start gap-3">
                        {kind === 'project' && projectGradeBadge(goal as ProjectGoal)}
                        <div className="min-w-0 flex-1">
                          {kind === 'project' ? (
                            <>
                              <p className="text-[17px] font-bold leading-6 text-uc-text">{(goal as ProjectGoal).routeName}</p>
                              <p className="text-[13px] font-semibold text-uc-text-muted">
                                {projectTypeLabel(goal as ProjectGoal)} · {(goal as ProjectGoal).sectorLocation}
                              </p>
                            </>
                          ) : (
                            <>
                              <p className="whitespace-pre-wrap text-[17px] font-bold leading-6 text-uc-text">{(goal as ProcessGoal).goalDescription}</p>
                              <p className="text-[13px] font-semibold text-uc-text-muted uc-num">
                                {t('strongMind.processGoal') || 'Process goal'} · {timeframeLabel((goal as ProcessGoal).timeframeValue, (goal as ProcessGoal).timeframeUnit)}
                              </p>
                            </>
                          )}
                        </div>
                        {editDeleteButtons(kind, goal.id)}
                      </div>
                      {partOfLine(goal)}
                      <p className="mt-2">
                        <span className="inline-flex min-h-7 items-center gap-1.5 rounded-uc-chip bg-uc-success-bg px-2.5 text-[13px] font-bold text-uc-success uc-num">
                          <Icon name="achieved" size={16} />
                          {t('strongMind.achievedOn', { date: formatFullDate(goal.achievedAt!) }) || `Achieved ${formatFullDate(goal.achievedAt!)}`}
                        </span>
                      </p>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Gratitude & Improvements */}
        {activeTab === 'gratitude' && (
          <div className="space-y-6">
            <p className="text-sm text-uc-text-muted">
              {t('strongMind.gratitudeDescription') || 'Reflect on your recent workouts and what you\'re grateful for'}
            </p>
            <div className="flex flex-wrap gap-2">
              <ChoiceChip selected={gratitudeFilter === 'all'} onClick={() => setGratitudeFilter('all')}>
                {t('common.all') || 'All'}
              </ChoiceChip>
              <ChoiceChip selected={gratitudeFilter === 'gratitude'} onClick={() => setGratitudeFilter('gratitude')}>
                <Icon name="gratitude" size={16} /> {t('strongMind.gratitude') || 'Gratitude'}
              </ChoiceChip>
              <ChoiceChip selected={gratitudeFilter === 'improvements'} onClick={() => setGratitudeFilter('improvements')}>
                <Icon name="improve" size={16} /> {t('stats.improvementsShort') || 'Improvements'}
              </ChoiceChip>
            </div>
            {gratitudeFilter !== 'improvements' && renderGratitudeSection('gratitude')}
            {gratitudeFilter !== 'gratitude' && renderGratitudeSection('improvements')}
          </div>
        )}

        {/* Statistics */}
        {activeTab === 'statistics' && (
          <div className="space-y-4">
            <div className="lg:max-w-sm">
              <Overline as="label" htmlFor="strong-mind-timeframe" className="mb-2 block">
                {t('stats.timeframe') || 'Timeframe'}
              </Overline>
              <Select
                id="strong-mind-timeframe"
                value={statsTimeframe}
                onChange={(e) => setStatsTimeframe(e.target.value as TimeFrame)}
              >
                <option value="1week">{t('stats.1week') || '1 Week'}</option>
                <option value="1month">{t('stats.1month') || '1 Month'}</option>
                <option value="3months">{t('stats.3months') || '3 Months'}</option>
                <option value="6months">{t('stats.6months') || '6 Months'}</option>
                <option value="1year">{t('stats.1year') || '1 Year'}</option>
                <option value="all">{t('stats.allTime') || 'All Time'}</option>
              </Select>
            </div>

            {statsLoading ? (
              <SkeletonRows />
            ) : statsData ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <h3 className="mb-3 flex items-center gap-2 text-[17px] font-extrabold text-uc-text">
                    <Icon name="type-mental" className="text-uc-workout-mental" />
                    {t('stats.mentalSessions')}
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <MiniStat value={statsData.mentalSessions.totalSessions} label={t('stats.totalSessions')} />
                    {statsData.mentalSessions.totalSessions > 0 ? (
                      <>
                        <MiniStat value={statsData.mentalSessions.averageFocusLevel} label={t('stats.avgFocusLevel')} />
                        <MiniStat value={statsData.mentalSessions.daysSinceLastSession} label={t('stats.daysSinceLast')} />
                        <MiniStat value={statsData.mentalSessions.practiceTypes.meditation} label={t('stats.meditation')} />
                      </>
                    ) : (
                      <EmptyNote>{t('strongMind.noMentalSessions') || 'No mental practice sessions in this period'}</EmptyNote>
                    )}
                  </div>
                </Card>

                <Card>
                  <h3 className="mb-3 flex items-center gap-2 text-[17px] font-extrabold text-uc-text">
                    <Icon name="falls" className="text-uc-primary" />
                    {t('stats.fallsTracking')}
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <MiniStat value={statsData.falls.totalFalls} label={t('stats.totalFalls')} />
                    <MiniStat value={statsData.falls.totalClimbingSessions} label={t('stats.climbingSessions')} />
                    {statsData.falls.totalFalls > 0 ? (
                      <>
                        <MiniStat value={statsData.falls.fallsPerSession} label={t('stats.fallsPerSession')} />
                        <MiniStat value={statsData.falls.daysSinceLastFall} label={t('stats.daysSinceLastFall')} />
                      </>
                    ) : (
                      <EmptyNote span>{t('strongMind.noFalls') || 'No falls in this period'}</EmptyNote>
                    )}
                  </div>
                </Card>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Process goal form */}
      <BottomSheet
        isOpen={processSheetOpen}
        onClose={closeProcessSheet}
        dismissible={false}
        closeLabel={t('common.close') || 'Close'}
        title={editingProcessGoalId ? (t('strongMind.editGoal') || 'Edit Goal') : (t('strongMind.addNewGoal') || 'Add New Goal')}
        footer={
          <div className="flex gap-3">
            <Button variant="ghost" size="lg" className="flex-1" onClick={closeProcessSheet}>
              {t('common.cancel') || 'Cancel'}
            </Button>
            <Button
              variant="accent"
              size="lg"
              className="flex-[1.4]"
              onClick={handleAddGoal}
              isLoading={isSavingGoal}
              disabled={!goalDescription.trim() || !startDate || isSavingGoal}
            >
              {editingProcessGoalId ? (t('common.save') || 'Save') : (t('strongMind.addGoal') || 'Add Goal')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <Label htmlFor="process-goal-description">{t('strongMind.goalDescription') || 'Goal Description'}</Label>
            <Textarea
              id="process-goal-description"
              value={goalDescription}
              onChange={(e) => setGoalDescription(e.target.value)}
              placeholder={t('strongMind.goalPlaceholder') || 'Describe your goal in detail...'}
              rows={3}
            />
          </div>
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
            <div>
              <Label htmlFor="process-goal-duration">{t('strongMind.duration') || 'Duration'}</Label>
              <Select
                id="process-goal-duration"
                value={timeframeValue}
                onChange={(e) => setTimeframeValue(e.target.value)}
                className="uc-num"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map(num => (
                  <option key={num} value={num.toString()}>{num}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="process-goal-unit">{t('strongMind.unit') || 'Unit'}</Label>
              <Select id="process-goal-unit" value={timeframeUnit} onChange={(e) => setTimeframeUnit(e.target.value)}>
                <option value="days">{t('strongMind.days') || 'Days'}</option>
                <option value="weeks">{t('strongMind.weeks') || 'Weeks'}</option>
                <option value="months">{t('strongMind.months') || 'Months'}</option>
                <option value="quarters">{t('strongMind.quarters') || 'Quarters'}</option>
                <option value="year">{t('strongMind.year') || 'Year'}</option>
                <option value="years">{t('strongMind.years') || 'Years'}</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="process-goal-start">{t('strongMind.startDate') || 'Start Date'}</Label>
            <Input id="process-goal-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div>
            <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-uc-text-muted">
              {t('strongMind.classifiedAs') || 'Classified as'}
              <Chip
                className={isLongTerm(timeframeValue, timeframeUnit) ? 'bg-uc-primary text-uc-on-primary' : ''}
              >
                {isLongTerm(timeframeValue, timeframeUnit)
                  ? t('strongMind.longTerm') || 'Long-term'
                  : t('strongMind.shortTerm') || 'Short-term'}
              </Chip>
            </p>
            <p className="mt-1.5 text-[12px] text-uc-text-muted">
              {t('strongMind.longTermTooltip') || 'Timeframes ≥3 months, quarters, or years are considered long-term'}
            </p>
            {subgoalsToUnlink > 0 && (
              <p className="mt-2 flex items-start gap-1.5 text-[13px] font-semibold text-uc-warning">
                <Icon name="warning" size={16} className="mt-px shrink-0" />
                {tPlural(draftIsLongTerm ? 'strongMind.longerSubgoalsWillBeUnlinked' : 'strongMind.subgoalsWillBeUnlinked', subgoalsToUnlink)}
              </p>
            )}
          </div>
          {parentSelect('process-goal-parent', editingProcessGoalId, processDraftShape)}
          {editingProcessGoalId && achievedField}
        </div>
      </BottomSheet>

      {/* Project goal form */}
      <BottomSheet
        isOpen={projectSheetOpen}
        onClose={closeProjectSheet}
        dismissible={false}
        closeLabel={t('common.close') || 'Close'}
        title={editingProjectGoalId ? (t('strongMind.editProjectGoal') || 'Edit Project Goal') : (t('strongMind.addNewProjectGoal') || 'Add New Project Goal')}
        footer={
          <div className="flex gap-3">
            <Button variant="ghost" size="lg" className="flex-1" onClick={closeProjectSheet}>
              {t('common.cancel') || 'Cancel'}
            </Button>
            <Button
              variant="accent"
              size="lg"
              className="flex-[1.4]"
              onClick={handleAddRouteGoal}
              isLoading={isSavingGoal}
              disabled={!routeGrade || !routeName.trim() || !sectorLocation.trim() || isSavingGoal}
            >
              {editingProjectGoalId ? (t('common.save') || 'Save') : (t('strongMind.addProjectGoal') || 'Add Project Goal')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <Label>{t('strongMind.climbingType') || 'Climbing Type'}</Label>
            <SegmentedControl
              ariaLabel={t('strongMind.climbingType') || 'Climbing Type'}
              value={climbingType}
              onChange={(value) => {
                setClimbingType(value)
                setRouteGrade('') // Reset grade when type changes
              }}
              options={[
                { value: 'route', label: t('strongMind.route') || 'Route' },
                { value: 'boulder', label: t('strongMind.boulder') || 'Boulder' },
              ]}
            />
          </div>
          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
            <div>
              <Label htmlFor="project-goal-system">{t('strongMind.gradeSystem') || 'Grade System'}</Label>
              <Select
                id="project-goal-system"
                value={gradeSystem}
                onChange={(e) => {
                  setGradeSystem(e.target.value)
                  setRouteGrade('') // Reset grade when system changes
                }}
              >
                {getAvailableGradeSystems(climbingType).map(system => (
                  <option key={system.value} value={system.value}>{system.label}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="project-goal-grade">{t('strongMind.grade') || 'Grade'}</Label>
              <Select id="project-goal-grade" value={routeGrade} onChange={(e) => setRouteGrade(e.target.value)} className="uc-num">
                <option value="">{t('strongMind.selectGrade') || 'Select grade...'}</option>
                {getGradeOptions(gradeSystem, climbingType).map(grade => (
                  <option key={grade} value={grade}>{grade}</option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="project-goal-name">
              {climbingType === 'boulder' ? (t('strongMind.boulderName') || 'Boulder Name') : (t('strongMind.routeName') || 'Route Name')}
            </Label>
            <Input
              id="project-goal-name"
              value={routeName}
              onChange={(e) => setRouteName(e.target.value)}
              placeholder={climbingType === 'boulder'
                ? (t('strongMind.boulderNamePlaceholder') || 'Enter boulder name (e.g., "The Mandala", "Dreamtime")...')
                : (t('strongMind.routeNamePlaceholder') || 'Enter route name (e.g., "La Dura Dura", "Action Directe")...')}
            />
          </div>
          <div>
            <Label htmlFor="project-goal-sector">{t('strongMind.sectorLocation') || 'Sector/Location'}</Label>
            <Input
              id="project-goal-sector"
              value={sectorLocation}
              onChange={(e) => setSectorLocation(e.target.value)}
              placeholder={t('strongMind.sectorLocationPlaceholder') || 'Enter sector and location (e.g., "Ceuse, France", "Stanage, UK")...'}
            />
          </div>
          {parentSelect('project-goal-parent', editingProjectGoalId, projectDraftShape)}
          {editingProjectGoalId && achievedField}
        </div>
      </BottomSheet>

      <ConfirmationDialog
        isOpen={!!deletingGoal}
        onClose={() => setDeletingGoal(null)}
        onConfirm={handleConfirmDelete}
        title={t('strongMind.deleteGoalTitle') || 'Delete goal?'}
        message={deletingGoal && subgoalsOf(goals, deletingGoal.id).length > 0
          ? (t('strongMind.deleteParentGoalConfirm') || 'Are you sure you want to delete this goal? Its subgoals stay as standalone goals.')
          : (t('strongMind.deleteGoalConfirm') || 'Are you sure you want to delete this goal?')}
        confirmText={t('common.delete') || 'Delete'}
        cancelText={t('common.cancel') || 'Cancel'}
        variant="danger"
      />
    </div>
  )
}

const MiniStat = ({ value, label }: { value: number | string; label: string }) => (
  <div className="rounded-xl bg-uc-elevated p-3">
    <p className="text-[22px] font-extrabold leading-7 text-uc-text uc-num">{value}</p>
    <p className="text-[13px] font-semibold text-uc-text-muted">{label}</p>
  </div>
)

const EmptyNote = ({ children, span = false }: { children: ReactNode; span?: boolean }) => (
  <p
    className={`flex items-center justify-center rounded-xl border border-dashed border-uc-border p-3 text-center text-[13px] text-uc-text-muted ${
      span ? 'col-span-2' : ''
    }`}
  >
    {children}
  </p>
)
