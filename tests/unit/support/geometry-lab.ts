import { vi } from 'vitest'
import type { ZoneId } from '../../../src/state/ids'
import { toLocal, toWorld, type Frame, type Vec3Tuple } from '../../../src/lab/layout'
import { capsuleBoxContact, type Contact } from '../../../src/lab/physics/capsule'
import { ColliderWorld, type BoxCollider } from '../../../src/lab/physics/colliders'
import { DEFAULT_TUNING } from '../../../src/lab/physics/playerController'
import { buildLab } from '../../../src/lab/world/architecture'
import { WorldBuilder, type SurfaceKind } from '../../../src/lab/world/builder'
import { PALETTES } from '../../../src/lab/world/palette'

/**
 * The real lab as buildLab makes it, plus a record of every shape it draws (in world space), so tests can compare what
 * a visitor sees with what the player collides with.
 */

/** A drawn box, or an upright cylinder (radius > 0, no turn), in world space. */
export interface DrawnShape {
  shape: 'box' | 'cylinder'
  surface: SurfaceKind
  /** The zone it is drawn with: it only shows while that zone is visible. */
  zone: ZoneId
  cx: number
  cz: number
  /** Half extents along the box's own x and z; both equal the radius for a cylinder. */
  hx: number
  hz: number
  cos: number
  sin: number
  radius: number
  top: number
  bottom: number
}

export interface RecordedLab {
  colliders: BoxCollider[]
  world: ColliderWorld
  drawn: DrawnIndex
}

/** How far around a point `DrawnIndex.at` can look. */
const MAX_MARGIN = 0.5

/** Drawn shapes bucketed by a grid over the ground plane, so a point query looks at a few dozen, not tens of thousands. */
export class DrawnIndex {
  private readonly cells = new Map<string, DrawnShape[]>()

  constructor(
    readonly shapes: readonly DrawnShape[],
    private readonly cellSize = 2,
  ) {
    for (const shape of shapes) {
      const reach = (shape.shape === 'cylinder' ? shape.radius : Math.hypot(shape.hx, shape.hz)) + MAX_MARGIN
      for (let ix = this.cell(shape.cx - reach); ix <= this.cell(shape.cx + reach); ix++) {
        for (let iz = this.cell(shape.cz - reach); iz <= this.cell(shape.cz + reach); iz++) {
          const key = `${ix},${iz}`
          const bucket = this.cells.get(key)
          if (bucket === undefined) {
            this.cells.set(key, [shape])
          } else {
            bucket.push(shape)
          }
        }
      }
    }
  }

  /** Every shape whose footprint holds (x, z), widened by `margin` (at most 0.5 m). */
  at(x: number, z: number, margin = 0): DrawnShape[] {
    const bucket = this.cells.get(`${this.cell(x)},${this.cell(z)}`) ?? []
    return bucket.filter((shape) => footprintHolds(shape, x, z, margin))
  }

  /**
   * How far a view ray from (x, y, z) along the unit direction travels before it meets a drawn surface, or Infinity
   * if it leaves the lab within `maxDistance` without meeting one. Glass is see-through, so rays pass it.
   */
  rayDistance(origin: Vec3Tuple, direction: Vec3Tuple, maxDistance = 120): number {
    const [x, , z] = origin
    const [dx, , dz] = direction
    // Walk the grid cells under the ray in order (a 2D DDA), so only nearby shapes are tested.
    let cellX = this.cell(x)
    let cellZ = this.cell(z)
    const stepX = dx > 0 ? 1 : -1
    const stepZ = dz > 0 ? 1 : -1
    const crossX = Math.abs(dx) < 1e-12 ? Number.POSITIVE_INFINITY : this.cellSize / Math.abs(dx)
    const crossZ = Math.abs(dz) < 1e-12 ? Number.POSITIVE_INFINITY : this.cellSize / Math.abs(dz)
    let nextX = Math.abs(dx) < 1e-12 ? Number.POSITIVE_INFINITY : ((dx > 0 ? (cellX + 1) * this.cellSize : cellX * this.cellSize) - x) / dx
    let nextZ = Math.abs(dz) < 1e-12 ? Number.POSITIVE_INFINITY : ((dz > 0 ? (cellZ + 1) * this.cellSize : cellZ * this.cellSize) - z) / dz
    let nearest = Number.POSITIVE_INFINITY
    let cellEntry = 0
    while (cellEntry <= maxDistance) {
      for (const shape of this.cells.get(`${cellX},${cellZ}`) ?? []) {
        if (shape.surface !== 'glass') {
          nearest = Math.min(nearest, rayShapeDistance(shape, origin, direction))
        }
      }
      const cellExit = Math.min(nextX, nextZ)
      if (nearest <= cellExit) {
        return nearest
      }
      if (cellExit === Number.POSITIVE_INFINITY) {
        return nearest
      }
      cellEntry = cellExit
      if (nextX < nextZ) {
        cellX += stepX
        nextX += crossX
      } else {
        cellZ += stepZ
        nextZ += crossZ
      }
    }
    return nearest
  }

