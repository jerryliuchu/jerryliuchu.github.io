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
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value))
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

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

export function isNumberRecord(value: unknown): value is Record<string, number> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((item) => typeof item === 'number' && Number.isFinite(item))
  )
}
