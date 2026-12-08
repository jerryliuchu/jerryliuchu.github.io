import type { ColliderWorld } from '../../../src/lab/physics/colliders'
import { DEFAULT_TUNING, PlayerController, RUNNING_SHOES_MULTIPLIER, type MoveIntent } from '../../../src/lab/physics/playerController'
import type { RecordedLab } from './geometry-lab'

/** Frame rates a visitor might play at, plus an uneven one with hitches. */
export type FramePattern = 30 | 60 | 120 | 144 | 240 | 'jittery'
export const FRAME_PATTERNS: FramePattern[] = [30, 60, 120, 144, 240, 'jittery']

/** mulberry32: a tiny seeded generator, so every run is the same. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Frame lengths for a pattern: steady, or jittery (4–33 ms, with a 100 ms hitch now and then). */
export function frameClock(pattern: FramePattern, seed = 1): () => number {
  if (pattern !== 'jittery') {
    return () => 1 / pattern
  }
  const random = seededRandom(seed)
  return () => (random() < 0.03 ? 0.1 : 1 / 240 + random() * (1 / 30 - 1 / 240))
}

/** The yaw (three.js rotation.y) that faces from (x, z) toward (tx, tz); forward movement goes along (−sin, −cos). */
export function yawToward(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - x), -(tz - z))
}

export const IDLE: MoveIntent = { strafe: 0, forward: 0, sprint: false }
export const WALK: MoveIntent = { strafe: 0, forward: 1, sprint: false }
export const SPRINT: MoveIntent = { strafe: 0, forward: 1, sprint: true }
export const BACK: MoveIntent = { strafe: 0, forward: -1, sprint: false }

/** How high a plain jump lifts the feet, plus the ledge assist that still lands one coming up short. */
export const JUMP_REACH = DEFAULT_TUNING.jumpSpeed ** 2 / (2 * DEFAULT_TUNING.gravity) + DEFAULT_TUNING.ledgeAssistHeight

export function playerAt(world: ColliderWorld, at: readonly [number, number, number], speedMultiplier = 1): PlayerController {
  const player = new PlayerController(world)
  player.setRunningShoes(speedMultiplier === RUNNING_SHOES_MULTIPLIER)
  player.teleport(at[0], at[1], at[2])
  // Settle onto whatever is underneath.
  for (let frame = 0; frame < 36; frame++) {
    player.update(1 / 120, IDLE, 0)
  }
  return player
}

/**
 * Whether the player's feet rest at the top of something drawn under their footprint: what a visitor sees them
 * standing on. Feet resting on an edge sit a little below its top (the capsule's rounded bottom leans on the edge, at
 * most half its radius down), so a top that far above the feet counts too. False means a collider holds them up with
 * nothing drawn at that height: standing on air.
 */
export function onDrawnTop(lab: RecordedLab, player: PlayerController): boolean {
  const { x, y, z } = player.position
  return lab.drawn.at(x, z, DEFAULT_TUNING.radius).some((shape) => shape.top >= y - 0.02 && shape.top <= y + DEFAULT_TUNING.radius / 2)
}
