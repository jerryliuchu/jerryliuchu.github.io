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
}

/** Puts the player at a viewpoint immediately (no fade). */
export function placePlayer(viewpoint: Viewpoint): void {
  const player = runtime.player
  if (player === null) {
    return
  }
  const [x, y, z] = viewpoint.position
  player.teleport(x, y, z)
  runtime.look.yaw = viewpoint.yaw
  runtime.look.pitch = viewpoint.pitch
}
