// Strong Mind goals from /api/goals. On the first load on a device that still has goals in localStorage
// (from before goals moved to the database), those are imported once and kept under '<key>.imported' as a backup.

import { useCallback, useEffect, useState } from 'react'
import { useCsrfToken } from '@/hooks/useCsrfToken'
import { extractApiError } from '@/lib/errors'
import { Goal, ProcessGoal, ProjectGoal } from '@/lib/strong-mind-goals'

export type GoalDraft =
  | Omit<ProcessGoal, 'id' | 'createdAt'>
  | Omit<ProjectGoal, 'id' | 'createdAt'>

const LEGACY_KEYS = ['processGoals', 'projectGoals'] as const
// Last list fetched, so the workout form still offers goals offline
const CACHE_KEY = 'goalsCache'

const readStorage = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}

const writeStorage = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Storage blocked: the goals still come from the server
  }
}

// One import at a time, even when two components load goals together
let importPromise: Promise<Goal[] | null> | null = null

const importLegacyGoals = (getToken: () => Promise<string>): Promise<Goal[] | null> => {
  const [processGoals, projectGoals] = LEGACY_KEYS.map(key => {
    const value = readStorage(key)
    return Array.isArray(value) ? value : []
  })
  if (processGoals.length === 0 && projectGoals.length === 0) return Promise.resolve(null)

  importPromise ??= (async () => {
    try {
      const response = await fetch('/api/goals/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': await getToken() },
        credentials: 'include',
        body: JSON.stringify({ processGoals, projectGoals }),
      })
      if (!response.ok) throw await extractApiError(response)
      const result: { goals: Goal[] } = await response.json()
      for (const key of LEGACY_KEYS) {
        const raw = (() => { try { return localStorage.getItem(key) } catch { return null } })()
        if (raw !== null) writeStorage(`${key}.imported`, raw)
        writeStorage(key, null)
      }
      return result.goals
    } finally {
      importPromise = null
    }
  })()
  return importPromise
}

export function useGoals() {
  const { getToken } = useCsrfToken()
  const [goals, setGoals] = useState<Goal[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const store = (list: Goal[]) => {
    setGoals(list)
    writeStorage(CACHE_KEY, JSON.stringify(list))
  }

  const reload = useCallback(async () => {
    try {
      const imported = await importLegacyGoals(getToken).catch(error => {
        console.error('Error importing goals:', error)
        return null
      })
      if (imported) {
        store(imported)
        return
      }
      const response = await fetch('/api/goals', { credentials: 'include' })
      if (!response.ok) throw await extractApiError(response)
      store(await response.json())
    } catch (error) {
      console.error('Error loading goals:', error)
      const cached = readStorage(CACHE_KEY)
      if (Array.isArray(cached)) setGoals(cached)
    } finally {
      setIsLoading(false)
    }
  }, [getToken])

  useEffect(() => {
    reload()
  }, [reload])

  const send = useCallback(async (url: string, method: 'POST' | 'PUT' | 'DELETE', body?: GoalDraft) => {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': await getToken() },
      credentials: 'include',
      ...(body && { body: JSON.stringify(body) }),
    })
    if (!response.ok) throw await extractApiError(response)
    // Saving or deleting a goal can unlink its subgoals, so take the whole list again
    await reload()
  }, [getToken, reload])

  const createGoal = useCallback((draft: GoalDraft) => send('/api/goals', 'POST', draft), [send])
  const updateGoal = useCallback((id: string, draft: GoalDraft) => send(`/api/goals/${id}`, 'PUT', draft), [send])
  const deleteGoal = useCallback((id: string) => send(`/api/goals/${id}`, 'DELETE'), [send])

  const processGoals = goals.filter((goal): goal is ProcessGoal => goal.kind === 'process')
  const projectGoals = goals.filter((goal): goal is ProjectGoal => goal.kind === 'project')

  return { goals, processGoals, projectGoals, isLoading, reload, createGoal, updateGoal, deleteGoal }
}
