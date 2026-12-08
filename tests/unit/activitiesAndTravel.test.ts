import { createElement, type ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import { PerspectiveCamera } from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { activityRuntime } from '../../src/lab/hobbies/activityRuntime'
import { handForMove, startClimb, stepClimb } from '../../src/lab/hobbies/climbing'
import { endClimb } from '../../src/lab/hobbies/HobbyExhibits'
import { leaveGameFirstMessage, openMap } from '../../src/lab/input/pointerLock'
import { runtime } from '../../src/lab/runtime'
import { activateAtScreen, activateCurrentTarget, refreshTarget, registerInteractable, type Interactable } from '../../src/lab/systems/interaction'
import { travelTo } from '../../src/lab/ui/map/travel'
import { Overlays } from '../../src/lab/ui/Overlays'
import { TouchControls } from '../../src/lab/ui/TouchControls'
import { useGameStore, type Activity } from '../../src/state/gameStore'
import { DATA_CORE_IDS } from '../../src/state/ids'
import { clearProgress } from '../../src/state/progress'
import { captureInto, renderExhibits } from './support/activities-exhibits'

await vi.hoisted(async () => {
  const { stubBrowserWindow } = await import('./support/activities-browser')
  stubBrowserWindow()
})
/** Everything the exhibits offer, by id, as they register it. */
const exhibits = vi.hoisted(() => new Map<string, Interactable>())
vi.mock('@react-three/fiber', async () => (await import('./support/activities-exhibits')).fiberStub)
vi.mock('../../src/lab/textures/CanvasPanel', () => ({ CanvasPanel: () => null }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}))
vi.mock('../../src/lab/systems/interaction', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/lab/systems/interaction')>()),
  useInteractable: (config: Interactable | null) => captureInto(exhibits, config),
}))

const CLIMB: Activity = { kind: 'climb', route: 'green' }
const CURL: Activity = { kind: 'curl' }

/**
 * Renders a component to a string as it would look with `patch` applied to the game store. Server rendering reads a
 * zustand store's initial state rather than its current one, so the patch goes on that, and comes off afterwards.
 */
function renderWithState(component: () => ReactNode, patch: Partial<ReturnType<typeof useGameStore.getState>>): string {
  const initial = useGameStore.getInitialState()
  const saved = { ...initial }
  Object.assign(initial, { phase: 'playing' }, patch)
  try {
    return renderToString(createElement(component))
  } finally {
    Object.assign(initial, saved)
  }
}

function toastTexts(): string[] {
  return useGameStore.getState().toasts.map((toast) => toast.text)
}

beforeAll(async () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  await renderExhibits()
  quiet.mockRestore()
})

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {})
  // Saved progress lives outside the store (src/state/progress.ts), so each test starts a visit with none.
  clearProgress()
  useGameStore.setState({ phase: 'playing', activity: null, overlay: null, mapOpen: false, tourStop: null, travel: null, toasts: [], collected: [], bests: {} })
  runtime.traveling = false
})

afterEach(() => {
  vi.restoreAllMocks()
  activityRuntime.climb = null
  activityRuntime.curl = null
  runtime.traveling = false
})

describe('fast travel during a game', () => {
  it.each([CLIMB, CURL])('refuses to travel during a $kind, and says how to leave the game', (activity) => {
    useGameStore.setState({ activity, tourStop: 2 })
    expect(travelTo({ kind: 'tour', stop: 3 })).toBe(false)
    expect(travelTo({ kind: 'wing', wing: 'work' })).toBe(false)
    const state = useGameStore.getState()
    expect(state.travel).toBeNull()
    expect(state.tourStop).toBe(2)
    expect(toastTexts()).toContain(leaveGameFirstMessage('travel'))
  })

  it('travels when no game is running', () => {
    expect(travelTo({ kind: 'tour', stop: 3 })).toBe(true)
    expect(useGameStore.getState().travel).toEqual({ kind: 'tour', stop: 3 })
    expect(useGameStore.getState().tourStop).toBe(3)
  })

  it('refuses the map during a game with the same advice', () => {
    useGameStore.setState({ activity: CLIMB })
    expect(openMap()).toBe(false)
    expect(toastTexts()).toEqual([leaveGameFirstMessage('open the map')])
  })

  it('hides the touch Tour button during a game, and keeps the menu button', () => {
    expect(renderWithState(TouchControls, { activity: null })).toContain('data-testid="touch-tour"')
    const duringCurl = renderWithState(TouchControls, { activity: CURL })
    expect(duringCurl).not.toContain('data-testid="touch-tour"')
    expect(duringCurl).toContain('data-testid="touch-menu"')
  })

  it("disables the tour bar's travel buttons during a game, but still lets the tour end", () => {
    const buttonsOf = (html: string) => [...html.matchAll(/<button[^>]*>/g)].map((match) => match[0])
    const isDisabled = (button: string | undefined) => button !== undefined && /\sdisabled=""/.test(button)
    const find = (buttons: string[], marker: string) => buttons.find((button) => button.includes(marker))

    const free = buttonsOf(renderWithState(Overlays, { tourStop: 2, activity: null }))
    expect(free).toHaveLength(3)
    expect(isDisabled(find(free, 'aria-label="Previous tour stop"'))).toBe(false)
    expect(isDisabled(find(free, 'data-testid="tour-next"'))).toBe(false)

    const inGame = buttonsOf(renderWithState(Overlays, { tourStop: 2, activity: CLIMB }))
    expect(isDisabled(find(inGame, 'aria-label="Previous tour stop"'))).toBe(true)
    expect(isDisabled(find(inGame, 'data-testid="tour-next"'))).toBe(true)
    expect(isDisabled(find(inGame, 'aria-label="End the tour"'))).toBe(false)
  })
})

