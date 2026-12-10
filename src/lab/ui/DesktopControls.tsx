import { useEffect } from 'react'
import { useGameStore } from '../../state/gameStore'
import { input, releaseAll } from '../input/input'
import { closeMap, openMap, requestLook } from '../input/pointerLock'
import { runtime } from '../runtime'
import { activateCurrentTarget } from '../systems/interaction'
import { toggleShotGuide } from './shotGuide'

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}

/** Presses "use": during an activity it is that activity's action; holding the ball it charges a shot. */
function pressUse(): void {
  const state = useGameStore.getState()
  input.useHeld = true
  if (state.activity !== null) {
    input.actionRequested = true
  } else if (!state.holdingBall) {
    activateCurrentTarget()
  }
}

/**
 * Keyboard and mouse: WASD/arrows move, Shift sprints, Space jumps, E or a click uses, Tab opens and closes the map,
 * M mutes, Q leaves an activity. Mouse look needs pointer lock, which a click on the lab grants; Esc gives it back and
 * opens the pause menu. While the map is open the player still walks, but clicks belong to the map.
 */
export function DesktopControls() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = useGameStore.getState()
      if (state.phase !== 'playing' || isTypingTarget(event.target)) {
        return
      }
      if (event.code === 'Tab') {
        event.preventDefault()
        if (event.repeat) {
          return
        }
        if (state.mapOpen) {
          closeMap({ resumeLook: true })
        } else {
          openMap()
        }
        return
      }
      if (event.code === 'KeyG' && !event.repeat && state.holdingBall && state.overlay === null) {
        toggleShotGuide()
        return
      }
      if (event.code === 'KeyM' && !event.repeat) {
        state.updateSettings({ sound: !state.settings.sound })
        state.toast(state.settings.sound ? 'Sound off' : 'Sound on')
        return
      }
      if (event.code === 'Escape' && state.mapOpen) {
        closeMap({ resumeLook: false })
        return
      }
      if (event.code === 'Escape' && state.overlay !== null) {
        state.closeOverlay()
        return
      }
      if (state.overlay !== null) {
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        if (!event.repeat) {
          if (state.activity !== null) {
            input.actionRequested = true
          } else {
            input.jumpRequested = true
          }
        }
        return
      }
      if (event.code === 'KeyE') {
        if (!event.repeat && !state.mapOpen) {
          pressUse()
        }
        return
      }
      if (event.code === 'KeyQ' && !event.repeat) {
        input.exitRequested = true
        return
      }
      input.keys.add(event.code)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      input.keys.delete(event.code)
      if (event.code === 'KeyE') {
        input.useHeld = false
      }
    }
    const onMouseDown = (event: MouseEvent) => {
      const state = useGameStore.getState()
      if (event.button !== 0 || state.phase !== 'playing' || state.overlay !== null || state.mapOpen || event.target !== runtime.canvas) {
        return
      }
      if (document.pointerLockElement === runtime.canvas) {
        pressUse()
      } else {
        requestLook()
      }
    }
    const onMouseUp = (event: MouseEvent) => {
      if (event.button === 0) {
        input.useHeld = false
      }
    }
    const onMouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement === runtime.canvas) {
        input.look.x += event.movementX
        input.look.y += event.movementY
      }
    }
    const onPointerLockChange = () => {
      const state = useGameStore.getState()
      const locked = document.pointerLockElement === runtime.canvas
      state.setPointerLocked(locked)
      if (!locked && state.mapOpen) {
        // The map freed the cursor on purpose: keep walking (held keys stay held) and don't pause.
        return
      }
      if (!locked) {
        releaseAll()
        if (state.phase === 'playing' && state.overlay === null) {
          state.openOverlay({ kind: 'pause' })
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('blur', releaseAll)
    document.addEventListener('pointerlockchange', onPointerLockChange)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('blur', releaseAll)
      document.removeEventListener('pointerlockchange', onPointerLockChange)
    }
  }, [])
  return null
}
