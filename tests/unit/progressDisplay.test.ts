import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement, type ReactElement } from 'react'
import { renderToString } from 'react-dom/server'
import { formatRecord, formatSeconds } from '../../src/lab/ui/records'
import { DATA_CORE_IDS, type DataCoreId } from '../../src/state/ids'
import { openLab, quietConsole, type LabTab } from './support/records-browser'

/**
 * How progress reads on screen: times and counts, the pause menu's bests and look-speed slider, and the data-core
 * count on the HUD, the map and the sealed vault's panel.
 */

beforeEach(() => {
  quietConsole()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

type StoreState = ReturnType<LabTab['store']['getState']>

/** Server rendering shows the store's initial state (zustand's server snapshot), so the visit's state goes there. */
function renderInState(tab: LabTab, state: Partial<StoreState>, element: ReactElement): string {
  Object.assign(tab.store.getInitialState(), state)
  return renderToString(element).replaceAll('<!-- -->', '')
}

describe('formatSeconds', () => {
  it('rounds to tenths before splitting off the minutes', () => {
    expect(formatSeconds(12.44)).toBe('12.4 s')
    expect(formatSeconds(59.94)).toBe('59.9 s')
    expect(formatSeconds(59.97)).toBe('1:00.0')
    expect(formatSeconds(61.25)).toBe('1:01.3')
    expect(formatSeconds(119.97)).toBe('2:00.0')
    expect(formatSeconds(3599.96)).toBe('60:00.0')
  })
})

describe('formatRecord', () => {
  it('shows each kind of record in its own unit', () => {
    expect(formatRecord('climb:green', 12.44)).toBe('Green route: 12.4 s')
    expect(formatRecord('course:training', 95.4)).toBe('Training course: 1:35.4')
    expect(formatRecord('curl', 54)).toBe('Curls in 30 s: 54 reps')
    expect(formatRecord('basketball', 7)).toBe('Make streak: 7')
  })

  it('shows a dash for no record, and for any value the game could not have produced', () => {
    expect(formatRecord('basketball', undefined)).toBe('Make streak: —')
    for (const value of [1e21, Number.MAX_VALUE, 2147483648, -2147483648, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(formatRecord('basketball', value)).toBe('Make streak: —')
    }
    expect(formatRecord('curl', 1e21)).toBe('Curls in 30 s: —')
    expect(formatRecord('lap', -5)).toBe('Atrium lap: —')
    expect(formatRecord('climb:red', 0.0001)).toBe('Red route: —')
    expect(formatRecord('course:catwalks', -0)).toBe('Catwalk run: —')
  })
})

describe('the pause menu', () => {
  it('sets the look-speed slider from the same range the saved settings are held to', async () => {
    const { tab } = await openLab()
    const { LOOK_SENSITIVITY_MAX, LOOK_SENSITIVITY_MIN } = await import('../../src/state/gameStore')
    const { PauseMenu } = await import('../../src/lab/ui/PauseMenu')
    const slider = renderInState(tab, {}, createElement(PauseMenu)).match(/<input type="range"[^>]*>/)?.[0]
    expect(slider).toContain(`min="${LOOK_SENSITIVITY_MIN}"`)
    expect(slider).toContain(`max="${LOOK_SENSITIVITY_MAX}"`)
  })

  it('lists only bests the game could have produced from a hand-edited save', async () => {
    const { tab } = await openLab({ 'jerry-lab:bests': '{"basketball":1e308,"curl":2.5,"lap":31.24,"climb:red":0,"course:catwalks":-5,"climb:blue":12.06}' })
    const { PauseMenu } = await import('../../src/lab/ui/PauseMenu')
    const bests = [...renderInState(tab, {}, createElement(PauseMenu)).matchAll(/<li>([^<]*)<\/li>/g)].map((match) => match[1])
    expect(bests).toEqual([
      'Catwalk run: —',
      'Training course: —',
      'Maintenance run: —',
      'Atrium lap: 31.2 s',
      'Green route: —',
      'Blue route: 12.1 s',
      'Red route: —',
      'Curls in 30 s: —',
      'Make streak: —',
    ])
  })
})

describe('the data-core count', () => {
  const oneCoreEightTimes = Array<DataCoreId>(8).fill('core:atrium')

  it('counts each core once on the HUD, the map and the sealed vault panel, and keeps the vault off the map', async () => {
    const { tab } = await openLab()
    const { Hud } = await import('../../src/lab/ui/Hud')
    const { LabMap } = await import('../../src/lab/ui/map/LabMap')
    const { InfoPanel } = await import('../../src/lab/ui/InfoPanel')
    const state = { phase: 'playing', mapOpen: true, collected: oneCoreEightTimes } as const
    const hud = renderInState(tab, { ...state, mapOpen: false }, createElement(Hud))
    expect(hud).toMatch(/data-testid="core-counter"[^]*?>1 \/ 8<\/div>/)
    const map = renderInState(tab, state, createElement(LabMap))
    expect(map).toContain('Data cores found: 1 / 8')
    expect(map).not.toContain('rgba(255,201,74,0.12)')
    expect(renderInState(tab, state, createElement(InfoPanel, { topic: 'vault-locked' }))).toContain('You have found 1.')
  })

  it('shows the vault on the map once every core is found', async () => {
    const { tab } = await openLab()
    const { LabMap } = await import('../../src/lab/ui/map/LabMap')
    const map = renderInState(tab, { phase: 'playing', mapOpen: true, collected: [...DATA_CORE_IDS] }, createElement(LabMap))
    expect(map).toContain('Data cores found: 8 / 8')
    // The vault's room on the floor plan, drawn in gold.
    expect(map).toContain('rgba(255,201,74,0.12)')
  })
})
