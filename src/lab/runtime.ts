import type { PerspectiveCamera } from 'three'
import type { ZoneId } from '../state/ids'
import type { Viewpoint } from './layout'
import type { ColliderWorld } from './physics/colliders'
import type { PlayerController } from './physics/playerController'

/**
 * The lab's mutable, per-frame state, shared by the game loop, the 3D components and the HTML overlays without
 * going through React. Set up once by LabRoot when the world is built.
 */
export const runtime = {
  colliders: null as ColliderWorld | null,
  player: null as PlayerController | null,
  camera: null as PerspectiveCamera | null,
  canvas: null as HTMLCanvasElement | null,
  /** Camera orientation, as three.js rotation.y (yaw) and rotation.x (pitch). */
  look: { yaw: 0, pitch: 0 },
  /** Zones drawn this frame: the player's own, plus any visible through an open door. */
  visibleZones: new Set<ZoneId>(['hub']),
  /** How open each door is, 0 (shut) to 1 (open), by door id. */
  doorOpenness: new Map<string, number>(),
  /** Seconds since the lab started; drives animation. */
  time: 0,
  /** Frames drawn so far (the e2e tests and the first-frame watchdog read this). */
  frames: 0,
  /** Black-screen fade for teleports, 0 (clear) to 1 (black). */
  fade: 0,
  /** Draw calls and triangles in the last frame. */
  renderStats: { calls: 0, triangles: 0 },
  /** Set by the travel system; moves the player at the darkest point of a fade. */
  pendingViewpoint: null as Viewpoint | null,
  /** Whether a fade-and-move (fast travel, a tour stop) is under way; activities don't start until it finishes. */
  traveling: false,
  /** The anti-cheat movement referee, told about every move the game makes itself (set up by the game loop). */
  referee: null as { allowTeleport(target: { x: number; y: number; z: number }): void } | null,
}

/** How far the camera looks up or down, in radians; just short of straight up so the view never flips. */
export const PITCH_LIMIT = 1.45

/** The longest frame the lab simulates in one go; a longer stall (a hidden tab, a debugger pause) just slows the game. */
export const MAX_FRAME_SECONDS = 0.1

/**
 * A frame's duration as the game uses it: never negative (a clock set back mustn't rewind timers or refill stamina),
 * never NaN, and at most MAX_FRAME_SECONDS.
 */
export function clampFrameDelta(rawDelta: number): number {
  if (!Number.isFinite(rawDelta) || rawDelta <= 0) {
    return 0
  }
  return Math.min(rawDelta, MAX_FRAME_SECONDS)
}

/** Puts the player at a viewpoint immediately (no fade). */
export function placePlayer(viewpoint: Viewpoint): void {
  const player = runtime.player
  if (player === null) {
    return
  }
  const [x, y, z] = viewpoint.position
  runtime.referee?.allowTeleport({ x, y, z })
  player.teleport(x, y, z)
  runtime.look.yaw = viewpoint.yaw
  runtime.look.pitch = viewpoint.pitch
}
