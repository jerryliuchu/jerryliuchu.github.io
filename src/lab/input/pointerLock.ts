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

/** Closes the open panel and, when called from a click, returns straight to mouse look. */
export function closePanelAndResume(): void {
  useGameStore.getState().closeOverlay()
  requestLook()
}