  private cell(coordinate: number): number {
    return Math.floor(coordinate / this.cellSize)
  }
}

/** Where a ray meets a drawn shape (slab test in the shape's own frame), or Infinity. */
function rayShapeDistance(shape: DrawnShape, origin: Vec3Tuple, direction: Vec3Tuple): number {
  const [x, y, z] = origin
  const [dx, dy, dz] = direction
  let near = 0
  let far = Number.POSITIVE_INFINITY
  const clip = (start: number, speed: number, low: number, high: number): boolean => {
    if (Math.abs(speed) < 1e-12) {
      return start >= low && start <= high
    }
    const first = (low - start) / speed
    const second = (high - start) / speed
    near = Math.max(near, Math.min(first, second))
    far = Math.min(far, Math.max(first, second))
    return near <= far
  }
  if (!clip(y, dy, shape.bottom, shape.top)) {
    return Number.POSITIVE_INFINITY
  }
  const offsetX = x - shape.cx
  const offsetZ = z - shape.cz
  if (shape.shape === 'cylinder') {
    // The drawn cylinder is a polygon inside this circle, so the test errs toward a hit only at grazing angles.
    const a = dx * dx + dz * dz
    const b = 2 * (offsetX * dx + offsetZ * dz)
    const c = offsetX * offsetX + offsetZ * offsetZ - shape.radius * shape.radius
    if (a < 1e-12) {
      return c <= 0 ? near : Number.POSITIVE_INFINITY
    }
    const discriminant = b * b - 4 * a * c
    if (discriminant < 0) {
      return Number.POSITIVE_INFINITY
    }
    const root = Math.sqrt(discriminant)
    near = Math.max(near, (-b - root) / (2 * a))
    far = Math.min(far, (-b + root) / (2 * a))
    return near <= far ? near : Number.POSITIVE_INFINITY
  }
  const localX = offsetX * shape.cos - offsetZ * shape.sin
  const localZ = offsetX * shape.sin + offsetZ * shape.cos
  const localDX = dx * shape.cos - dz * shape.sin
  const localDZ = dx * shape.sin + dz * shape.cos
  if (!clip(localX, localDX, -shape.hx, shape.hx) || !clip(localZ, localDZ, -shape.hz, shape.hz)) {
    return Number.POSITIVE_INFINITY
  }
  return near
}

/** `count` directions spread evenly over the sphere (a Fibonacci lattice). */
export function sphereDirections(count: number): Vec3Tuple[] {
  const golden = Math.PI * (3 - Math.sqrt(5))
  return Array.from({ length: count }, (_, index): Vec3Tuple => {
    const y = 1 - (2 * (index + 0.5)) / count
    const ring = Math.sqrt(1 - y * y)
    return [Math.cos(golden * index) * ring, y, Math.sin(golden * index) * ring]
  })
}

