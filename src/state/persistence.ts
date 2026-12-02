/**
 * Per-visitor conveniences kept in localStorage: settings, collected data cores, personal bests, notebook pages.
 * Storage can be missing or throw (private windows, blocked site data, full quota), so every access is guarded and
 * the lab works the same without it, just without remembering anything.
 */
const PREFIX = 'jerry-lab:'

export function readStored<T>(key: string, fallback: T, isValid: (value: unknown) => value is T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key)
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

export function writeStored(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch (error) {
    console.warn('storage.write.failed', { key, error })
  }
}

export function removeStored(key: string): void {
  try {
    window.localStorage.removeItem(PREFIX + key)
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
