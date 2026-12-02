import { WING_IDS, type ZoneId } from '../../state/ids'
import { runtime } from '../runtime'

/** Door ids, matching world/Doors.tsx. */
export const doorId = {
  wing: (wing: (typeof WING_IDS)[number]) => `door:${wing}`,
  vault: 'door:vault',
  elevator: 'door:elevator',
} as const

const OPEN_ENOUGH_TO_SEE_THROUGH = 0.02

function doorOpen(id: string): boolean {
  return (runtime.doorOpenness.get(id) ?? 0) > OPEN_ENOUGH_TO_SEE_THROUGH
}

/**
 * Which zones to draw this frame: the player's own, and whatever is visible through open doors. Wings sit behind
 * corridors whose doors close when nobody is near, so most of the lab is skipped most of the time.
 */
export function updateVisibleZones(playerZone: ZoneId): void {
  const visible = runtime.visibleZones
  visible.clear()
  visible.add(playerZone)
  if (playerZone === 'hub') {
    for (const wing of WING_IDS) {
      if (doorOpen(doorId.wing(wing))) {
        visible.add(`corridor:${wing}`)
        visible.add(`wing:${wing}`)
      }
    }
    if (doorOpen(doorId.vault)) {
      visible.add('vault')
    }
    return
  }
  if (playerZone === 'vault') {
    visible.add('hub')
    return
  }
  const wing = playerZone.split(':')[1] as (typeof WING_IDS)[number]
  visible.add(`corridor:${wing}`)
  visible.add(`wing:${wing}`)
  if (doorOpen(doorId.wing(wing))) {
    visible.add('hub')
  }
}
