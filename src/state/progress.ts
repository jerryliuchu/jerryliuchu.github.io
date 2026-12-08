import { isDataCoreId, isRecordId, RECORD_IDS, type DataCoreId, type RecordId } from './ids'
import {
  isPlainObject,
  keepUnreadableCopy,
  parseStoredValue,
  readStoredValue,
  removeStored,
  STORAGE_PREFIX,
  writeStored,
  type StoredValue,
  type WriteResult,
} from './persistence'
import { isBetterResult, isPossibleResult } from './recordRules'

/**
 * The visitor's saved progress: the data cores they found and their personal bests. This module keeps its own
 * validated copy of both, the only source for what gets written and for whether a result is a new best. The store
 * shows a copy, so a value planted in the store from DevTools or the console is never saved.
 *
 * A visitor can have several lab tabs open. Each write reads storage again and adds only the new core or record to
 * what is there, and a storage event from another tab replaces this tab's copy (a removed key is a reset there).
 */

export type Bests = Partial<Record<RecordId, number>>

const COLLECTED_KEY = 'collected'
const BESTS_KEY = 'bests'

let bests: Bests = {}
let collected: DataCoreId[] = []
/** Progress made in this tab that storage hasn't taken yet (it was full or blocked); the next write tries again. */
let unsavedBests: Bests = {}
let unsavedCores: DataCoreId[] = []

/** Reads the saved progress, keeping every valid entry. */
export function loadProgress(): void {
  bests = bestsIn(readStoredValue(BESTS_KEY)) ?? {}
  collected = coresIn(readStoredValue(COLLECTED_KEY)) ?? []
  unsavedBests = {}
  unsavedCores = []
  console.info('lab.progress.loaded', { bests: Object.keys(bests).length, cores: collected.length })
}

/** A copy of this tab's bests, for display. */
export function savedBests(): Bests {
  return { ...bests }
}

/** A copy of the data cores found, in the order they were found. */
export function savedCores(): DataCoreId[] {
  return [...collected]
}

export type RecordOutcome =
  | { kind: 'impossible'; previous: number | null }
  | { kind: 'kept'; previous: number | null; isNewBest: boolean; write: WriteResult | null }

/** Takes a result the game produced, and saves it when it beats the best on record. */
export function saveRecord(id: RecordId, value: number): RecordOutcome {
  if (!isPossibleResult(id, value)) {
    return { kind: 'impossible', previous: bests[id] ?? null }
  }
  const stored = bestsIn(readStoredValue(BESTS_KEY))
  // When storage can't be read, this tab's own copy is all there is.
  const current = stored === null ? bests : withUnsavedBests(stored)
  const previous = current[id] ?? null
  const isNewBest = isBetterResult(id, value, previous)
  bests = current
  if (!isNewBest) {
    return { kind: 'kept', previous, isNewBest, write: null }
  }
  bests = { ...current, [id]: value }
  const write = writeStored(BESTS_KEY, bests)
  unsavedBests = write === 'saved' ? {} : { ...unsavedBests, [id]: value }
  return { kind: 'kept', previous, isNewBest, write }
}

export interface CoreOutcome {
  /** False when the core was already found (here or in another tab) or isn't a data core at all. */
  added: boolean
  write: WriteResult | null
}

export function saveCore(id: DataCoreId): CoreOutcome {
  if (!isDataCoreId(id)) {
    return { added: false, write: null }
  }
  const stored = coresIn(readStoredValue(COLLECTED_KEY))
  const current = stored === null ? collected : withUnsavedCores(stored)
  collected = current
  if (current.includes(id)) {
    return { added: false, write: null }
  }
  collected = [...current, id]
  const write = writeStored(COLLECTED_KEY, collected)
  unsavedCores = write === 'saved' ? [] : [...unsavedCores, id]
  return { added: true, write }
}

/** "Reset progress": forgets every core and best, here and in storage. */
export function clearProgress(): void {
  forgetProgress()
  removeStored(COLLECTED_KEY)
  removeStored(BESTS_KEY)
}

export type ChangeElsewhere = 'reset' | 'changed'

/**
 * Calls `onChange` after another tab saved or reset progress and this tab's copy followed it. Returns an unsubscribe
 * function.
 */