describe('using things during a travel fade', () => {
  const box = { center: [0, 1.5, -3] as [number, number, number], size: [1, 1, 1] as [number, number, number], yaw: 0 }

  it('ignores the Use control and taps while traveling, and uses them once the fade ends', () => {
    const onUse = vi.fn()
    const unregister = registerInteractable({ id: 'test:lamp', zone: 'hub', box, label: () => 'Lamp', onUse })
    runtime.visibleZones.add('hub')
    const camera = new PerspectiveCamera(70, 16 / 9, 0.05, 100)
    camera.position.set(0, 1.5, 0)
    camera.lookAt(0, 1.5, -3)
    camera.updateMatrixWorld()
    runtime.camera = camera
    try {
      refreshTarget([0, 1.5, 0], [0, 0, -1])
      runtime.traveling = true
      expect(activateCurrentTarget()).toBe(false)
      expect(activateAtScreen(0, 0)).toBe(false)
      expect(onUse).not.toHaveBeenCalled()

      runtime.traveling = false
      expect(activateCurrentTarget()).toBe(true)
      expect(activateAtScreen(0, 0)).toBe(true)
      expect(onUse).toHaveBeenCalledTimes(2)
    } finally {
      unregister()
      runtime.camera = null
    }
  })

  it.each(['hobbies:climb:green', 'hobbies:climb:red', 'hobbies:dumbbell'])('keeps %s from starting while traveling or during another game', (id) => {
    const station = exhibits.get(id)!
    expect(station.enabled?.()).toBe(true)
    runtime.traveling = true
    expect(station.enabled?.()).toBe(false)
    runtime.traveling = false
    useGameStore.setState({ activity: CURL })
    expect(station.enabled?.()).toBe(false)
  })
})

describe('topping out', () => {
  function toppedClimb() {
    const climb = startClimb('green')
    while (stepClimb(climb, 1 / 60, handForMove('green', climb.hold)) !== 'topped') {
      // Every frame presses the hand the next move needs.
    }
    activityRuntime.climb = climb
    useGameStore.setState({ activity: CLIMB })
    return climb
  }

  it('announces the open vault when the climbing core is the last one found', () => {
    for (const id of DATA_CORE_IDS.filter((coreId) => coreId !== 'core:climbing')) {
      useGameStore.getState().collect(id)
    }
    const climb = toppedClimb()
    endClimb('topped')
    const state = useGameStore.getState()
    expect(state.activity).toBeNull()
    expect(state.collected).toContain('core:climbing')
    expect(state.bests['climb:green']).toBe(climb.movedAt)
    expect(toastTexts()).toContain(`All ${DATA_CORE_IDS.length} data cores found! The vault by the elevator is open.`)
  })

  it('counts the climbing core like any other when more are still hidden, and only once', () => {
    toppedClimb()
    endClimb('topped')
    expect(toastTexts()).toContain(`Data core found (1/${DATA_CORE_IDS.length})`)
    useGameStore.setState({ toasts: [] })
    toppedClimb()
    endClimb('topped')
    expect(useGameStore.getState().collected).toEqual(['core:climbing'])
    expect(toastTexts().some((text) => text.startsWith('Data core found'))).toBe(false)
  })
})