/** The current frame's turn, read back through the public toWorldPoint: local +x maps to (cos yaw, −sin yaw). */
function frameYaw(builder: WorldBuilder): number {
  const [originX, , originZ] = builder.toWorldPoint([0, 0, 0])
  const [unitX, , unitZ] = builder.toWorldPoint([1, 0, 0])
  return Math.atan2(-(unitZ - originZ), unitX - originX)
}

/** Builds the lab once, recording every box and cylinder drawn on the way. */
export function recordLab(): RecordedLab {
  const drawn: DrawnShape[] = []
  // WorldBuilder starts in the hub zone; inZone calls nest inside it.
  const zones: ZoneId[] = ['hub']
  const currentZone = (): ZoneId => zones[zones.length - 1] ?? 'hub'
  const prototype = WorldBuilder.prototype
  const enterZone = prototype.inZone
  const drawBox = prototype.box
  const drawCylinder = prototype.cylinder
  const zoneSpy = vi.spyOn(prototype, 'inZone').mockImplementation(function (this: WorldBuilder, zone, build) {
    zones.push(zone)
    try {
      enterZone.call(this, zone, build)
    } finally {
      zones.pop()
    }
  })
  const boxSpy = vi.spyOn(prototype, 'box').mockImplementation(function (this: WorldBuilder, center, size, options) {
    const [cx, cy, cz] = this.toWorldPoint(center)
    const yaw = frameYaw(this) + (options.yaw ?? 0)
    drawn.push({
      shape: 'box',
      surface: options.kind ?? 'solid',
      zone: currentZone(),
      cx,
      cz,
      hx: size[0] / 2,
      hz: size[2] / 2,
      cos: Math.cos(yaw),
      sin: Math.sin(yaw),
      radius: 0,
      top: cy + size[1] / 2,
      bottom: cy - size[1] / 2,
    })
    drawBox.call(this, center, size, options)
  })
  const cylinderSpy = vi.spyOn(prototype, 'cylinder').mockImplementation(function (this: WorldBuilder, base, radius, height, options) {
    const [cx, by, cz] = this.toWorldPoint(base)
    const surface = options.kind ?? 'solid'
    drawn.push({ shape: 'cylinder', surface, zone: currentZone(), cx, cz, hx: radius, hz: radius, cos: 1, sin: 0, radius, top: by + height, bottom: by })
    drawCylinder.call(this, base, radius, height, options)
  })
  const quiet = vi.spyOn(console, 'info').mockImplementation(() => {})
  try {
    const built = buildLab(PALETTES.light)
    return { colliders: built.colliders, world: new ColliderWorld(built.colliders), drawn: new DrawnIndex(drawn) }
  } finally {
    zoneSpy.mockRestore()
    boxSpy.mockRestore()
    cylinderSpy.mockRestore()
    quiet.mockRestore()
  }
}

/** Whether a drawn shape's footprint holds (x, z), widened by `margin`. */
export function footprintHolds(shape: DrawnShape, x: number, z: number, margin = 0): boolean {
  const dx = x - shape.cx
  const dz = z - shape.cz
  if (shape.shape === 'cylinder') {
    return Math.hypot(dx, dz) <= shape.radius + margin
  }
  const localX = dx * shape.cos - dz * shape.sin
  const localZ = dx * shape.sin + dz * shape.cos
  return Math.abs(localX) <= shape.hx + margin && Math.abs(localZ) <= shape.hz + margin
}

/**
 * The highest drawn surface within `reach` of (x, z) that starts at or below `y`: what a visitor sees under feet
 * standing at `y`. The reach covers small gaps between drawn pieces, which the player's 0.7 m-wide body spans.
 */
export function drawnSurfaceUnder(drawn: DrawnIndex, x: number, y: number, z: number, reach = 0.2): number {
  let highest = Number.NEGATIVE_INFINITY
  for (const shape of drawn.at(x, z, reach)) {
    if (shape.bottom <= y + 0.01 && shape.top > highest) {
      highest = shape.top
    }
  }
  return highest
}

