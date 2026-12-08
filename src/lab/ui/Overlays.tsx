import { useGameStore } from '../../state/gameStore'
import { TOUR_STOPS } from '../systems/tour'
import { InfoPanel } from './InfoPanel'
import { LabMap } from './map/LabMap'
import { travelTo } from './map/travel'
import { Notebook } from './Notebook'
import { PauseMenu } from './PauseMenu'
import { SlidePanel } from './SlidePanel'

/** Whichever panel is open, the full map (Tab), and the tour bar while the guided tour runs. */
export function Overlays() {
  const overlay = useGameStore((state) => state.overlay)
  return (
    <>
      {overlay?.kind === 'pause' ? <PauseMenu /> : null}
      {overlay?.kind === 'slides' ? <SlidePanel deck={overlay.deck} /> : null}
      {overlay?.kind === 'info' ? <InfoPanel topic={overlay.topic} /> : null}
      {overlay?.kind === 'notebook' ? <Notebook /> : null}
      <LabMap />
      <TourBar />
    </>
  )
}

function TourBar() {
  const stop = useGameStore((state) => state.tourStop)
  // The tour can't move a player who is mid-climb or mid-set (travelTo refuses too); ending the tour still works.
  const inGame = useGameStore((state) => state.activity !== null)
  if (stop === null) {
    return null
  }
  const go = (next: number | null) => {
    if (next !== null) {
      travelTo({ kind: 'tour', stop: next })
      return
    }
    const store = useGameStore.getState()
    store.closeOverlay()
    store.setTourStop(null)
    console.info('lab.tour.ended', { at: stop })
  }
  const current = TOUR_STOPS[stop]
  const isLast = stop >= TOUR_STOPS.length - 1
  const travelHint = inGame ? 'Leave the game first' : undefined
  return (
    <div className="fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 flex justify-center px-3" data-testid="tour-bar">
      <div className="flex max-w-full items-center gap-2 rounded-full bg-lab-night/90 py-1.5 pr-1.5 pl-4 text-white shadow-xl">
        <span className="truncate font-mono text-xs sm:text-sm">
          Tour {stop + 1}/{TOUR_STOPS.length} · {current?.title}
        </span>
        <button
          type="button"
          className="rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-40"
          disabled={stop === 0 || inGame}
          title={travelHint}
          onClick={() => go(stop - 1)}
          aria-label="Previous tour stop"
        >
          ◀
        </button>
        <button
          type="button"
          className="rounded-full bg-lab-cyan px-3 py-1.5 text-sm font-semibold text-lab-night disabled:opacity-40"
          disabled={!isLast && inGame}
          title={isLast ? undefined : travelHint}
          onClick={() => go(isLast ? null : stop + 1)}
          data-testid="tour-next"
        >
          {isLast ? 'Finish' : 'Next ▶'}
        </button>
        <button type="button" className="rounded-full px-3 py-1.5 text-sm hover:bg-white/10" onClick={() => go(null)} aria-label="End the tour">
          ✕
        </button>
      </div>
    </div>
  )
}
