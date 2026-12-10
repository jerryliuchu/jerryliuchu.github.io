import { useGameStore, type Overlay } from '../state/gameStore'
import type { DataCoreId } from '../state/ids'
import { isTampered, tamperReason } from '../state/integrity'
import { basketballGame } from './hobbies/basketballGame'
import { ATRIUM_VIEWPOINT, polar, SPAWN, wingEntranceViewpoint, type Viewpoint } from './layout'
import { openMap, openPanel } from './input/pointerLock'
import { placePlayer, runtime } from './runtime'
import { activateCurrentTarget, getCurrentTarget, interactableIds } from './systems/interaction'
import { collectCore } from './systems/Challenges'
import { TOUR_STOPS } from './systems/tour'
import { inLobby, inWing, lookingAt } from './placements'
import { qualityStats } from './systems/AdaptiveQuality'

/**
 * Hooks for the end-to-end tests and the screenshot script, compiled in only when VITE_TEST_HOOKS=1 (see
 * `npm run build:e2e`). Production builds never include them.
 */
const VIEWS: Record<string, Viewpoint> = {
  spawn: SPAWN,
  atrium: ATRIUM_VIEWPOINT,
  'atrium-high': lookingAt(polar(200, 12.6, 4.4), [0, 3, 0]),
  lobby: lookingAt(inLobby([0, 0, -15.2]), inLobby([-4, 1.4, -18])),
  'vault-door': lookingAt(inLobby([-3.2, 0, -17.75]), inLobby([-8, 1.4, -17.75])),
  work: lookingAt(inWing('work', [3, 0, -27]), inWing('work', [-1, 2.5, -39])),
  projects: lookingAt(inWing('projects', [-3, 0, -27]), inWing('projects', [1, 2, -38])),
  education: lookingAt(inWing('education', [3, 0, -26]), inWing('education', [-1, 2.5, -37])),
  hobbies: lookingAt(inWing('hobbies', [4, 0, -26.5]), inWing('hobbies', [-4, 2.5, -44])),
  basketball: lookingAt(inWing('hobbies', [8, 0, -39.5]), inWing('hobbies', [8, 3.05, -45.1])),
  'ball-rack': lookingAt(inWing('hobbies', [10.6, 0, -41]), inWing('hobbies', [12.2, 0.9, -41])),
  'clear-balls': lookingAt(inWing('hobbies', [12.4, 0, -42.6]), inWing('hobbies', [13.93, 1.25, -42.6])),
  climbing: lookingAt(inWing('hobbies', [-8.5, 0.3, -41.5]), inWing('hobbies', [-8.5, 3.5, -45.6])),
  notebook: lookingAt(inWing('hobbies', [-11.5, 0, -30]), inWing('hobbies', [-13.15, 0.8, -30])),
  about: lookingAt(inWing('about', [4, 0, -27]), inWing('about', [-2, 2, -39])),
  faith: lookingAt(inWing('about', [-6.4, 0, -35.4]), inWing('about', [-9.7, 2.2, -37.4])),
  corridor: { ...wingEntranceViewpoint('work'), position: inWing('work', [0, 0, -15.5]) },
}

export interface LabTestHooks {
  state(): {
    frames: number
    position: { x: number; y: number; z: number }
    grounded: boolean
    zone: string
    target: string | null
    drawCalls: number
    triangles: number
    fps: number
    pixelRatio: number
    overlay: string | null
    mapOpen: boolean
    theme: string
    activity: string | null
    tampered: boolean
    tamperReason: string | null
    holdingBall: boolean
    looseBalls: number
    shotGuide: boolean
  }
  teleport(viewpoint: Viewpoint): void
  tourStopCount(): number
  visitTourStop(index: number, options?: { openPanel?: boolean }): void
  viewNames(): string[]
  goToView(name: string): void
  interactables(): string[]
  activateTarget(): boolean
  collect(id: DataCoreId): void
  openPanel(overlay: Overlay | null): void
  openMap(): void
}

declare global {
  interface Window {
    __lab?: LabTestHooks
  }
}

export function installTestHooks(): void {
  window.__lab = {
    state: () => {
      const player = runtime.player
      const store = useGameStore.getState()
      return {
        frames: runtime.frames,
        position: player === null ? { x: 0, y: 0, z: 0 } : { ...player.position },
        grounded: player?.grounded ?? false,
        zone: store.zone,
        target: getCurrentTarget()?.id ?? null,
        drawCalls: runtime.renderStats.calls,
        triangles: runtime.renderStats.triangles,
        fps: qualityStats.fps,
        pixelRatio: qualityStats.pixelRatio,
        overlay: store.overlay?.kind ?? null,
        mapOpen: store.mapOpen,
        theme: store.theme,
        activity: store.activity?.kind ?? null,
        tampered: isTampered(),
        tamperReason: tamperReason(),
        holdingBall: store.holdingBall,
        looseBalls: basketballGame.looseBallCount,
        shotGuide: store.settings.shotGuide,
      }
    },
    teleport: (viewpoint) => placePlayer(viewpoint),
    tourStopCount: () => TOUR_STOPS.length,
    visitTourStop: (index, options = {}) => {
      const stop = TOUR_STOPS[index]
      if (stop === undefined) {
        return
      }
      useGameStore.getState().closeOverlay()
      placePlayer(stop.viewpoint)
      if (options.openPanel ?? true) {
        stop.open()
      }
    },
    viewNames: () => Object.keys(VIEWS),
    goToView: (name) => {
      const view = VIEWS[name]
      if (view !== undefined) {
        useGameStore.getState().closeOverlay()
        placePlayer(view)
      }
    },
    interactables: () => interactableIds(),
    activateTarget: () => activateCurrentTarget(),
    collect: (id) => collectCore(id),
    // Same path as the game's own buttons, which also hand the mouse back from pointer lock.
    openPanel: (overlay) => (overlay === null ? useGameStore.getState().closeOverlay() : openPanel(overlay)),
    openMap: () => openMap(),
  }
  console.info('lab.testHooks.installed')
}
