/**
 * The real lab for the activities tests: its collision world (architecture plus doors, wing and elevator doors open,
 * the vault shut) installed as runtime.colliders, and the floor a visitor can walk to from the elevator.
 */
import { capsuleBoxContact } from '../../../src/lab/physics/capsule'
import { ColliderWorld, type BoxCollider } from '../../../src/lab/physics/colliders'
import { DEFAULT_TUNING } from '../../../src/lab/physics/playerController'
import { runtime } from '../../../src/lab/runtime'
import { doorId } from '../../../src/lab/systems/zones'
import { buildLab } from '../../../src/lab/world/architecture'
import { doorColliders } from '../../../src/lab/world/Doors'
import { PALETTES } from '../../../src/lab/world/palette'
import { WING_IDS } from '../../../src/state/ids'

/** Comfortably beyond the lab's outer walls; a flood that gets this far has found a gap in them. */
const LAB_HALF_EXTENT = 80

export interface LabWorld {
  colliders: BoxCollider[]
  world: ColliderWorld
}

let cached: LabWorld | null = null

export function installLabWorld(): LabWorld {
  if (cached === null) {
    const colliders = [...buildLab(PALETTES.light).colliders, ...doorColliders()]
    cached = { colliders, world: new ColliderWorld(colliders) }
  }
  for (const wing of WING_IDS) {
    runtime.doorOpenness.set(doorId.wing(wing), 1)
  }
  runtime.doorOpenness.set(doorId.elevator, 1)
  runtime.doorOpenness.set(doorId.vault, 0)
  runtime.colliders = cached.world
  return cached
}

/**
 * The floor cells (y = 0, on a `step` grid) a visitor can walk to from (startX, startZ) without jumping. Neighboring
 * cells are joined only if the player's capsule fits at both.
 */
export function walkableFloor(lab: LabWorld, start: readonly [number, number], step: number): [number, number][] {
  const nearby: BoxCollider[] = []
  const contact = { nx: 0, ny: 0, nz: 0, depth: 0 }
  const fits = (x: number, z: number) => {
    lab.world.query(x - 0.5, z - 0.5, x + 0.5, z + 0.5, nearby)
    return nearby.every((box) => box.top <= 0.001 || capsuleBoxContact(x, 0.001, z, DEFAULT_TUNING, box, contact) === null)
  }
  const key = (x: number, z: number) => `${Math.round(x / step)},${Math.round(z / step)}`
  const first: [number, number] = [Math.round(start[0] / step) * step, Math.round(start[1] / step) * step]
  const seen = new Map<string, [number, number]>([[key(...first), first]])
  const queue = [first]
  for (let cell = queue.pop(); cell !== undefined; cell = queue.pop()) {
    for (const [dx, dz] of [
      [step, 0],
      [-step, 0],
      [0, step],
      [0, -step],
    ] as const) {
      const next: [number, number] = [cell[0] + dx, cell[1] + dz]
      const insideLab = Math.abs(next[0]) < LAB_HALF_EXTENT && Math.abs(next[1]) < LAB_HALF_EXTENT
      if (insideLab && !seen.has(key(...next)) && fits(...next)) {
        seen.set(key(...next), next)
        queue.push(next)
      }
    }
  }
  return [...seen.values()]
}

/** Full-height partitions: what a visitor would call a wall (not furniture, railings or glass). */
export function isWall(box: BoxCollider): boolean {
  return box.isSolid === null && box.top - box.bottom >= 2.4 && Math.min(box.hx, box.hz) * 2 <= 0.7 && box.bottom < 4
}
