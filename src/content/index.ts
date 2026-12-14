import { EDUCATION, SKILLS } from './education'
import { FAITH, FAITH_IS_COMING_SOON, HOBBIES, VAULT } from './hobbies'
import { PROFILE } from './profile'
import { PROJECTS } from './projects'
import type { HobbyStation, HobbyStationId, ProjectEntry, WorkEntry } from './schema'
import { PATENT, WORK } from './work'

export { EDUCATION, FAITH, FAITH_IS_COMING_SOON, HOBBIES, PATENT, PROFILE, SKILLS, VAULT }
export type { WorkEntry, ProjectEntry }

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

/** "2026-09" → "Sep 2026". */
export function formatYearMonth(yearMonth: string): string {
  const [year, month] = yearMonth.split('-')
  const monthName = MONTH_NAMES[Number(month) - 1]
  if (year === undefined || monthName === undefined) {
    throw new Error(`Not a YYYY-MM month: "${yearMonth}"`)
  }
  return `${monthName} ${year}`
}

/** "Sep 2026 – Present", "Jun 2026 – Aug 2026". */
export function formatDateRange(entry: Pick<WorkEntry, 'start' | 'end'>): string {
  return `${formatYearMonth(entry.start)} – ${entry.end === null ? 'Present' : formatYearMonth(entry.end)}`
}

/** Newest first: by start month, then by end month (ongoing roles first). */
export function compareWorkNewestFirst(a: WorkEntry, b: WorkEntry): number {
  if (a.start !== b.start) {
    return a.start < b.start ? 1 : -1
  }
  const aEnd = a.end ?? '9999-12'
  const bEnd = b.end ?? '9999-12'
  return aEnd === bEnd ? 0 : aEnd < bEnd ? 1 : -1
}

/** The work slides, newest first. */
export const WORK_SLIDES: readonly WorkEntry[] = [...WORK].sort(compareWorkNewestFirst)

/** The project slides, newest first; projects from the same year keep their order in projects.ts. */
export const PROJECT_SLIDES: readonly ProjectEntry[] = [...PROJECTS].sort((a, b) => b.year - a.year)

export function hobbyStation(id: HobbyStationId): HobbyStation {
  const station = HOBBIES.stations.find((candidate) => candidate.id === id)
  if (station === undefined) {
    throw new Error(`hobbies.ts has no station "${id}"`)
  }
  return station
}
