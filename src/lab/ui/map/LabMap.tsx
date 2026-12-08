import { useGameStore } from '../../../state/gameStore'
import { countFoundCores, DATA_CORE_IDS } from '../../../state/ids'
import { closeMap } from '../../input/pointerLock'
import { TOUR_STOPS } from '../../systems/tour'
import { FloorPlan, FULL_PLAN_VIEWBOX, PlayerMarker } from './FloorPlan'
import { travelTo } from './travel'

/**
 * The full map that Tab opens over the game. It isn't a pause screen: the player keeps walking (WASD or the
 * joystick) while the freed cursor picks a room or a tour stop. Only the buttons take clicks and touches, so the
 * joystick keeps working through the map's empty areas on phones.
 */
export function LabMap() {
  const mapOpen = useGameStore((state) => state.mapOpen)
  const zone = useGameStore((state) => state.zone)
  const found = useGameStore((state) => countFoundCores(state.collected))
  const isTouch = useGameStore((state) => state.isTouch)
  if (!mapOpen) {
    return null
  }
  return (
    <div
      className={`pointer-events-none fixed inset-0 z-20 flex items-start justify-center p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:items-center sm:p-6 ${isTouch ? 'landscape:justify-end' : ''}`}
    >
      <section
        role="dialog"
        aria-label="Lab map"
        data-testid="lab-map"
        className={`grid max-h-[74dvh] w-[min(60rem,100%)] gap-3 overflow-y-auto rounded-3xl bg-lab-night/80 p-4 text-white shadow-2xl md:max-h-full md:grid-cols-[1fr_16rem] md:gap-4 [&_a]:pointer-events-auto [&_button]:pointer-events-auto ${
          isTouch ? 'landscape:max-h-full landscape:w-[56vw] landscape:grid-cols-[1fr_11rem]' : ''
        }`}
      >
        <svg viewBox={FULL_PLAN_VIEWBOX} className="aspect-square max-h-[min(40dvh,40rem)] w-full justify-self-center md:max-h-[min(70vh,40rem)]" role="group" aria-label="Floor plan of the lab">
          <FloorPlan interactive zone={zone} />
          <PlayerMarker size={1.15} />
        </svg>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-[0.72rem] tracking-[0.16em] text-lab-cyan uppercase">Lab map</p>
            <button type="button" className="min-h-10 min-w-10 rounded-full bg-white/10 px-3 text-sm font-semibold hover:bg-white/20" onClick={() => closeMap({ resumeLook: true })} aria-label="Close the map">
              ✕
            </button>
          </div>
          <p className="text-xs leading-snug text-white/75 sm:text-sm">
            {isTouch
              ? 'Keep moving with the joystick. Tap a room or a numbered stop to go there.'
              : 'WASD still moves you. Click a room or a numbered stop to go there; Tab or Esc closes the map.'}
          </p>
          <button type="button" className="mt-1 rounded-full bg-lab-cyan px-4 py-2.5 text-sm font-bold text-lab-night hover:brightness-110" onClick={() => travelTo({ kind: 'tour', stop: 0 })} data-testid="map-start-tour">
            Start the guided tour
          </button>
          {/*
            On touch screens and narrow windows the numbered badges on the plan stand in for this list (on a landscape
            phone it would run under the Jump button); screen readers still get it.
          */}
          <ol className={`space-y-0.5 text-sm ${isTouch ? 'sr-only' : 'sr-only md:not-sr-only'}`}>
            {TOUR_STOPS.map((stop, index) => (
              <li key={stop.title}>
                <button type="button" className="w-full rounded-lg px-2 py-1 text-left hover:bg-white/10" onClick={() => travelTo({ kind: 'tour', stop: index })}>
                  <span className="font-mono text-lab-gold">{String(index + 1).padStart(2, '0')}</span> {stop.title}
                </button>
              </li>
            ))}
          </ol>
          <p className={`font-mono text-xs text-white/65 ${isTouch ? '' : 'mt-auto'}`}>
            Data cores found: {found} / {DATA_CORE_IDS.length}
          </p>
        </div>
      </section>
    </div>
  )
}
