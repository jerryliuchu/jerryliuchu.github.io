import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/lab/audio/sound', () => ({ sound: { play: () => {}, unlock: () => {}, setMuted: () => {}, setPaused: () => {} } }))

import { capsuleBoxContact, footprintOverlapsTop, type Contact } from '../../src/lab/physics/capsule'
import type { BoxCollider } from '../../src/lab/physics/colliders'
import { DEFAULT_TUNING, type MoveIntent } from '../../src/lab/physics/playerController'
import { collectCore, CORE_SPOTS, reachesCore } from '../../src/lab/systems/Challenges'
import { useGameStore } from '../../src/state/gameStore'
import { DATA_CORE_IDS, type DataCoreId } from '../../src/state/ids'
import { labColliders, labWorld, playerAt, SPRINT, STILL, WALK, yawToward } from './support/courses-lab'
import { startRecordedVisit } from './support/courses-store'

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const FURNITURE_CORES: DataCoreId[] = ['core:work', 'core:projects', 'core:education', 'core:about']
const coreAt = (id: DataCoreId) => CORE_SPOTS.find((spot) => spot.id === id)!.position

describe('reachesCore', () => {
  it('needs the chest within 1.1 m of the core and the feet at most 1 m below it', () => {
    const core: [number, number, number] = [0, 2.5, 0]
    expect(reachesCore({ x: 0, y: 1.6, z: 0 }, core)).toBe(true)
    expect(reachesCore({ x: 0.9, y: 1.6, z: 0 }, core)).toBe(true)
    expect(reachesCore({ x: 1.2, y: 1.6, z: 0 }, core)).toBe(false)
    // In reach of the chest, but the feet are too far below: a jump from the floor beside the furniture.
    expect(reachesCore({ x: 0.3, y: 1.45, z: 0 }, core)).toBe(false)
    // Standing above it, as on a shelf a little higher than the core.
    expect(reachesCore({ x: 0, y: 2.0, z: 0 }, core)).toBe(true)
    expect(reachesCore({ x: 0, y: 3.4, z: 0 }, core)).toBe(false)
  })
})

/** Every spot on the floor within `reach` of (x, z), on a 0.1 m grid, where the player's capsule fits. */
function floorSpotsNear(x: number, z: number, reach: number): [number, number][] {
  const world = labWorld()
  const nearby: BoxCollider[] = []
  const contact: Contact = { nx: 0, ny: 0, nz: 0, depth: 0 }
  const spots: [number, number][] = []
  for (let dx = -reach; dx <= reach + 1e-9; dx += 0.1) {
    for (let dz = -reach; dz <= reach + 1e-9; dz += 0.1) {
      if (Math.hypot(dx, dz) > reach) {
        continue
      }
      const [spotX, spotZ] = [x + dx, z + dz]
      world.query(spotX - 1, spotZ - 1, spotX + 1, spotZ + 1, nearby)
      const fits = nearby.every((box) => box.top <= 0.001 || capsuleBoxContact(spotX, 0.002, spotZ, DEFAULT_TUNING, box, contact) === null)
      if (fits) {
        spots.push([spotX, spotZ])
      }
    }
  }
  return spots
}

describe('the furniture cores are picked up from up on the furniture', () => {
  it.each(FURNITURE_CORES)('%s: no jump from the floor reaches it before landing on something', (id) => {
    const core = coreAt(id)
    const world = labWorld()
    const jumps: { intent: MoveIntent; turn: number }[] = [
      { intent: STILL, turn: 0 },
      { intent: WALK, turn: 0 },
      { intent: SPRINT, turn: -0.4 },
      { intent: SPRINT, turn: 0 },
      { intent: SPRINT, turn: 0.4 },
    ]
    let tried = 0
    let closest = Number.POSITIVE_INFINITY
    for (const [x, z] of floorSpotsNear(core[0], core[2], 2.2)) {
      for (const { intent, turn } of jumps) {
        const player = playerAt(world, [x, 0.002, z])
        if (!player.grounded || player.position.y > 0.01) {
          continue
        }
        tried += 1
        const yaw = yawToward(x, z, core[0], core[2]) + turn
        player.requestJump()
        for (let step = 0; step < 100; step++) {
          player.update(DEFAULT_TUNING.fixedStep, intent, yaw)
          // Landing on anything raised is the climb itself; what comes after is not a floor grab.
          if (player.grounded && player.position.y > 0.05) {
            break
          }
          closest = Math.min(closest, Math.hypot(player.position.x - core[0], player.position.y + 0.9 - core[1], player.position.z - core[2]))
          expect(reachesCore(player.position, core)).toBe(false)
        }
      }
    }
    expect(tried).toBeGreaterThan(200)
    // These jumps used to reach it (within the 1.1 m pickup distance) for the work, education and about cores.
    expect(closest).toBeLessThan(1.25)
  })
})