/** Whether anything is drawn above (x, y, z): a spot with nothing over it is outside the lab's rooms. */
export function hasDrawnCover(drawn: DrawnIndex, x: number, y: number, z: number): boolean {
  return drawn.at(x, z).some((shape) => shape.bottom > y)
}

const contact: Contact = { nx: 0, ny: 0, nz: 0, depth: 0 }

/** Whether the player's capsule fits with its feet at (x, y, z), touching no collider but `standingOn`. */
export function capsuleFits(world: ColliderWorld, x: number, y: number, z: number, standingOn: BoxCollider | null = null): boolean {
  const nearby: BoxCollider[] = []
  world.query(x - 1, z - 1, x + 1, z + 1, nearby)
  return nearby.every((box) => box === standingOn || (capsuleBoxContact(x, y + 0.001, z, DEFAULT_TUNING, box, contact)?.depth ?? 0) <= 0.002)
}

/** Points over a collider's top face, every `spacing` meters along its own axes, edges included. */
export function topSamples(box: BoxCollider, spacing: number): [number, number][] {
  const samples: [number, number][] = []
  const columns = Math.max(1, Math.ceil((2 * box.hx) / spacing))
  const rows = Math.max(1, Math.ceil((2 * box.hz) / spacing))
  for (let column = 0; column <= columns; column++) {
    for (let row = 0; row <= rows; row++) {
      const localX = -box.hx + (2 * box.hx * column) / columns
      const localZ = -box.hz + (2 * box.hz * row) / rows
      samples.push([box.cx + localX * box.cos + localZ * box.sin, box.cz - localX * box.sin + localZ * box.cos])
    }
  }
  return samples
}

export interface FloatingSpot {
  box: BoxCollider
  x: number
  z: number
  /** How far the collider's top is above the highest surface drawn there. */
  gap: number
}

/**
 * Spots on top of colliders where a player could stand (the capsule fits, under a drawn ceiling) but would be seen
 * floating more than `minGap` above everything drawn beneath them.
 */
export function floatingStandingSpots(lab: RecordedLab, minGap: number, spacing = 0.1): FloatingSpot[] {
  const spots: FloatingSpot[] = []
  for (const box of lab.colliders) {
    // Big boxes, like the one floor slab under the whole lab, are sampled more coarsely; floors get their own checks.
    for (const [x, z] of topSamples(box, Math.max(spacing, Math.max(box.hx, box.hz) / 40))) {
      const gap = box.top - drawnSurfaceUnder(lab.drawn, x, box.top, z)
      if (gap <= minGap || !hasDrawnCover(lab.drawn, x, box.top + DEFAULT_TUNING.height, z) || !capsuleFits(lab.world, x, box.top, z, box)) {
        continue
      }
      spots.push({ box, x, z, gap })
    }
  }
  return spots
}

/** A collider's place, for readable failure messages. */
export function describeCollider(box: BoxCollider): string {
  const yaw = (Math.atan2(box.sin, box.cos) * 180) / Math.PI
  return `box(center ${[box.cx, box.cy, box.cz].map((value) => value.toFixed(2)).join(', ')}, size ${[box.hx, box.hy, box.hz].map((value) => (2 * value).toFixed(2)).join(' x ')}, yaw ${yaw.toFixed(0)}°${box.tag === null ? '' : `, ${box.tag}`})`
}

/** A doorway in a room's wall: open from the floor up to `height`, from `from` to `to` along the wall. */
export interface Doorway {
  wall: 'minX' | 'maxX' | 'minZ' | 'maxZ'
  from: number
  to: number
  height: number
}

/** A box-shaped room in a frame's local coordinates (y up from the floor), and the doorways out of it. */
export interface Room {
  frame: Frame
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  height: number
  doorways: Doorway[]
  /** How far past the room's box a drawn surface may sit and still close it: the shell can bulge out a little. */
  tolerance: number
}

export interface ViewLeak {
  eye: Vec3Tuple
  direction: Vec3Tuple
  /** Where the ray left the room's box, in the room's frame. */
  exit: Vec3Tuple
}

