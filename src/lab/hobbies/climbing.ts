import type { ClimbRoute } from '../../state/gameStore'
import { HOBBY_PLACES } from '../placements'
import type { Vec3Tuple } from '../layout'

/**
 * The bouldering wall's three routes. Holds are given as (across, up) in meters from the wall's bottom-left corner,
 * bottom to top. Consecutive holds alternate sides, so each move is a left-hand or right-hand reach.
 */
export const ROUTES: Record<ClimbRoute, { color: string; holds: [number, number][]; drainPerSecond: number; slipCost: number }> = {
  green: {
    color: '#39d98a',
    holds: [
      [1.6, 1.2],
      [1.1, 2.0],
      [1.9, 2.7],
      [1.3, 3.5],
      [2.1, 4.2],
      [1.5, 5.0],
      [2.2, 5.7],
      [1.6, 6.5],
      [2.0, 7.3],
    ],
    drainPerSecond: 4,
    slipCost: 10,
  },
  blue: {
    color: '#3f8cff',
    holds: [
      [4.0, 1.2],
      [3.3, 2.3],
      [4.4, 3.2],
      [3.5, 4.3],
      [4.6, 5.2],
      [3.8, 6.3],
      [4.3, 7.3],
    ],
    drainPerSecond: 6,
    slipCost: 14,
  },
  red: {
    color: '#ff5a5a',
    holds: [
      [6.4, 1.3],
      [7.3, 2.6],
      [6.0, 3.6],
      [7.1, 4.9],
      [5.9, 6.0],
      [6.8, 7.3],
    ],
    drainPerSecond: 8,
    slipCost: 18,
  },
}

export const ROUTE_ORDER: ClimbRoute[] = ['green', 'blue', 'red']

/** A hold's position in the Training Facility's frame, just proud of the wall. */
export function holdPosition([across, up]: [number, number]): Vec3Tuple {
  const wall = HOBBY_PLACES.climbingWall
  return [wall.left + across, up, wall.face + 0.07]
}

/** The shortest time one move between holds takes; a route can't be climbed faster than its moves allow. */
export const MOVE_SECONDS = 0.22

export type Hand = 'left' | 'right'

/** The hand that reaches from hold `index` to the next one: toward the side the next hold is on. */
export function handForMove(route: ClimbRoute, index: number): Hand | null {
  const holds = ROUTES[route].holds
  const from = holds[index]
  const to = holds[index + 1]
  if (from === undefined || to === undefined) {
    return null
  }
  return to[0] < from[0] ? 'left' : 'right'
}

/** The best time a route allows: every move after the first one, each at its quickest. */
export function fastestClimbSeconds(route: ClimbRoute): number {
  const moves = ROUTES[route].holds.length - 1
  return (moves - 1) * MOVE_SECONDS
}

export interface ClimbState {
  route: ClimbRoute
  hold: number
  stamina: number
  /** Seconds since the climb started. */
  elapsed: number
  /**
   * When the move onto `hold` was made, in climb seconds; the next move is allowed MOVE_SECONDS later. Once the climb
   * tops out, this is its time.
   */
  movedAt: number
  slips: number
}

export type ClimbEvent = 'moved' | 'slipped' | 'topped' | 'fell' | null

export function startClimb(route: ClimbRoute): ClimbState {
  // As if a move had just finished, so the first reach is allowed straight away.
  return { route, hold: 0, stamina: 100, elapsed: 0, movedAt: -MOVE_SECONDS, slips: 0 }
}

/** 0…1 progress of the move onto `hold` from the previous one, for the camera's easing. */
export function moveProgress(state: ClimbState): number {
  return Math.min(1, Math.max(0, (state.elapsed - state.movedAt) / MOVE_SECONDS))
}

/** Advances a climb by `delta` seconds, given the hand pressed this frame (if any). */
export function stepClimb(state: ClimbState, delta: number, pressed: Hand | null): ClimbEvent {
  const route = ROUTES[state.route]
  const frameStartedAt = state.elapsed
  state.elapsed += delta
  state.stamina -= route.drainPerSecond * delta
  if (state.stamina <= 0) {
    state.stamina = 0
    return 'fell'
  }
  const nextMoveAllowedAt = state.movedAt + MOVE_SECONDS
  if (pressed === null || nextMoveAllowedAt > state.elapsed) {
    return null
  }
  const needed = handForMove(state.route, state.hold)
  if (needed === null) {
    return null
  }
  if (pressed !== needed) {
    state.stamina -= route.slipCost
    state.slips += 1
    return state.stamina <= 0 ? 'fell' : 'slipped'
  }
  state.hold += 1
  // Presses are only seen once a frame. One in the frame the move became allowed counts from that moment, so the
  // quickest climb takes the same time at any refresh rate. A later press counts from its own frame, so time spent
  // waiting at a hold is never saved up for the moves after it.
  state.movedAt = nextMoveAllowedAt >= frameStartedAt ? nextMoveAllowedAt : state.elapsed
  return state.hold === route.holds.length - 1 ? 'topped' : 'moved'
}
