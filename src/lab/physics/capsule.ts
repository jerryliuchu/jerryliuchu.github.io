import { toLocalXZ, toWorldXZ, type BoxCollider } from './colliders'

/**
 * Collision between the player's upright capsule and one box. The capsule is described by its feet position, its
 * radius, and its total height; its core is the vertical segment between the centers of its two end spheres.
 */
export interface CapsuleShape {
  radius: number
  height: number
}

export interface Contact {
  /** Unit normal pointing out of the box, toward the capsule (world space). */
  nx: number
  ny: number
  nz: number
  /** How far the capsule must move along the normal to stop overlapping. */
  depth: number
}

const EPSILON = 1e-9

/** The contact between a capsule standing at (x, y, z) and a box, or null if they do not touch. */
export function capsuleBoxContact(
  x: number,
  y: number,
  z: number,
  shape: CapsuleShape,
  box: BoxCollider,
  out: Contact,
): Contact | null {
  const { radius, height } = shape
  const [localX, localZ] = toLocalXZ(box, x, z)
  const segmentBottom = y + radius - box.cy
  const segmentTop = y + height - radius - box.cy

  // Closest point of the box's footprint (in its own frame) to the capsule's axis.
  const closestX = clamp(localX, -box.hx, box.hx)
  const closestZ = clamp(localZ, -box.hz, box.hz)
  const offsetX = localX - closestX
  const offsetZ = localZ - closestZ

  // Vertical gap between the axis segment and the box's slab (0 when they overlap in height).
  let offsetY = 0
  if (segmentBottom > box.hy) {
    offsetY = segmentBottom - box.hy
  } else if (segmentTop < -box.hy) {
    offsetY = segmentTop + box.hy
  }

  const distanceSquared = offsetX * offsetX + offsetY * offsetY + offsetZ * offsetZ
  if (distanceSquared > EPSILON) {
    if (distanceSquared >= radius * radius) {
      return null
    }
    const distance = Math.sqrt(distanceSquared)
    const [worldNX, worldNZ] = toWorldXZ(box, offsetX / distance, offsetZ / distance)
    out.nx = worldNX
    out.ny = offsetY / distance
    out.nz = worldNZ
    out.depth = radius - distance
    return out
  }

  // The axis runs through the box: push out along whichever face needs the least travel.
  const pushUp = box.hy - segmentBottom + radius
  const pushDown = segmentTop + box.hy + radius
  const pushPositiveX = box.hx - localX + radius
  const pushNegativeX = localX + box.hx + radius
  const pushPositiveZ = box.hz - localZ + radius
  const pushNegativeZ = localZ + box.hz + radius
  const smallest = Math.min(pushUp, pushDown, pushPositiveX, pushNegativeX, pushPositiveZ, pushNegativeZ)

  let localNX = 0
  let localNZ = 0
  out.ny = 0
  if (smallest === pushUp) {
    out.ny = 1
  } else if (smallest === pushDown) {
    out.ny = -1
  } else if (smallest === pushPositiveX) {
    localNX = 1
  } else if (smallest === pushNegativeX) {
    localNX = -1
  } else if (smallest === pushPositiveZ) {
    localNZ = 1
  } else {
    localNZ = -1
  }
  const [worldNX, worldNZ] = toWorldXZ(box, localNX, localNZ)
  out.nx = worldNX
  out.nz = worldNZ
  out.depth = smallest
  return out
}

/** Whether the capsule's footprint (its radius around x, z) overlaps the box's top face. */
export function footprintOverlapsTop(x: number, z: number, radius: number, box: BoxCollider): boolean {
  return footprintDistanceSquared(x, z, box) < radius * radius
}

/** The squared horizontal distance from (x, z) to the box's top face; 0 over it. */
export function footprintDistanceSquared(x: number, z: number, box: BoxCollider): number {
  const [localX, localZ] = toLocalXZ(box, x, z)
  const offsetX = localX - clamp(localX, -box.hx, box.hx)
  const offsetZ = localZ - clamp(localZ, -box.hz, box.hz)
  return offsetX * offsetX + offsetZ * offsetZ
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}
