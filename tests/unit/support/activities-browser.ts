import { vi } from 'vitest'

/**
 * A minimal browser window for modules that read storage when they load (the game store reads saved cores and
 * bests): an in-memory localStorage and a 1280×720 viewport. Call it from vi.hoisted, before those modules load.
 */
export function stubBrowserWindow(): Map<string, string> {
  const values = new Map<string, string>()
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  }
  vi.stubGlobal('window', { localStorage, innerWidth: 1280, innerHeight: 720 })
  return values
}
