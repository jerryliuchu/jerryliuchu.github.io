import { useGameStore, type TravelRequest } from '../../../state/gameStore'
import { closeMap, leaveGameFirstMessage } from '../../input/pointerLock'

/**
 * Travels somewhere from the map or the tour bar: closes whatever was open and lets the game loop fade, move the
 * player, and fade back in. Leaving the map for a room resumes mouse look straight away on desktop (this runs from a
 * click); a tour stop opens its panel on arrival, so the cursor stays free for it. Refused during a climb or a curl
 * set, which keep running at their station; returns whether the travel was requested.
 */
export function travelTo(request: TravelRequest): boolean {
  const store = useGameStore.getState()
  if (store.activity !== null) {
    console.info('lab.travel.refused', { request, activity: store.activity.kind })
    store.toast(leaveGameFirstMessage('travel'))
    return false
  }
  if (store.mapOpen) {
    closeMap({ resumeLook: request.kind !== 'tour' })
  }
  store.closeOverlay()
  store.setTourStop(request.kind === 'tour' ? request.stop : null)
  store.requestTravel(request)
  console.info('lab.travel.requested', { request })
  return true
}
