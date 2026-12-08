import { useRef, useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import { input } from '../input/input'
import { openPanel } from '../input/pointerLock'
import { activateAtScreen, activateCurrentTarget } from '../systems/interaction'
import { travelTo } from './map/travel'

const JOYSTICK_RADIUS = 56
const SPRINT_AT = 0.88
/** A touch that moves less than this and lifts within TAP_MS is a tap (use what was tapped), not a look. */
const TAP_PIXELS = 12
const TAP_MS = 280

interface Stick {
  pointerId: number
  originX: number
  originY: number
  x: number
  y: number
}

/**
 * Phone and tablet controls over the 3D view: a floating joystick wherever the left thumb lands, drag-to-look with
 * the right thumb, taps to use things, and buttons for jumping, using, the map, the tour and the menu.
 */
export function TouchControls() {
  const overlay = useGameStore((state) => state.overlay)
  const activity = useGameStore((state) => state.activity)
  const phase = useGameStore((state) => state.phase)
  const target = useGameStore((state) => state.target)
  const holdingBall = useGameStore((state) => state.holdingBall)
  const tourStop = useGameStore((state) => state.tourStop)
  const mapOpen = useGameStore((state) => state.mapOpen)
  const [stick, setStick] = useState<Stick | null>(null)
  const look = useRef<{ pointerId: number; x: number; y: number; startX: number; startY: number; startedAt: number } | null>(null)

  if (phase !== 'playing') {
    return null
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) {
      return
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch (error) {
      // Capture only keeps a drag that leaves the screen edge; the controls work without it.
      console.warn('lab.touch.captureFailed', { error })
    }
    const onLeft = event.clientX < window.innerWidth * 0.45
    if (onLeft && stick === null && activity === null) {
      setStick({ pointerId: event.pointerId, originX: event.clientX, originY: event.clientY, x: 0, y: 0 })
    } else if (look.current === null) {
      look.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, startedAt: performance.now() }
    }
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (stick !== null && event.pointerId === stick.pointerId) {
      let dx = event.clientX - stick.originX
      let dy = event.clientY - stick.originY
      const length = Math.hypot(dx, dy)
      if (length > JOYSTICK_RADIUS) {
        dx = (dx / length) * JOYSTICK_RADIUS
        dy = (dy / length) * JOYSTICK_RADIUS
      }
      input.joystick.x = dx / JOYSTICK_RADIUS
      input.joystick.y = -dy / JOYSTICK_RADIUS
      input.joystick.sprint = length / JOYSTICK_RADIUS >= SPRINT_AT
      setStick({ ...stick, x: dx, y: dy })
      return
    }
    const current = look.current
    if (current !== null && event.pointerId === current.pointerId) {
      input.look.x += event.clientX - current.x
      input.look.y += event.clientY - current.y
      current.x = event.clientX
      current.y = event.clientY
    }
  }
  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (stick !== null && event.pointerId === stick.pointerId) {
      setStick(null)
      input.joystick.x = 0
      input.joystick.y = 0
      input.joystick.sprint = false
      return
    }
    const current = look.current
    if (current !== null && event.pointerId === current.pointerId) {
      look.current = null
      const moved = Math.hypot(event.clientX - current.startX, event.clientY - current.startY)
      // With the map open, taps belong to the map; a tap that misses its buttons shouldn't use something behind it.
      if (event.type === 'pointerup' && moved < TAP_PIXELS && performance.now() - current.startedAt < TAP_MS && activity === null && !mapOpen) {
        activateAtScreen((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1)
      }
    }
  }

  const blocked = overlay !== null
  return (
    <>
      <div
        className={`fixed inset-0 z-10 touch-none ${blocked ? 'pointer-events-none' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        data-testid="touch-layer"
      >
        {stick !== null ? (
          <div className="pointer-events-none fixed h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/50 bg-white/10" style={{ left: stick.originX, top: stick.originY }} data-testid="joystick">
            <div className="absolute top-1/2 left-1/2 h-12 w-12 rounded-full bg-white/70 shadow-lg" style={{ transform: `translate(calc(-50% + ${stick.x}px), calc(-50% + ${stick.y}px))` }} />
          </div>
        ) : (
          <p className="pointer-events-none fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-6 font-mono text-[0.7rem] text-white/80 text-shadow-md">Drag here to move</p>
        )}
      </div>

      {!blocked && activity === null ? (
        <div className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20 flex flex-col items-end gap-3">
          {(target !== null || holdingBall) && !mapOpen ? (
            <button
              type="button"
              className="h-16 w-16 touch-none rounded-full bg-lab-cyan/90 text-sm font-bold text-lab-night shadow-xl active:scale-95"
              onPointerDown={(event) => {
                event.preventDefault()
                input.useHeld = true
                if (!holdingBall) {
                  activateCurrentTarget()
                }
              }}
              onPointerUp={() => (input.useHeld = false)}
              onPointerCancel={() => (input.useHeld = false)}
              data-testid="touch-use"
            >
              {holdingBall ? 'Shoot' : 'Use'}
            </button>
          ) : null}
          <button
            type="button"
            className="h-20 w-20 touch-none rounded-full bg-white/85 text-base font-bold text-lab-night shadow-xl active:scale-95"
            onPointerDown={(event) => {
              event.preventDefault()
              input.jumpRequested = true
            }}
            data-testid="touch-jump"
          >
            Jump
          </button>
        </div>
      ) : null}

      {!blocked && !mapOpen ? (
        <div className="fixed top-[max(3.7rem,calc(env(safe-area-inset-top)+3rem))] right-[max(1rem,env(safe-area-inset-right))] z-20 flex gap-2">
          {/* The tour moves the player, so it waits until a climb or curl set is over; the menu stays. */}
          {tourStop === null && activity === null ? <TopButton label="Tour" testId="touch-tour" onPress={() => travelTo({ kind: 'tour', stop: 0 })} /> : null}
          <TopButton label="☰" testId="touch-menu" onPress={() => openPanel({ kind: 'pause' })} />
        </div>
      ) : null}
    </>
  )
}

function TopButton({ label, onPress, testId }: { label: string; onPress: () => void; testId: string }) {
  return (
    <button type="button" className="min-h-11 min-w-11 rounded-full bg-lab-night/85 px-3 text-sm font-semibold text-white shadow-lg" onClick={onPress} data-testid={testId}>
      {label}
    </button>
  )
}
