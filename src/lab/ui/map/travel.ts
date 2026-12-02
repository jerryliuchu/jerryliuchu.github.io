import { useGameStore, type TravelRequest } from '../../../state/gameStore'
import { closeMap } from '../../input/pointerLock'

/**
 * Travels somewhere from the map or the tour bar: closes whatever was open and lets the game loop fade, move the
 * player, and fade back in. Leaving the map for a room resumes mouse look straight away on desktop (this runs from a
 * click); a tour stop opens its panel on arrival, so the cursor stays free for it.
 */
export function travelTo(request: TravelRequest): void {
  const store = useGameStore.getState()
  if (store.mapOpen) {
    closeMap({ resumeLook: request.kind !== 'tour' })
  }
  store.closeOverlay()
  store.setTourStop(request.kind === 'tour' ? request.stop : null)
  store.requestTravel(request)
  console.info('lab.travel.requested', { request })
}
