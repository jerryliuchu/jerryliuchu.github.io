import { useGameStore, type Overlay } from '../../state/gameStore'
import { runtime } from '../runtime'
import { releaseAll } from './input'

/**
 * Mouse look on desktop uses the Pointer Lock API: the cursor hides and mouse movement turns the camera. Browsers
 * only grant the lock from a click (or key press) handler, so `requestLook` must be called from one.
 */
export function requestLook(): void {
  const canvas = runtime.canvas
  const state = useGameStore.getState()
  if (canvas === null || state.isTouch || state.phase !== 'playing' || document.pointerLockElement === canvas) {
    return
  }
  try {
    const result = canvas.requestPointerLock() as unknown
    if (result instanceof Promise) {
      result.catch((error: unknown) => console.warn('lab.pointerLock.refused', { error }))
    }
  } catch (error) {
    console.warn('lab.pointerLock.unavailable', { error })
  }
}

export function releaseLook(): void {
  if (document.pointerLockElement !== null) {
    document.exitPointerLock()
  }
}

/** Opens a panel: frees the cursor so it can click, and stops the player from walking off. */
export function openPanel(overlay: Overlay): void {
  releaseAll()
  useGameStore.getState().openOverlay(overlay)
  releaseLook()
}

/**
 * The toast for the map or a fast travel asked for during a climb or a curl set. Both are refused rather than run,
 * since the game would carry on around a player who is no longer at its station.
 */
export function leaveGameFirstMessage(toDo: 'open the map' | 'travel'): string {
  return `Leave the game first (Q, or Leave on its card) to ${toDo}.`
}

/**
 * Opens the full map over the game. The cursor is freed so it can click rooms and tour stops, but the player keeps
 * walking. The map is marked open before the lock is released, so losing the lock doesn't pause the game.
 */
export function openMap({ fromPanel = false }: { fromPanel?: boolean } = {}): boolean {
  const state = useGameStore.getState()
  const blockedByPanel = state.overlay !== null && !fromPanel
  if (state.phase !== 'playing' || blockedByPanel || state.activity !== null || state.mapOpen) {
    console.info('lab.map.openSkipped', { phase: state.phase, overlay: state.overlay?.kind ?? null, activity: state.activity?.kind ?? null, mapOpen: state.mapOpen })
    if (state.activity !== null) {
      state.toast(leaveGameFirstMessage('open the map'))
    }
    return false
  }
  // From a panel's button the panel gives way to the map; the cursor is already free there.
  state.closeOverlay()
  state.setMapOpen(true)
  releaseLook()
  console.info('lab.map.opened', { fromPanel })
  return true
}

/**
 * Closes the map. From a key press or click, mouse look resumes straight away; Esc can't grant pointer lock (browsers
 * don't count it as a gesture), so it closes without trying and "Click to look around" shows instead.
 */
export function closeMap({ resumeLook }: { resumeLook: boolean }): void {
  useGameStore.getState().setMapOpen(false)
  if (resumeLook) {
    requestLook()
  }
  console.info('lab.map.closed', { resumeLook })
}

/** Closes the open panel and, when called from a click, returns straight to mouse look. */
export function closePanelAndResume(): void {
  useGameStore.getState().closeOverlay()
  requestLook()
}
