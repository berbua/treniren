// Multi-day events: trips, deloads, illnesses, adaptations, and injuries with a range.
// The range lives in tripStartDate / tripEndDate. An injury or illness with a start but no end
// is still ongoing and runs up to today.

import { localDayNumber, storedDayNumber } from './date-utils'

const OPEN_ENDED_TYPES = ['INJURY', 'ILLNESS']

interface RangeLike {
  type: string
  date?: string | Date | null
  tripStartDate?: string | Date | null
  tripEndDate?: string | Date | null
}

/** Still ongoing: an injury or illness that has a start date but no end date yet. */
export const isOngoingEvent = (event: RangeLike) =>
  OPEN_ENDED_TYPES.includes(event.type) && !!event.tripStartDate && !event.tripEndDate

/**
 * First and last day (day numbers, see `storedDayNumber`) an event covers.
 * Single-day events (and injuries saved without a range) cover just their date.
 */
export function eventDayRange(event: RangeLike, today = localDayNumber()): { start: number; end: number } | null {
  if (event.tripStartDate) {
    const start = storedDayNumber(event.tripStartDate)
    if (event.tripEndDate) return { start, end: storedDayNumber(event.tripEndDate) }
    return { start, end: isOngoingEvent(event) ? Math.max(start, today) : start }
  }
  if (!event.date) return null
  const day = storedDayNumber(event.date)
  return { start: day, end: day }
}

/** Day numbers of every day inside events of the given types. */
function dayNumbersOf(events: RangeLike[], types: string[], today: number): Set<number> {
  const days = new Set<number>()
  events.forEach((event) => {
    if (!types.includes(event.type)) return
    // Deloads need both dates; illnesses may be ongoing
    if (event.type === 'DELOAD' && (!event.tripStartDate || !event.tripEndDate)) return
    if (event.type === 'ILLNESS' && !event.tripStartDate) return
    const range = eventDayRange(event, today)
    if (!range) return
    for (let day = range.start; day <= range.end; day++) days.add(day)
  })
  return days
}

/** Day numbers of every day inside a deload event. */
export function deloadDayNumbers(events: RangeLike[] = [], today = localDayNumber()): Set<number> {
  return dayNumbersOf(events, ['DELOAD'], today)
}

/**
 * Days off on purpose or because of being sick (deloads and illnesses): they pause the weekly
 * streak instead of breaking it and are left out of per-week averages.
 */
export function restDayNumbers(events: RangeLike[] = [], today = localDayNumber()): Set<number> {
  return dayNumbersOf(events, ['DELOAD', 'ILLNESS'], today)
}

/** Day numbers of every day of illness. */
export function sickDayNumbers(events: RangeLike[] = [], today = localDayNumber()): Set<number> {
  return dayNumbersOf(events, ['ILLNESS'], today)
}

/** The deload running today, as day N of M, or null. */
export function currentDeload<T extends RangeLike>(events: T[] = [], today = localDayNumber()) {
  for (const event of events) {
    if (event.type !== 'DELOAD' || !event.tripStartDate || !event.tripEndDate) continue
    const start = storedDayNumber(event.tripStartDate)
    const end = storedDayNumber(event.tripEndDate)
    if (today >= start && today <= end) return { event, day: today - start + 1, totalDays: end - start + 1 }
  }
  return null
}
