import { useRef } from 'react'
import { useGameStore } from '../../../state/gameStore'
import { zoneLabel } from '../../../state/ids'
import { openMap } from '../../input/pointerLock'
import { runtime } from '../../runtime'
import { useAnimationFrame } from '../useAnimationFrame'
import { FloorPlan, PlayerMarker } from './FloorPlan'

/** Meters from the player to the minimap's edge. */
const MINIMAP_RADIUS = 22

/**
 * The always-on minimap in the top-left corner, like Fortnite's: north stays up, the plan scrolls under a fixed "you
 * are here" arrow, and the room you're in glows. Tab (or a tap on phones) opens the full map. Where you are, in
 * words, sits underneath.
 */
export function Minimap() {
  const zone = useGameStore((state) => state.zone)
  const isTouch = useGameStore((state) => state.isTouch)
  const mapOpen = useGameStore((state) => state.mapOpen)
  const plan = useRef<SVGSVGElement>(null)
  useAnimationFrame(() => {
    const player = runtime.player
    if (player !== null && plan.current !== null) {
      const { x, z } = player.renderPosition
      plan.current.setAttribute('viewBox', `${x - MINIMAP_RADIUS} ${z - MINIMAP_RADIUS} ${MINIMAP_RADIUS * 2} ${MINIMAP_RADIUS * 2}`)
    }
  })
  return (
    <div
      className={`pointer-events-none fixed top-[max(1rem,env(safe-area-inset-top))] left-[max(1rem,env(safe-area-inset-left))] z-20 flex flex-col items-start gap-2 sm:left-[max(1.5rem,env(safe-area-inset-left))] ${mapOpen ? 'invisible' : ''}`}
    >
      <button
        type="button"
        className="pointer-events-auto relative h-30 w-30 shrink-0 overflow-hidden rounded-full bg-lab-night/80 shadow-lg ring-2 ring-white/25 sm:h-40 sm:w-40"
        onClick={() => openMap()}
        aria-label="Open the map"
        data-testid="minimap"
      >
        <svg ref={plan} viewBox={`${-MINIMAP_RADIUS} ${-MINIMAP_RADIUS} ${MINIMAP_RADIUS * 2} ${MINIMAP_RADIUS * 2}`} className="pointer-events-none h-full w-full" aria-hidden="true">
          <FloorPlan interactive={false} zone={zone} />
          <PlayerMarker size={0.85} />
        </svg>
        <span aria-hidden="true" className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 font-mono text-[0.6rem] font-bold text-white/85">
          N
        </span>
        {!isTouch ? (
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-lab-night/70 px-1.5 font-mono text-[0.55rem] whitespace-nowrap text-white/85">
            Tab · map
          </span>
        ) : null}
      </button>
      <div className="pointer-events-none" data-testid="zone-label">
        <p className="lab-kicker text-white text-shadow-[0_1px_3px_rgba(0,0,0,0.6)]">Underground Lab</p>
        <p className="text-lg font-bold text-white text-shadow-[0_1px_4px_rgba(0,0,0,0.6)]">{zoneLabel(zone)}</p>
      </div>
    </div>
  )
}
