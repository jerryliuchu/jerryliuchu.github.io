import type { WingId, ZoneId } from '../state/ids'

/**
 * The lab's floor plan, the one place that says where everything is. Units are meters; y is up; the hub's center is
 * the origin. Directions are compass angles in degrees, clockwise from north (−z): 0 north, 90 east (+x), 180 south.
 *
 * Everything inside a wing is placed in that wing's own frame, where −z points out from the hub along the wing's
 * angle and +x is to the right when facing out. A wing frame's three.js rotation.y is −angle.
 */

export type Vec3Tuple = [number, number, number]

export interface Frame {
  origin: Vec3Tuple
  /** three.js rotation.y of the frame. */
  yaw: number
}

export const DEG = Math.PI / 180

export const HUB = {
  /** Inner face of the round wall. */
  radius: 14,
  wallThickness: 0.6,
  height: 11,
  /** The mezzanine catwalk runs around the wall, from this radius out to the wall. */
  catwalkInnerRadius: 11,
  catwalkTop: 4.4,
  catwalkThickness: 0.45,
  railingHeight: 1.05,
  /** The holo-map table at the center. */
  tableRadius: 1.7,
} as const

export const DOORWAY = { width: 4.4, height: 3.9 } as const

/** Corridors run radially from the hub wall to their wing. */
export const CORRIDOR = { start: HUB.radius, end: 24, width: 4, height: 4.2 } as const

export interface WingSpec {
  id: WingId
  angle: number
  width: number
  depth: number
  height: number
  color: string
}

export const WINGS: Record<WingId, WingSpec> = {
  work: { id: 'work', angle: 0, width: 20, depth: 16, height: 6.5, color: '#12c6e3' },
  projects: { id: 'projects', angle: 60, width: 22, depth: 16, height: 6.5, color: '#8b7cf6' },
  education: { id: 'education', angle: 120, width: 18, depth: 14, height: 6, color: '#fdb515' },
  hobbies: { id: 'hobbies', angle: 240, width: 28, depth: 22, height: 8.5, color: '#39d98a' },
  about: { id: 'about', angle: 300, width: 20, depth: 16, height: 6, color: '#ff7a6b' },
}

/** The arrival lobby, south of the hub, with the elevator at its far end and the vault off its east side. */
export const LOBBY = { angle: 180, start: HUB.radius, end: 21, width: 9, height: 4.6 } as const
export const ELEVATOR = { start: LOBBY.end, end: 23.6, width: 3.4, height: 3.2 } as const
/** In the lobby frame: local x from −10 to −5 is east of the lobby. */
export const VAULT = { minX: -10.5, maxX: -5, start: 15, end: 20.5, height: 3.6, doorWidth: 1.8 } as const

export function wingFrame(wing: WingId): Frame {
  return { origin: [0, 0, 0], yaw: -WINGS[wing].angle * DEG }
}

export const LOBBY_FRAME: Frame = { origin: [0, 0, 0], yaw: -LOBBY.angle * DEG }

/** A point in a frame → world. */
export function toWorld(frame: Frame, local: Vec3Tuple): Vec3Tuple {
  const cos = Math.cos(frame.yaw)
  const sin = Math.sin(frame.yaw)
  const [x, y, z] = local
  return [frame.origin[0] + x * cos + z * sin, frame.origin[1] + y, frame.origin[2] - x * sin + z * cos]
}

/** A world point → a frame's local coordinates. */
export function toLocal(frame: Frame, world: Vec3Tuple): Vec3Tuple {
  const cos = Math.cos(frame.yaw)
  const sin = Math.sin(frame.yaw)
  const dx = world[0] - frame.origin[0]
  const dz = world[2] - frame.origin[2]
  return [dx * cos - dz * sin, world[1] - frame.origin[1], dx * sin + dz * cos]
}

/** A point at a compass angle and distance from the hub's center. */
export function polar(angleDegrees: number, radius: number, y = 0): Vec3Tuple {
  const angle = angleDegrees * DEG
  return [Math.sin(angle) * radius, y, -Math.cos(angle) * radius]
}

/** The camera yaw (three.js rotation.y) that faces a compass angle. */
export function yawFacing(angleDegrees: number): number {
  return -angleDegrees * DEG
}

/** Where the player stands when the tour or the map sends them somewhere. */
export interface Viewpoint {
  position: Vec3Tuple
  yaw: number
  pitch: number
}

/** A viewpoint inside a wing: `radial` meters out from the hub's center, facing straight out. */
export function wingViewpoint(wing: WingId, radial: number, pitch = 0, offsetX = 0): Viewpoint {
  return { position: toWorld(wingFrame(wing), [offsetX, 0, -radial]), yaw: wingFrame(wing).yaw, pitch }
}

/** Inside the elevator cab, facing the hub. */
export const SPAWN: Viewpoint = {
  position: toWorld(LOBBY_FRAME, [0, 0, -(ELEVATOR.start + ELEVATOR.end) / 2]),
  yaw: yawFacing(0),
  pitch: 0,
}

export const ATRIUM_VIEWPOINT: Viewpoint = { position: polar(180, 8.5), yaw: yawFacing(0), pitch: 0.05 }

export function wingEntranceViewpoint(wing: WingId): Viewpoint {
  return wingViewpoint(wing, CORRIDOR.end + 2.5)
}

/** Distance (along the radial axis) from the hub's center to a wing's back wall. */
export function wingBackWall(wing: WingId): number {
  return CORRIDOR.end + WINGS[wing].depth
}

interface ZoneShape {
  zone: ZoneId
  frame: Frame
  minX: number
  maxX: number
  /** Radial extent, as distances from the hub's center along the frame's −z. */
  start: number
  end: number
}

const ZONE_SHAPES: ZoneShape[] = [
  ...Object.values(WINGS).flatMap((wing): ZoneShape[] => [
    {
      zone: `wing:${wing.id}`,
      frame: wingFrame(wing.id),
      minX: -wing.width / 2 - 0.5,
      maxX: wing.width / 2 + 0.5,
      start: CORRIDOR.end,
      end: CORRIDOR.end + wing.depth + 0.5,
    },
    {
      zone: `corridor:${wing.id}`,
      frame: wingFrame(wing.id),
      minX: -CORRIDOR.width / 2 - 0.5,
      maxX: CORRIDOR.width / 2 + 0.5,
      start: HUB.radius + 0.35,
      end: CORRIDOR.end,
    },
  ]),
  { zone: 'vault', frame: LOBBY_FRAME, minX: VAULT.minX, maxX: VAULT.maxX - 0.2, start: VAULT.start, end: VAULT.end },
]

/** Which zone a world position is in. Everything that is not a wing, a corridor or the vault is the hub. */
export function zoneAt(x: number, z: number): ZoneId {
  for (const shape of ZONE_SHAPES) {
    const [localX, , localZ] = toLocal(shape.frame, [x, 0, z])
    if (localX >= shape.minX && localX <= shape.maxX && -localZ >= shape.start && -localZ <= shape.end) {
      return shape.zone
    }
  }
  return 'hub'
}
