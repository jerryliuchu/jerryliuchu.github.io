import { vi } from 'vitest'

/**
 * Browser tabs of the same site, for tests: they share one localStorage, and a write in one tab fires a `storage`
 * event in every other tab, as browsers do. Each tab gets its own copy of a module (imported while it is the current
 * tab), and `act` makes a tab current so the module's `window` is that tab's.
 */
export interface Tab {
  window: FakeWindow
  act<T>(run: () => T): T
}

interface FakeWindow {
  localStorage: Storage
  addEventListener(type: string, listener: (event: StorageEvent) => void): void
  removeEventListener(type: string, listener: (event: StorageEvent) => void): void
}

export function sharedStorage(values = new Map<string, string>()) {
  const tabs: { window: FakeWindow; listeners: Set<(event: StorageEvent) => void> }[] = []

  function notifyOthers(writer: FakeWindow, key: string | null, newValue: string | null): void {
    for (const tab of tabs) {
      if (tab.window !== writer) {
        const event = { key, newValue } as StorageEvent
        withWindow(tab.window, () => tab.listeners.forEach((listener) => listener(event)))
      }
    }
  }

  function openTab(): Tab {
    const listeners = new Set<(event: StorageEvent) => void>()
    const window: FakeWindow = {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => {
          values.set(key, value)
          notifyOthers(window, key, value)
        },
        removeItem: (key: string) => {
          values.delete(key)
          notifyOthers(window, key, null)
        },
        clear: () => {
          values.clear()
          notifyOthers(window, null, null)
        },
        key: () => null,
        length: 0,
      },
      addEventListener: (type, listener) => {
        if (type === 'storage') {
          listeners.add(listener)
        }
      },
      removeEventListener: (type, listener) => {
        if (type === 'storage') {
          listeners.delete(listener)
        }
      },
    }
    tabs.push({ window, listeners })
    return { window, act: (run) => withWindow(window, run) }
  }

  return { values, openTab }
}

function withWindow<T>(window: FakeWindow, run: () => T): T {
  const previous: unknown = globalThis.window
  vi.stubGlobal('window', window)
  try {
    return run()
  } finally {
    vi.stubGlobal('window', previous)
  }
}
