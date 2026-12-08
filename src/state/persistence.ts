/**
 * Per-visitor conveniences kept in localStorage: settings, collected data cores, personal bests, notebook pages.
 * Storage can be missing or throw (private windows, blocked site data, full quota), so every access is guarded and
 * the lab works the same without it, just without remembering anything.
 */
/** Every key the lab stores starts with this (the theme boot script in src/theme/theme.ts reads one directly). */
export const STORAGE_PREFIX = 'jerry-lab:'

/** What happened to a write: kept, refused because storage is full, or not possible here at all (blocked, private). */
export type WriteResult = 'saved' | 'full' | 'unavailable'

export function readStored<T>(key: string, fallback: T, isValid: (value: unknown) => value is T): T {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key)
    if (raw === null) {
      return fallback
    }
    const parsed: unknown = JSON.parse(raw)
    if (isValid(parsed)) {
      return parsed
    }
    console.warn('storage.read.invalidValue', { key })
    return fallback
  } catch (error) {
    console.warn('storage.read.failed', { key, error })
    return fallback
  }
}

/** Reports whether the value was kept, so callers that hold the visitor's own work can tell them when it wasn't. */
export function writeStored(key: string, value: unknown): WriteResult {
  return writeStoredText(key, JSON.stringify(value))
}

function writeStoredText(key: string, text: string): WriteResult {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, text)
    return 'saved'
  } catch (error) {
    const result = isQuotaError(error) ? 'full' : 'unavailable'
    console.warn('storage.write.failed', { key, result, error })
    return result
  }
}

/** Browsers name the quota error differently (Firefox once used NS_ERROR_DOM_QUOTA_REACHED, code 1014). */
function isQuotaError(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22 || error.code === 1014)
}

export function removeStored(key: string): void {
  try {
    window.localStorage.removeItem(STORAGE_PREFIX + key)
  } catch (error) {
    console.warn('storage.remove.failed', { key, error })
  }
}

/**
 * What a key holds, for callers that keep the good entries of a damaged value instead of discarding all of it:
 * nothing, a parsed JSON value (with the text it came from), text that isn't JSON, or nothing readable at all
 * (storage blocked).
 */
export type StoredValue =
  | { kind: 'missing' }
  | { kind: 'parsed'; value: unknown; raw: string }
  | { kind: 'unreadable'; raw: string }
  | { kind: 'unavailable' }

export function readStoredValue(key: string): StoredValue {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(STORAGE_PREFIX + key)
  } catch (error) {
    console.warn('storage.read.failed', { key, error })
    return { kind: 'unavailable' }
  }
  return parseStoredValue(key, raw)
}

/** Parses the text a key holds, such as a storage event's newValue from another tab. */
export function parseStoredValue(key: string, raw: string | null): StoredValue {
  if (raw === null) {
    return { kind: 'missing' }
  }
  try {
    const value: unknown = JSON.parse(raw)
    return { kind: 'parsed', value, raw }
  } catch (error) {
    console.warn('storage.read.unreadable', { key, length: raw.length, error })
    return { kind: 'unreadable', raw }
  }
}

/** A JSON object (not an array or null), the shape of every stored record of named fields. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Keeps `raw` exactly as it was stored under "<key>:unreadable", for a value the lab can't use, so the next save to
 * the key never destroys the only copy of it.
 */
export function keepUnreadableCopy(key: string, raw: string): WriteResult {
  const copyKey = `${key}:unreadable`
  const result = writeStoredText(copyKey, raw)
  console.warn('storage.read.keptUnreadableCopy', { key, copyKey, length: raw.length, result })
  return result
}