/** Feet heights a visitor looks out from: standing, and at the top of a jump. */
export const EYE_HEIGHTS = [DEFAULT_TUNING.eyeHeight, DEFAULT_TUNING.eyeHeight + DEFAULT_TUNING.jumpSpeed ** 2 / (2 * DEFAULT_TUNING.gravity)]

/**
 * View rays that leave a room through its floor, ceiling or walls (not a doorway) without first meeting something
 * drawn: where a visitor would see the sky through a seam. Rays start at every eye height, from every spot on a grid
 * where the player can stand; `rays` counts those that left through the room's shell and were checked.
 */
export function roomViewLeaks(lab: RecordedLab, room: Room, { spacing, directions }: { spacing: number; directions: number }): { rays: number; leaks: ViewLeak[] } {
  const leaks: ViewLeak[] = []
  let checked = 0
  const turn: Frame = { origin: [0, 0, 0], yaw: room.frame.yaw }
  const rays = sphereDirections(directions).map((world) => ({ world, local: toLocal(turn, world) }))
  const { radius } = DEFAULT_TUNING
  for (let x = room.minX + radius; x <= room.maxX - radius + 1e-9; x += spacing) {
    for (let z = room.minZ + radius; z <= room.maxZ - radius + 1e-9; z += spacing) {
      const [feetX, , feetZ] = toWorld(room.frame, [x, 0, z])
      if (!capsuleFits(lab.world, feetX, 0, feetZ)) {
        continue
      }
      for (const eyeY of EYE_HEIGHTS) {
        const eye: Vec3Tuple = [feetX, eyeY, feetZ]
        for (const ray of rays) {
          const exit = roomExit(room, [x, eyeY, z], ray.local)
          if (exit === null) {
            continue
          }
          checked += 1
          const distance = lab.drawn.rayDistance(eye, ray.world)
          const hit = toLocal(room.frame, [eye[0] + ray.world[0] * distance, eye[1] + ray.world[1] * distance, eye[2] + ray.world[2] * distance])
          if (distance === Number.POSITIVE_INFINITY || distanceOutside(room, hit) > room.tolerance) {
            leaks.push({ eye, direction: ray.world, exit })
          }
        }
      }
    }
  }
  return { rays: checked, leaks }
}

/** Where a ray from inside the room leaves its box, or null if it leaves through a doorway. */
function roomExit(room: Room, origin: Vec3Tuple, direction: Vec3Tuple): Vec3Tuple | null {
  const [x, y, z] = origin
  const [dx, dy, dz] = direction
  const exits: { t: number; wall: Doorway['wall'] | 'floor' | 'ceiling' }[] = [
    { t: dx > 0 ? (room.maxX - x) / dx : dx < 0 ? (room.minX - x) / dx : Number.POSITIVE_INFINITY, wall: dx > 0 ? 'maxX' : 'minX' },
    { t: dz > 0 ? (room.maxZ - z) / dz : dz < 0 ? (room.minZ - z) / dz : Number.POSITIVE_INFINITY, wall: dz > 0 ? 'maxZ' : 'minZ' },
    { t: dy > 0 ? (room.height - y) / dy : dy < 0 ? -y / dy : Number.POSITIVE_INFINITY, wall: dy > 0 ? 'ceiling' : 'floor' },
  ]
  const first = exits.reduce((best, candidate) => (candidate.t < best.t ? candidate : best))
  const point: Vec3Tuple = [x + dx * first.t, y + dy * first.t, z + dz * first.t]
  const along = first.wall === 'minX' || first.wall === 'maxX' ? point[2] : point[0]
  const throughDoorway = room.doorways.some((doorway) => doorway.wall === first.wall && along >= doorway.from && along <= doorway.to && point[1] <= doorway.height)
  return throughDoorway ? null : point
}

/** How far a local point lies outside the room's box (0 inside). */
function distanceOutside(room: Room, [x, y, z]: Vec3Tuple): number {
  return Math.max(0, room.minX - x, x - room.maxX, room.minZ - z, z - room.maxZ, -y, y - room.height)
}
