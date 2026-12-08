import { useEffect, useRef } from 'react'
import { useGameStore } from '../../state/gameStore'
import { countFoundCores, DATA_CORE_IDS } from '../../state/ids'
import { runtime } from '../runtime'
import { Minimap } from './map/Minimap'
import { useAnimationFrame } from './useAnimationFrame'

/** The always-on overlay while playing: the minimap, crosshair, the prompt for what is targeted, data cores found. */
export function Hud() {
  const phase = useGameStore((state) => state.phase)
  if (phase !== 'playing') {
    return <Fade />
  }
  return (
    <>
      <Fade />
      <Minimap />
      <Crosshair />
      <Prompt />
      <CoreCounter />
      <ClickToLook />
      <Toasts />
    </>
  )
}

function Crosshair() {
  const isTouch = useGameStore((state) => state.isTouch)
  const hasTarget = useGameStore((state) => state.target !== null)
  const overlay = useGameStore((state) => state.overlay)
  const mapOpen = useGameStore((state) => state.mapOpen)
  if (isTouch || overlay !== null || mapOpen) {
    return null
  }
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-150 ${
        hasTarget ? 'h-5 w-5 border-2 border-lab-cyan bg-lab-cyan/15' : 'h-1.5 w-1.5 bg-white shadow-[0_0_0_1.5px_rgba(14,26,38,0.55)]'
      }`}
    />
  )
}

function Prompt() {
  const target = useGameStore((state) => state.target)
  const isTouch = useGameStore((state) => state.isTouch)
  const overlay = useGameStore((state) => state.overlay)
  const mapOpen = useGameStore((state) => state.mapOpen)
  if (target === null || overlay !== null || mapOpen) {
    return null
  }
  return (
    <div className="pointer-events-none fixed bottom-[22%] left-1/2 z-10 -translate-x-1/2 sm:bottom-[30%]" data-testid="interact-prompt">
      <div className="flex items-center gap-2 rounded-full bg-lab-night/80 px-4 py-2 text-sm font-semibold text-white shadow-lg">
        {!isTouch ? <kbd className="rounded-md bg-white/15 px-1.5 py-0.5 font-mono text-xs">E</kbd> : null}
        <span>{target.label}</span>
      </div>
    </div>
  )
}

function CoreCounter() {
  const found = useGameStore((state) => countFoundCores(state.collected))
  const mapOpen = useGameStore((state) => state.mapOpen)
  // The open map shows the count itself, and on phones this chip would sit on the map's corner.
  if (mapOpen) {
    return null
  }
  return (
    <div
      className="pointer-events-none fixed top-[max(1rem,env(safe-area-inset-top))] right-4 z-10 flex items-center gap-2 rounded-full bg-lab-night/80 px-3 py-1.5 font-mono text-xs font-semibold text-white sm:right-6"
      data-testid="core-counter"
      title="Data cores found"
    >
      <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rotate-45 bg-lab-cyan shadow-[0_0_8px_rgba(18,198,227,0.9)]" />
      {found} / {DATA_CORE_IDS.length}
    </div>
  )
}

function ClickToLook() {
  const isTouch = useGameStore((state) => state.isTouch)
  const locked = useGameStore((state) => state.pointerLocked)
  const overlay = useGameStore((state) => state.overlay)
  const mapOpen = useGameStore((state) => state.mapOpen)
  if (isTouch || locked || overlay !== null || mapOpen) {
    return null
  }
  return (
    <div className="pointer-events-none fixed top-1/2 left-1/2 z-10 -translate-x-1/2 translate-y-8">
      <p className="rounded-full bg-lab-night/85 px-4 py-2 text-sm font-semibold text-white">Click to look around</p>
    </div>
  )
}

const CENTERED_TOASTS = 'left-1/2 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2'

/**
 * Where toasts sit. Normally they're below the minimap, zone label and parkour timer. While the map is open they move
 * off its rooms: to the bottom (above the phone's Jump button), or on a landscape phone into the free left column.
 */
function toastPlacement({ mapOpen, isTouch }: { mapOpen: boolean; isTouch: boolean }): string {
  if (!mapOpen) {
    return `${CENTERED_TOASTS} top-[max(17.5rem,calc(env(safe-area-inset-top)+17rem))] sm:top-80 lg:top-40`
  }
  if (isTouch) {
    return `${CENTERED_TOASTS} bottom-[max(7rem,calc(env(safe-area-inset-bottom)+6rem))] landscape:top-[max(1rem,env(safe-area-inset-top))] landscape:bottom-auto landscape:left-[max(1rem,env(safe-area-inset-left))] landscape:w-[calc(44vw-2.5rem)] landscape:translate-x-0`
  }
  return `${CENTERED_TOASTS} bottom-6`
}

function Toasts() {
  const toasts = useGameStore((state) => state.toasts)
  const dismiss = useGameStore((state) => state.dismissToast)
  const mapOpen = useGameStore((state) => state.mapOpen)
  const isTouch = useGameStore((state) => state.isTouch)
  useEffect(() => {
    if (toasts.length === 0) {
      return
    }
    const oldest = toasts[0]!
    const timer = setTimeout(() => dismiss(oldest.id), 3200)
    return () => clearTimeout(timer)
  }, [toasts, dismiss])
  return (
    <div
      className={`pointer-events-none fixed z-[25] flex flex-col items-center gap-2 ${toastPlacement({ mapOpen, isTouch })}`}
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <p
          key={toast.id}
          className={`rounded-xl px-4 py-2 text-center text-sm font-semibold shadow-lg ${
            toast.tone === 'success' ? 'bg-lab-cyan/90 text-lab-night' : 'bg-lab-night/80 text-white'
          }`}
        >
          {toast.text}
        </p>
      ))}
    </div>
  )
}

/** The black fade used when the map or the tour moves the player. Driven every frame from runtime.fade. */
function Fade() {
  const element = useRef<HTMLDivElement>(null)
  useAnimationFrame(() => {
    if (element.current !== null) {
      element.current.style.opacity = String(runtime.fade)
      element.current.style.visibility = runtime.fade > 0 ? 'visible' : 'hidden'
    }
  })
  return <div ref={element} aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 bg-lab-night" style={{ opacity: 0, visibility: 'hidden' }} />
}