export function followProgressElsewhere(onChange: (change: ChangeElsewhere) => void): () => void {
  // No browser here (unit tests, the Quick view prerender), so there are no other tabs to follow.
  if (typeof window === 'undefined') {
    return () => {}
  }
  const onStorage = (event: Pick<StorageEvent, 'key' | 'newValue'>) => {
    const change = applyChangeElsewhere(event.key, event.newValue)
    if (change !== null) {
      onChange(change)
    }
  }
  try {
    window.addEventListener('storage', onStorage)
  } catch (error) {
    console.warn('lab.progress.followFailed', { error })
    return () => {}
  }
  return () => window.removeEventListener('storage', onStorage)
}

/** Follows one storage event; null when it isn't about progress or its value can't be used. */
function applyChangeElsewhere(key: string | null, newValue: string | null): ChangeElsewhere | null {
  // A null key is localStorage.clear(): everything is gone, progress included.
  if (key === null) {
    forgetProgress()
    console.info('lab.progress.changedElsewhere', { key, change: 'reset' })
    return 'reset'
  }
  if (key !== STORAGE_PREFIX + BESTS_KEY && key !== STORAGE_PREFIX + COLLECTED_KEY) {
    return null
  }
  const isBests = key === STORAGE_PREFIX + BESTS_KEY
  if (newValue === null) {
    if (isBests) {
      bests = {}
      unsavedBests = {}
    } else {
      collected = []
      unsavedCores = []
    }
    console.info('lab.progress.changedElsewhere', { key, change: 'reset' })
    return 'reset'
  }
  const followed = isBests ? followBests(newValue) : followCores(newValue)
  console.info('lab.progress.changedElsewhere', { key, change: followed ? 'changed' : 'unusable' })
  return followed ? 'changed' : null
}

function followBests(raw: string): boolean {
  const stored = bestsIn(parseStoredValue(BESTS_KEY, raw))
  if (stored !== null) {
    bests = withUnsavedBests(stored)
  }
  return stored !== null
}

function followCores(raw: string): boolean {
  const stored = coresIn(parseStoredValue(COLLECTED_KEY, raw))
  if (stored !== null) {
    collected = withUnsavedCores(stored)
  }
  return stored !== null
}

function forgetProgress(): void {
  bests = {}
  collected = []
  unsavedBests = {}
  unsavedCores = []
}

/**
 * The valid bests in a stored value: entries for unknown records or with impossible values are dropped one by one.
 * Null when the value as a whole can't be used; anything unreadable is copied aside before a save can replace it.
 */
function bestsIn(stored: StoredValue): Bests | null {
  if (stored.kind === 'missing') {
    return {}
  }
  if (stored.kind === 'unavailable') {
    return null
  }
  if (stored.kind === 'unreadable' || !isPlainObject(stored.value)) {
    keepUnreadableCopy(BESTS_KEY, stored.raw)
    return null
  }
  const valid: Bests = {}
  const dropped: string[] = []
  for (const [id, value] of Object.entries(stored.value)) {
    if (isRecordId(id) && typeof value === 'number' && isPossibleResult(id, value)) {
      valid[id] = value
    } else {
      dropped.push(`${id}=${typeof value === 'number' ? value : typeof value}`)
    }
  }
  if (dropped.length > 0) {
    // A hand-edited save can hold any number of entries, so the log names only the first few.
    console.warn('lab.progress.bestsDropped', { dropped: dropped.length, kept: Object.keys(valid).length, first: dropped.slice(0, 10).join(', ') })
  }
  return valid
}

/** The data cores in a stored value, each once, in the order they were found. Null when it isn't a list at all. */
function coresIn(stored: StoredValue): DataCoreId[] | null {
  if (stored.kind === 'missing') {
    return []
  }
  if (stored.kind === 'unavailable') {
    return null
  }
  if (stored.kind === 'unreadable' || !Array.isArray(stored.value)) {
    keepUnreadableCopy(COLLECTED_KEY, stored.raw)
    return null
  }
  const valid = [...new Set(stored.value.filter(isDataCoreId))]
  if (valid.length < stored.value.length) {
    console.warn('lab.progress.coresDropped', { stored: stored.value.length, kept: valid.length })
  }
  return valid
}

function withUnsavedBests(stored: Bests): Bests {
  const merged = { ...stored }
  for (const id of RECORD_IDS) {
    const unsaved = unsavedBests[id]
    if (unsaved !== undefined && isBetterResult(id, unsaved, merged[id] ?? null)) {
      merged[id] = unsaved
    }
  }
  return merged
}

function withUnsavedCores(stored: DataCoreId[]): DataCoreId[] {
  return [...new Set([...stored, ...unsavedCores])]
}
