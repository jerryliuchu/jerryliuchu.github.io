import { vi } from 'vitest'

/**
 * A browser origin for the store's tests: one localStorage shared by any number of lab tabs, each a fresh copy of the
 * store modules with its own `window`, like separate browser tabs. A storage change made in one tab reaches the
 * others as a `storage` event when the test calls `deliverStorageEvents()`, the way a browser queues them.
 */

type GameStoreModule = typeof import('../../../src/state/gameStore')
type IntegrityModule = typeof import('../../../src/state/integrity')

interface StorageChange {
  key: string | null
  newValue: string | null
}

type StorageListener = (event: StorageChange) => void

export interface LabTab {
  store: GameStoreModule['useGameStore']
  integrity: IntegrityModule
  /** Runs `action` in this tab: its window is the page's `window` meanwhile, as every browser tab has its own. */
  act<T>(action: () => T): T
}

interface TabWindow {
  /** Who is changing storage right now: the tab being opened, or the tab whose `act` is running. */
  owner: LabTab | null
  listeners: StorageListener[]
}

export class FakeOrigin {
  readonly items = new Map<string, string>()
  /** When set, a write that would take the stored text past this many characters fails like a full quota. */
  quota: number | null = null
  /** Site data blocked: every storage access throws, as in some private windows. */
  blocked = false
  private readonly windows: TabWindow[] = []
  private readonly pending: (StorageChange & { from: LabTab | null })[] = []

  constructor(initial: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(initial)) {
      this.items.set(key, value)
    }
  }

  /** Opens a new tab: a fresh store reading this origin's storage, as on a page load. */
  async openTab(): Promise<LabTab> {
    const tabWindow: TabWindow = { owner: null, listeners: [] }
    const browserWindow = this.browserWindow(tabWindow)
    vi.stubGlobal('window', browserWindow)
    vi.resetModules()
    const { useGameStore } = await import('../../../src/state/gameStore')
    const integrity = await import('../../../src/state/integrity')
    const tab: LabTab = {
      store: useGameStore,
      integrity,
      act: (action) => {
        vi.stubGlobal('window', browserWindow)
        return action()
      },
    }
    tabWindow.owner = tab
    this.windows.push(tabWindow)
    return tab
  }

  /** Delivers every queued storage change to every tab except the one that made it. */
  deliverStorageEvents(): void {
    for (const change of this.pending.splice(0)) {
      for (const { owner, listeners } of this.windows) {
        if (owner !== null && owner !== change.from) {
          owner.act(() => listeners.forEach((listener) => listener({ key: change.key, newValue: change.newValue })))
        }
      }
    }
  }

  /** A change made outside every lab tab (DevTools, another page of the same site). */
  changeElsewhere(key: string | null, value: string | null): void {
    if (key === null) {
      this.items.clear()
    } else if (value === null) {
      this.items.delete(key)
    } else {
      this.items.set(key, value)
    }
    this.pending.push({ key, newValue: value, from: null })
  }

  /** The parsed value under a full storage key, or undefined when there is none. */
  stored(key: string): unknown {
    const raw = this.items.get(key)
    return raw === undefined ? undefined : JSON.parse(raw)
  }

  private browserWindow(tabWindow: TabWindow) {
    const guard = () => {
      if (this.blocked) {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      }
    }
    const localStorage = {
      getItem: (key: string): string | null => {
        guard()
        return this.items.get(key) ?? null
      },
      setItem: (key: string, value: string): void => {
        guard()
        if (this.quota !== null && this.usedWith(key, value) > this.quota) {
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
        }
        this.items.set(key, value)
        this.pending.push({ key, newValue: value, from: tabWindow.owner })
      },
      removeItem: (key: string): void => {
        guard()
        if (this.items.delete(key)) {
          this.pending.push({ key, newValue: null, from: tabWindow.owner })
        }
      },
    }
    return {
      localStorage,
      addEventListener: (type: string, listener: StorageListener) => {
        if (type === 'storage') {
          tabWindow.listeners.push(listener)
        }
      },
      removeEventListener: (type: string, listener: StorageListener) => {
        const index = tabWindow.listeners.indexOf(listener)
        if (type === 'storage' && index !== -1) {
          tabWindow.listeners.splice(index, 1)
        }
      },
    }
  }

  private usedWith(key: string, value: string): number {
    let used = key.length + value.length
    for (const [storedKey, storedValue] of this.items) {
      if (storedKey !== key) {
        used += storedKey.length + storedValue.length
      }
    }
    return used
  }
}

/** Opens one tab over storage holding `initial` (raw text by full key). */
export async function openLab(initial: Record<string, string> = {}): Promise<{ origin: FakeOrigin; tab: LabTab }> {
  const origin = new FakeOrigin(initial)
  const tab = await origin.openTab()
  return { origin, tab }
}

/** Silences the store's logs, returning the warn spy for tests that check what was logged. */
export function quietConsole() {
  vi.spyOn(console, 'info').mockImplementation(() => {})
  return vi.spyOn(console, 'warn').mockImplementation(() => {})
}