/** The box under a core that it is collected from: the highest top below it, no more than 1 m down. */
function surfaceUnder(core: readonly [number, number, number]): BoxCollider {
  const candidates = labColliders().filter((box) => box.isSolid === null && box.top <= core[1] && box.top >= core[1] - 1 && footprintOverlapsTop(core[0], core[2], 0.01, box))
  const surface = candidates.sort((a, b) => b.top - a.top)[0]
  if (surface === undefined) {
    throw new Error(`nothing to stand on under ${core.join(', ')}`)
  }
  return surface
}

describe('every touch core stays collectable by its intended route', () => {
  const intendedSurface: Partial<Record<DataCoreId, number>> = {
    'core:atrium': 4.4, // the catwalk
    'core:work': 1.8, // the last server rack
    'core:projects': 2.04, // the shelf above the cabinet
    'core:education': 1.9, // the tall cabinet
    'core:about': 2.0, // the bookshelf
    'core:training': 2.96, // the training course's finish pad
    'core:maintenance': 7.66, // the maintenance run's finish pad
  }

  it.each(CORE_SPOTS.filter((spot) => spot.touchToCollect).map((spot) => spot.id))('%s: standing on the surface under it collects it', (id) => {
    const core = coreAt(id)
    const surface = surfaceUnder(core)
    expect(surface.top).toBeCloseTo(intendedSurface[id]!, 2)
    const player = playerAt(labWorld(), [core[0], surface.top + 0.002, core[2]])
    expect(player.grounded).toBe(true)
    expect(player.position.y).toBeCloseTo(surface.top, 2)
    expect(reachesCore(player.position, core)).toBe(true)
  })

  it('core:projects: standing on the cabinet is not enough, and a jump from it toward the shelf collects it', () => {
    const core = coreAt('core:projects')
    const cabinet = labColliders().find((box) => Math.abs(box.top - 1.1) < 0.01 && Math.hypot(box.cx - core[0], box.cz - core[2]) < 1)!
    const world = labWorld()
    let collectedFromCabinet = 0
    for (let dx = -cabinet.hx; dx <= cabinet.hx; dx += 0.2) {
      for (let dz = -cabinet.hz; dz <= cabinet.hz; dz += 0.2) {
        const [x, z] = [cabinet.cx + dx * cabinet.cos + dz * cabinet.sin, cabinet.cz - dx * cabinet.sin + dz * cabinet.cos]
        const player = playerAt(world, [x, cabinet.top + 0.002, z])
        if (!player.grounded || Math.abs(player.position.y - cabinet.top) > 0.01) {
          continue
        }
        expect(reachesCore(player.position, core)).toBe(false)
        player.requestJump()
        for (let step = 0; step < 120; step++) {
          player.update(DEFAULT_TUNING.fixedStep, SPRINT, yawToward(x, z, core[0], core[2]))
          if (reachesCore(player.position, core)) {
            collectedFromCabinet += 1
            break
          }
        }
      }
    }
    expect(collectedFromCabinet).toBeGreaterThan(0)
  })
})

describe('collectCore', () => {
  it('counts each core once and announces the vault with the last one, ignoring cores planted in the store', () => {
    const log = startRecordedVisit()
    // The store only shows progress; a console edit of it is never counted.
    useGameStore.setState({ collected: Array.from({ length: 8 }, () => 'core:atrium' as const) })
    expect(collectCore('core:work')).toBe(true)
    expect(log.toasts).toEqual(['Data core found (1/8)'])
    expect(collectCore('core:work')).toBe(false)
    for (const id of DATA_CORE_IDS.filter((coreId) => coreId !== 'core:work' && coreId !== 'core:climbing')) {
      collectCore(id)
    }
    expect(log.toasts.at(-1)).toBe('Data core found (7/8)')
    collectCore('core:climbing', 'Data core found at the top of the wall!')
    expect(log.toasts.at(-1)).toBe('All 8 data cores found! The vault by the elevator is open.')
  })

  it('takes the climbing wall’s own wording for a core that is not the last', () => {
    const log = startRecordedVisit()
    collectCore('core:climbing', 'Data core found at the top of the wall!')
    expect(log.toasts).toEqual(['Data core found at the top of the wall! (1/8)'])
  })
})
