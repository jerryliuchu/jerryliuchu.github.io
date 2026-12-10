import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DATA_CORE_IDS, type RecordId } from '../../src/state/ids'
import type { RecordResult } from '../../src/state/gameStore'
import { FakeOrigin, openLab, quietConsole, type LabTab } from './support/records-browser'

/**
 * Saved progress (src/state/progress.ts through the store): what loads from localStorage, what a result may write,
 * how two open tabs share one storage, and what the visitor is told when storage fails. Each tab is a fresh store
 * over a shared fake localStorage (tests/unit/support/records-browser.ts).
 */

const BESTS = 'jerry-lab:bests'
const COLLECTED = 'jerry-lab:collected'
const SETTINGS = 'jerry-lab:settings'

let warn: ReturnType<typeof quietConsole>

beforeEach(() => {
  warn = quietConsole()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function toastTexts(tab: LabTab): string[] {
  return tab.store.getState().toasts.map((toast) => toast.text)
}

function record(tab: LabTab, id: RecordId, value: number): RecordResult {
  return tab.act(() => tab.store.getState().recordResult(id, value))
}

describe('loading saved bests', () => {
  it('keeps every valid best and drops only the entries the game could not have produced', async () => {
    const { origin, tab } = await openLab({
      [BESTS]:
        '{"curl":40,"climb:green":1.8,"course:training":25,"basketball":1e999,"lap":"12.3","course:catwalks":-5,"climb:red":0,"__proto__":{"x":1},"constructor":7}',
    })
    expect(tab.store.getState().bests).toEqual({ curl: 40, 'climb:green': 1.8, 'course:training': 25 })
    expect(Object.prototype).not.toHaveProperty('x')
    expect(warn).toHaveBeenCalledWith('lab.progress.bestsDropped', {
      dropped: 6,
      kept: 3,
      first: 'basketball=Infinity, lap=string, course:catwalks=-5, climb:red=0, __proto__=object, constructor=7',
    })
    // The next save keeps the honest bests instead of starting over from an empty object.
    record(tab, 'basketball', 2)
    expect(origin.stored(BESTS)).toEqual({ curl: 40, 'climb:green': 1.8, 'course:training': 25, basketball: 2 })
  })

  it('drops huge, unsafe, fractional, negative and impossibly fast values (the "integer overflow" plaque)', async () => {
    const planted = [
      // Twenty-one nines, typed into DevTools: JSON reads them as 1e21.
      '{"basketball":999999999999999999999}',
      { basketball: Number.MAX_VALUE },
      { basketball: 2 ** 53 + 2 },
      { basketball: 2147483647 },
      { basketball: -1 },
      { basketball: 2.5 },
      { curl: 1e21 },
      { curl: -3 },
      { curl: 1.5 },
      { lap: -5 },
      { lap: 0.5 },
      { 'climb:red': 0.0001 },
      { 'climb:green': 1.2 },
      { 'course:catwalks': -0 },
      { 'course:maintenance': 0.01 },
    ]
    for (const bests of planted) {
      const { tab } = await openLab({ [BESTS]: typeof bests === 'string' ? bests : JSON.stringify(bests) })
      expect(tab.store.getState().bests).toEqual({})
    }
    // An impossible time no longer blocks a real one from becoming the best.
    const { tab } = await openLab({ [BESTS]: '{"course:training":-100}' })
    expect(record(tab, 'course:training', 25)).toEqual({ isNewBest: true, previous: null, accepted: true })
  })

  it('copies an unreadable value aside before the next save replaces it', async () => {
    const damaged = '{"curl": 40, "lap": 3'
    const { origin, tab } = await openLab({ [BESTS]: damaged })
    expect(tab.store.getState().bests).toEqual({})
    expect(origin.items.get(`${BESTS}:unreadable`)).toBe(damaged)
    // Loading alone never touches the damaged value.
    expect(origin.items.get(BESTS)).toBe(damaged)
    record(tab, 'curl', 12)
    expect(origin.stored(BESTS)).toEqual({ curl: 12 })
    expect(origin.items.get(`${BESTS}:unreadable`)).toBe(damaged)
  })

  it('treats a value of the wrong shape like an unreadable one', async () => {
    const { origin, tab } = await openLab({ [BESTS]: '[40, 12]', [COLLECTED]: '{"core:atrium": true}' })
    expect(tab.store.getState().bests).toEqual({})
    expect(tab.store.getState().collected).toEqual([])
    expect(origin.items.get(`${BESTS}:unreadable`)).toBe('[40, 12]')
    expect(origin.items.get(`${COLLECTED}:unreadable`)).toBe('{"core:atrium": true}')
  })
})

describe('recording a result', () => {
  it('refuses results the game cannot produce: nothing is saved, and one calm notice explains it', async () => {
    const { origin, tab } = await openLab()
    const impossible: [RecordId, number][] = [
      ['basketball', Number.POSITIVE_INFINITY],
      ['curl', Number.NaN],
      ['basketball', 2 ** 53],
      ['curl', 1.5],
      ['course:catwalks', -1],
      ['lap', 0],
      ['climb:blue', 0.3],
      ['course:training', Number.NEGATIVE_INFINITY],
    ]
    for (const [id, value] of impossible) {
      expect(record(tab, id, value)).toEqual({ isNewBest: false, previous: null, accepted: false })
    }
    expect(origin.items.has(BESTS)).toBe(false)
    expect(tab.store.getState().bests).toEqual({})
    expect(toastTexts(tab)).toEqual(["That result is outside what the game allows, so it wasn't saved."])
    expect(warn).toHaveBeenCalledWith('lab.record.refused', expect.objectContaining({ id: 'lap', value: 0, reason: 'impossible' }))
  })

  it('keeps times lower-is-better and counts higher-is-better; a tie is not a new best', async () => {
    const { tab } = await openLab()
    expect(record(tab, 'lap', 9.5)).toEqual({ isNewBest: true, previous: null, accepted: true })
    expect(record(tab, 'lap', 9.5).isNewBest).toBe(false)
    expect(record(tab, 'lap', 10.1)).toEqual({ isNewBest: false, previous: 9.5, accepted: true })
    expect(record(tab, 'lap', 8.25)).toEqual({ isNewBest: true, previous: 9.5, accepted: true })
    expect(record(tab, 'curl', 30).isNewBest).toBe(true)
    expect(record(tab, 'curl', 29).isNewBest).toBe(false)
    expect(record(tab, 'curl', 31)).toEqual({ isNewBest: true, previous: 30, accepted: true })
    expect(tab.store.getState().bests).toEqual({ lap: 8.25, curl: 31 })
  })

  it('never saves bests planted with the console (store.setState), and real results still count', async () => {
    const { origin, tab } = await openLab()
    tab.store.setState({ bests: { basketball: 1e308, 'course:catwalks': -5 } })
    expect(record(tab, 'lap', 31.2).isNewBest).toBe(true)
    expect(origin.stored(BESTS)).toEqual({ lap: 31.2 })
    // The store shows the saved bests again, and the planted streak doesn't block a real one.
    expect(tab.store.getState().bests).toEqual({ lap: 31.2 })
    expect(record(tab, 'basketball', 3)).toEqual({ isNewBest: true, previous: null, accepted: true })
  })

  it('ignores bests changed in place on the store object', async () => {
    const { origin, tab } = await openLab({ [BESTS]: '{"curl":20}' })
    const shown: Record<string, number | undefined> = tab.store.getState().bests
    shown.curl = 999
    shown.basketball = 1e9
    expect(record(tab, 'curl', 25)).toEqual({ isNewBest: true, previous: 20, accepted: true })
    expect(origin.stored(BESTS)).toEqual({ curl: 25 })
  })

  it('refuses every result once the visit is marked as tampered, with a single notice', async () => {
    const { origin, tab } = await openLab({ [BESTS]: '{"lap":31.2}' })
    tab.integrity.markTampered('speed', { metersPerSecond: 40 })
    expect(record(tab, 'lap', 12)).toEqual({ isNewBest: false, previous: 31.2, accepted: false })
    expect(record(tab, 'basketball', 4)).toEqual({ isNewBest: false, previous: null, accepted: false })
    expect(origin.stored(BESTS)).toEqual({ lap: 31.2 })
    expect(toastTexts(tab)).toEqual(['Records are paused for this visit. Reload the page to set new ones.'])
    expect(warn).toHaveBeenCalledWith('lab.record.refused', expect.objectContaining({ id: 'lap', reason: 'tampered', tamperReason: 'speed' }))
  })

  it('starts per-visit games over on "Reset progress"', async () => {
    const { origin, tab } = await openLab({ [BESTS]: '{"basketball":12}', [COLLECTED]: '["core:atrium"]' })
    tab.act(() => tab.store.getState().resetProgress())
    expect(tab.store.getState()).toMatchObject({ bests: {}, collected: [], progressEpoch: 1 })
    expect(origin.items.has(BESTS)).toBe(false)
    expect(origin.items.has(COLLECTED)).toBe(false)
    // The basketball system restarts its streak on the new epoch, so the next make is a streak of 1.
    expect(record(tab, 'basketball', 1)).toEqual({ isNewBest: true, previous: null, accepted: true })
  })
})

describe('data cores', () => {
  it('counts each core once and drops anything that is not a core', async () => {
    const { tab } = await openLab({ [COLLECTED]: JSON.stringify([...Array(8).fill('core:atrium'), 'core:vault', '__proto__', 7, null, 'core:work']) })
    expect(tab.store.getState().collected).toEqual(['core:atrium', 'core:work'])
    expect(warn).toHaveBeenCalledWith('lab.progress.coresDropped', { stored: 13, kept: 2 })
  })

  it('never holds more than the eight cores, whatever collect is called with', async () => {
    const { origin, tab } = await openLab()
    // The console can pass anything, not just the typed ids.
    const fromConsole: { collect(id: string): boolean } = tab.store.getState()
    tab.act(() => {
      expect(fromConsole.collect('core:vault')).toBe(false)
      expect(fromConsole.collect('constructor')).toBe(false)
      for (const id of [...DATA_CORE_IDS, ...DATA_CORE_IDS]) {
        fromConsole.collect(id)
      }
    })
    expect(tab.store.getState().collected).toEqual([...DATA_CORE_IDS])
    expect(origin.stored(COLLECTED)).toEqual([...DATA_CORE_IDS])
  })
})

describe('two lab tabs open at once', () => {
  it('keeps the cores and bests found in both tabs', async () => {
    const origin = new FakeOrigin()
    const tabA = await origin.openTab()
    const tabB = await origin.openTab()
    tabA.act(() => tabA.store.getState().collect('core:atrium'))
    record(tabA, 'course:catwalks', 9.5)
    tabB.act(() => tabB.store.getState().collect('core:work'))
    record(tabB, 'curl', 12)
    expect(origin.stored(COLLECTED)).toEqual(['core:atrium', 'core:work'])
    expect(origin.stored(BESTS)).toEqual({ 'course:catwalks': 9.5, curl: 12 })
    origin.deliverStorageEvents()
    expect(tabA.store.getState().collected).toEqual(['core:atrium', 'core:work'])
    expect(tabA.store.getState().bests).toEqual({ 'course:catwalks': 9.5, curl: 12 })
  })

  it('never lets a stale tab overwrite a better best set in another tab', async () => {
    const origin = new FakeOrigin()
    const tabA = await origin.openTab()
    const tabB = await origin.openTab()
    record(tabA, 'curl', 30)
    expect(record(tabB, 'curl', 20)).toEqual({ isNewBest: false, previous: 30, accepted: true })
    expect(origin.stored(BESTS)).toEqual({ curl: 30 })
    expect(tabB.store.getState().bests).toEqual({ curl: 30 })
  })

  it('a reset in one tab stays reset: the other tab clears too, and its next save holds only new progress', async () => {
    const origin = new FakeOrigin({ [COLLECTED]: '["core:atrium","core:work"]', [BESTS]: '{"curl":25}' })
    const tabA = await origin.openTab()
    const tabB = await origin.openTab()
    tabA.act(() => tabA.store.getState().resetProgress())
    origin.deliverStorageEvents()
    expect(tabB.store.getState()).toMatchObject({ collected: [], bests: {} })
    // Each removed key is a reset, and each one starts the other tab's per-visit games over.
    expect(tabB.store.getState().progressEpoch).toBeGreaterThan(0)
    tabB.act(() => tabB.store.getState().collect('core:about'))
    record(tabB, 'basketball', 3)
    expect(origin.stored(COLLECTED)).toEqual(['core:about'])
    expect(origin.stored(BESTS)).toEqual({ basketball: 3 })
  })

  it("doesn't bring reset progress back even when the other tab saves before it hears about the reset", async () => {
    const origin = new FakeOrigin({ [COLLECTED]: '["core:atrium","core:work"]', [BESTS]: '{"curl":25}' })
    const tabA = await origin.openTab()
    const tabB = await origin.openTab()
    tabA.act(() => tabA.store.getState().resetProgress())
    tabB.act(() => tabB.store.getState().collect('core:about'))
    record(tabB, 'curl', 3)
    expect(origin.stored(COLLECTED)).toEqual(['core:about'])
    expect(origin.stored(BESTS)).toEqual({ curl: 3 })
    expect(tabB.store.getState().collected).toEqual(['core:about'])
  })

  it('keeps its own progress when another tab stores something unreadable, and copies that aside', async () => {
    const { origin, tab } = await openLab({ [BESTS]: '{"curl":25}' })
    origin.changeElsewhere(BESTS, '{"curl":')
    origin.deliverStorageEvents()
    expect(tab.store.getState().bests).toEqual({ curl: 25 })
    expect(origin.items.get(`${BESTS}:unreadable`)).toBe('{"curl":')
  })

  it('follows checked values from another tab, and resets when site data is cleared', async () => {
    const { origin, tab } = await openLab()
    origin.changeElsewhere(BESTS, '{"curl":41,"basketball":1e308}')
    origin.changeElsewhere(COLLECTED, '["core:about","core:about","core:vault"]')
    origin.changeElsewhere('jerry-lab:theme', '"dark"')
    origin.deliverStorageEvents()
    expect(tab.store.getState()).toMatchObject({ bests: { curl: 41 }, collected: ['core:about'], progressEpoch: 0 })
    origin.changeElsewhere(null, null)
    origin.deliverStorageEvents()
    expect(tab.store.getState()).toMatchObject({ bests: {}, collected: [], progressEpoch: 1 })
  })
})

describe('when storage fails', () => {
  it('says once that storage is full, keeps the progress for this visit, and saves it when space frees up', async () => {
    const { origin, tab } = await openLab({ 'jerry-lab:notebook:v2:English': 'x'.repeat(5000) })
    origin.quota = 5000 + 'jerry-lab:notebook:v2:English'.length
    expect(tab.act(() => tab.store.getState().collect('core:atrium'))).toBe(true)
    expect(record(tab, 'basketball', 12)).toEqual({ isNewBest: true, previous: null, accepted: true })
    expect(tab.act(() => tab.store.getState().collect('core:work'))).toBe(true)
    expect(toastTexts(tab)).toEqual(["This browser's storage is full, so progress isn't being saved."])
    expect(tab.store.getState()).toMatchObject({ collected: ['core:atrium', 'core:work'], bests: { basketball: 12 } })
    expect(origin.items.has(COLLECTED)).toBe(false)
    // The visitor clears a notebook page; the next save takes everything this visit found.
    origin.quota = null
    tab.act(() => tab.store.getState().collect('core:about'))
    record(tab, 'curl', 30)
    expect(origin.stored(COLLECTED)).toEqual(['core:atrium', 'core:work', 'core:about'])
    expect(origin.stored(BESTS)).toEqual({ basketball: 12, curl: 30 })
  })

  it('says once that the browser is not saving site data, and the lab still plays', async () => {
    const origin = new FakeOrigin()
    origin.blocked = true
    const tab = await origin.openTab()
    expect(tab.act(() => tab.store.getState().collect('core:atrium'))).toBe(true)
    expect(tab.act(() => tab.store.getState().collect('core:atrium'))).toBe(false)
    expect(record(tab, 'curl', 30).isNewBest).toBe(true)
    expect(record(tab, 'curl', 28)).toEqual({ isNewBest: false, previous: 30, accepted: true })
    tab.act(() => tab.store.getState().updateSettings({ sound: false }))
    expect(toastTexts(tab)).toEqual(["This browser isn't saving site data, so progress lasts only until you leave."])
    expect(tab.store.getState()).toMatchObject({ collected: ['core:atrium'], bests: { curl: 30 }, settings: { sound: false } })
  })
})

describe('settings', () => {
  it('pulls a stored look speed into the slider range and keeps the other fields', async () => {
    const { LOOK_SENSITIVITY_MAX, LOOK_SENSITIVITY_MIN } = await import('../../src/state/gameStore')
    for (const [stored, expected] of [
      [3, LOOK_SENSITIVITY_MAX],
      [0.25, LOOK_SENSITIVITY_MIN],
      [1.3, 1.3],
    ]) {
      const { tab } = await openLab({ [SETTINGS]: JSON.stringify({ sound: false, quality: 'low', lookSensitivity: stored }) })
      expect(tab.store.getState().settings).toEqual({ sound: false, quality: 'low', lookSensitivity: expected, shotGuide: true })
    }
  })

  it('replaces only the bad fields with their defaults', async () => {
    const { tab } = await openLab({ [SETTINGS]: '{"sound":"yes","quality":"ultra","lookSensitivity":1.3}' })
    expect(tab.store.getState().settings).toEqual({ sound: true, quality: 'auto', lookSensitivity: 1.3, shotGuide: true })
    const { tab: other } = await openLab({ [SETTINGS]: '{"sound":false,"quality":"high","lookSensitivity":null,"shotGuide":"off"}' })
    expect(other.store.getState().settings).toEqual({ sound: false, quality: 'high', lookSensitivity: 1, shotGuide: true })
  })

  it('copies unreadable settings aside and starts from the defaults', async () => {
    const { origin, tab } = await openLab({ [SETTINGS]: '"loud"' })
    expect(tab.store.getState().settings).toEqual({ sound: true, quality: 'auto', lookSensitivity: 1, shotGuide: true })
    expect(origin.items.get(`${SETTINGS}:unreadable`)).toBe('"loud"')
  })

  it('checks changes the same way before saving them', async () => {
    const { origin, tab } = await openLab()
    tab.act(() => tab.store.getState().updateSettings({ lookSensitivity: 1e9, quality: 'high' }))
    expect(origin.stored(SETTINGS)).toEqual({ sound: true, quality: 'high', lookSensitivity: 2.5, shotGuide: true })
  })
})
