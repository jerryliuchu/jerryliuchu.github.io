/**
 * The lab is built entirely from boxes, so its collision world is a list of boxes, each optionally turned about the
 * vertical axis (yaw, in radians, as three.js `rotation.y`). Boxes never tilt, which keeps every top face flat and
 * lets the player capsule (always upright) collide with them exactly.
 */
export interface BoxCollider {
  readonly cx: number
  readonly cy: number
  readonly cz: number
  /** Half extents in the box's own frame. */
  readonly hx: number
  readonly hy: number
  readonly hz: number
  readonly cos: number
  readonly sin: number
  /** Gameplay meaning, if any: "foam" fails a parkour run, a course id marks its pads. */
  readonly tag: string | null
  /** World-space footprint on the ground plane, for the spatial index. */
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
  readonly top: number
  readonly bottom: number
  /** For boxes that come and go, like a sliding door: whether the box blocks right now. Null for boxes always there. */
  readonly isSolid: (() => boolean) | null
}

export interface BoxColliderSpec {
  center: readonly [number, number, number]
  size: readonly [number, number, number]
  yaw?: number
  tag?: string | null
  isSolid?: () => boolean
}

export function makeBoxCollider({ center, size, yaw = 0, tag = null, isSolid }: BoxColliderSpec): BoxCollider {
  const [cx, cy, cz] = center
  const hx = size[0] / 2
  const hy = size[1] / 2
  const hz = size[2] / 2
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  // Footprint of the turned rectangle: the extents of its rotated half-diagonal along each world axis.
  const extentX = Math.abs(hx * cos) + Math.abs(hz * sin)
  const extentZ = Math.abs(hx * sin) + Math.abs(hz * cos)
  // Frozen, so a console snippet that reaches a box can't raise the floor under the player or re-tag a course pad.
  return Object.freeze({
    cx,
    cy,
    cz,
    hx,
    hy,
    hz,
    cos,
    sin,
    tag,
    minX: cx - extentX,
    maxX: cx + extentX,
    minZ: cz - extentZ,
    maxZ: cz + extentZ,
    top: cy + hy,
    bottom: cy - hy,
    isSolid: isSolid ?? null,
  })
}

/** World (x, z) → the box's local (x, z), undoing three.js's rotation.y. */
export function toLocalXZ(box: BoxCollider, x: number, z: number): [number, number] {
  const dx = x - box.cx
  const dz = z - box.cz
  return [dx * box.cos - dz * box.sin, dx * box.sin + dz * box.cos]
}

/** A direction in the box's local frame → world, applying three.js's rotation.y. */
export function toWorldXZ(box: BoxCollider, localX: number, localZ: number): [number, number] {
  return [localX * box.cos + localZ * box.sin, -localX * box.sin + localZ * box.cos]
}

/**
 * A uniform grid over the ground plane, so each physics step only tests the handful of boxes near the player
 * instead of all few-thousand.
 */
export class ColliderWorld {
  private readonly cells = new Map<number, BoxCollider[]>()
  private readonly stamps = new Map<BoxCollider, number>()
  private queryStamp = 0

  /** Every box in the world, frozen like each box in it: nothing can be added or swapped once the world is built. */
  readonly colliders: readonly BoxCollider[]

  constructor(
    colliders: readonly BoxCollider[],
    private readonly cellSize = 4,
  ) {
    this.colliders = Object.freeze([...colliders])
    for (const collider of this.colliders) {
      for (let ix = this.cellIndex(collider.minX); ix <= this.cellIndex(collider.maxX); ix++) {
        for (let iz = this.cellIndex(collider.minZ); iz <= this.cellIndex(collider.maxZ); iz++) {
          const key = this.cellKey(ix, iz)
          const cell = this.cells.get(key)
          if (cell === undefined) {
            this.cells.set(key, [collider])
          } else {
            cell.push(collider)
          }
        }
      }
    }
    for (const cell of this.cells.values()) {
      Object.freeze(cell)
    }
  }

  /** Every solid box whose footprint overlaps the given rectangle, each once. `out` is cleared and reused. */
  query(minX: number, minZ: number, maxX: number, maxZ: number, out: BoxCollider[]): BoxCollider[] {
    out.length = 0
    this.queryStamp += 1
    for (let ix = this.cellIndex(minX); ix <= this.cellIndex(maxX); ix++) {
      for (let iz = this.cellIndex(minZ); iz <= this.cellIndex(maxZ); iz++) {
        const cell = this.cells.get(this.cellKey(ix, iz))
        if (cell === undefined) {
          continue
        }
        for (const collider of cell) {
          if (this.stamps.get(collider) === this.queryStamp) {
            continue
          }
          this.stamps.set(collider, this.queryStamp)
          const overlaps = collider.maxX >= minX && collider.minX <= maxX && collider.maxZ >= minZ && collider.minZ <= maxZ
          if (overlaps && (collider.isSolid === null || collider.isSolid())) {
            out.push(collider)
          }
        }
      }
    }
    return out
  }

  private cellIndex(coordinate: number): number {
    return Math.floor(coordinate / this.cellSize)
  }

  private cellKey(ix: number, iz: number): number {
    // Cell indices stay well within ±2^15 for a world a few hundred meters across.
    return (ix + 32768) * 65536 + (iz + 32768)
  }
}
