import { useGameStore, type TravelRequest } from '../../../state/gameStore'
import { closeMap } from '../../input/pointerLock'

/**
 * Travels somewhere from the map or the tour bar: closes whatever was open and lets the game loop fade, move the
 * player, and fade back in. Called from a click, so mouse look resumes straight away on desktop.
 */
export function travelTo(request: TravelRequest): void {
  const store = useGameStore.getState()
  if (store.mapOpen) {
    closeMap({ resumeLook: true })
  }
  store.closeOverlay()
  store.setTourStop(request.kind === 'tour' ? request.stop : null)
  store.requestTravel(request)
  console.info('lab.travel.requested', { request })
}
