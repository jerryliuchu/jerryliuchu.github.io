import { PerspectiveCamera } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { HOBBY_PLACES } from '../../src/lab/placements'
import { toWorld, wingFrame, zoneAt, SPAWN, type Vec3Tuple, type Viewpoint } from '../../src/lab/layout'
import type { BoxCollider } from '../../src/lab/physics/colliders'
import { DEFAULT_TUNING } from '../../src/lab/physics/playerController'
import { runtime } from '../../src/lab/runtime'
import { activateAtScreen, DEFAULT_RANGE, findInteractable, rayBoxDistance, registerInteractable, type Interactable, type InteractableBox } from '../../src/lab/systems/interaction'
import { TOUR_STOPS } from '../../src/lab/systems/tour'
import { doorId, updateVisibleZones } from '../../src/lab/systems/zones'
import { captureInto, renderExhibits } from './support/activities-exhibits'
import { installLabWorld, isWall, walkableFloor, type LabWorld } from './support/activities-lab'

await vi.hoisted(async () => {
  const { stubBrowserWindow } = await import('./support/activities-browser')
  stubBrowserWindow()
})
/** Everything the exhibits offer, by id, as they register it. */
const exhibits = vi.hoisted(() => new Map<string, Interactable>())
vi.mock('@react-three/fiber', async () => (await import('./support/activities-exhibits')).fiberStub)
vi.mock('../../src/lab/textures/CanvasPanel', () => ({ CanvasPanel: () => null }))
// The notebook desk reads its page through useSyncExternalStore, which needs a server snapshot to render to a string.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}))
vi.mock('../../src/lab/systems/interaction', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/lab/systems/interaction')>()),
  useInteractable: (config: Interactable | null) => captureInto(exhibits, config),
}))

const STEP = 0.25

let lab: LabWorld
let walls: InteractableBox[]
/** Where a visitor can stand: the floor reachable from the elevator, and the crash mat under the climbing wall. */
let standingSpots: Vec3Tuple[]

beforeAll(async () => {
  // The exhibits render outside a canvas, so React complains about three.js element names; nothing else is logged.
  const quiet = (['error', 'warn', 'info'] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => {}))
  await renderExhibits()
  lab = installLabWorld()
  for (const interactable of exhibits.values()) {
    registerInteractable(interactable)
  }
  walls = lab.colliders.filter(isWall).map(asBox)
  const floor = walkableFloor(lab, [SPAWN.position[0], SPAWN.position[2]], STEP).map(([x, z]): Vec3Tuple => [x, 0, z])
  standingSpots = [...floor, ...crashMatSpots()]
  quiet.forEach((spy) => spy.mockRestore())
})

afterAll(() => {
  runtime.colliders = null
})

function asBox(collider: BoxCollider): InteractableBox {
  return { center: [collider.cx, collider.cy, collider.cz], size: [collider.hx * 2, collider.hy * 2, collider.hz * 2], yaw: Math.atan2(collider.sin, collider.cos) }
}

function crashMatSpots(): Vec3Tuple[] {
  const frame = wingFrame('hobbies')
  const { climbingWall, crashMat } = HOBBY_PLACES
  const spots: Vec3Tuple[] = []
  for (let across = climbingWall.left + 0.4; across <= climbingWall.right - 0.4; across += STEP) {
    for (let out = crashMat.minZ + 0.4; out <= crashMat.maxZ - 0.1; out += STEP) {
      spots.push(toWorld(frame, [across, crashMat.top, out]))
    }
  }
  return spots
}

function eyeAt(feet: Vec3Tuple): Vec3Tuple {
  return [feet[0], feet[1] + DEFAULT_TUNING.eyeHeight, feet[2]]
}

function directionTo(from: Vec3Tuple, to: Vec3Tuple): Vec3Tuple {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])
  return [(to[0] - from[0]) / length, (to[1] - from[1]) / length, (to[2] - from[2]) / length]
}

/** Points spread through a box (fractions of its size from its center), as a visitor might aim at any part of it. */
function aimPoints(box: InteractableBox, fractions: readonly number[]): Vec3Tuple[] {
  const cos = Math.cos(box.yaw)
  const sin = Math.sin(box.yaw)
  const points: Vec3Tuple[] = []
  for (const fx of fractions) {
    for (const fy of fractions) {
      for (const fz of fractions) {
        const lx = fx * box.size[0]
        const lz = fz * box.size[2]
        points.push([box.center[0] + lx * cos + lz * sin, box.center[1] + fy * box.size[1], box.center[2] - lx * sin + lz * cos])
      }
    }
  }
  return points
}

/** What the targeting picks with no collision world: every box in range, walls or not. */
function pickIgnoringWalls(eye: Vec3Tuple, direction: Vec3Tuple): Interactable | null {
  const world = runtime.colliders
  runtime.colliders = null
  try {
    return findInteractable(eye, direction)
  } finally {
    runtime.colliders = world
  }
}

/** Whether a full-height wall stands between the eye and the target box along this ray. */
function wallBefore(eye: Vec3Tuple, direction: Vec3Tuple, box: InteractableBox): boolean {
  const distance = rayBoxDistance(eye, direction, box)
  if (distance === null) {
    return false
  }
  return walls.some((wall) => {
    const hit = rayBoxDistance(eye, direction, wall)
    return hit !== null && hit < distance - 0.05
  })
}

/** Standing spots from which a target's zone is drawn and its box is within reach, with the zones set up for each. */
function* spotsNear(target: Interactable, slack = 1.5): Generator<Vec3Tuple> {
  const reach = (target.range ?? DEFAULT_RANGE) + Math.max(...target.box.size) / 2 + slack
  for (const feet of standingSpots) {
    if (Math.abs(feet[0] - target.box.center[0]) > reach || Math.abs(feet[2] - target.box.center[2]) > reach) {
      continue
    }
    updateVisibleZones(zoneAt(feet[0], feet[2]))
    if (runtime.visibleZones.has(target.zone)) {
      yield feet
    }
  }
}

describe('interaction occlusion', () => {
  // From each of these spots the target is in range of the crosshair with a wall in the way.
  const THROUGH_WALL_CASES = [
    { id: 'projects:skills', feet: [19.5, -12.75], why: 'the Prototype Bay tool wall, from its corridor' },
    { id: 'lobby:kiosk', feet: [-2.15, 13.6], why: 'the lobby kiosk, past a door jamb' },
    { id: 'lobby:vault-door', feet: [4.1, 19.4], why: 'the vault door, through the lobby wall' },
    { id: 'hobbies:shoes', feet: [-19.69, 13.18], why: 'the running shoes, from the hobbies corridor' },
  ] as const

  it.each(THROUGH_WALL_CASES)('refuses $why', ({ id, feet }) => {
    const target = exhibits.get(id)!
    let throughWall = 0
    for (const spot of standingSpots) {
      if (Math.hypot(spot[0] - feet[0], spot[2] - feet[1]) > 0.6) {
        continue
      }
      const eye = eyeAt(spot)
      updateVisibleZones(zoneAt(spot[0], spot[2]))
      for (const point of aimPoints(target.box, [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45])) {
        const direction = directionTo(eye, point)
        if (pickIgnoringWalls(eye, direction)?.id === id && wallBefore(eye, direction, target.box)) {
          throughWall += 1
          expect(findInteractable(eye, direction)?.id).not.toBe(id)
        }
      }
    }
    // Targeting that ignored walls would use the target from here.
    expect(throughWall).toBeGreaterThan(0)
  })

  it('lets nothing be used through a wall from anywhere a visitor can stand', () => {
    const usedThroughWalls: string[] = []
    for (const target of exhibits.values()) {
      const points = aimPoints(target.box, [-0.4, 0, 0.4])
      // Every other floor cell (a 0.5 m grid) and 27 aim points per exhibit keep this survey to a few seconds.
      for (const feet of spotsNear(target, 0)) {
        if (Math.round(feet[0] / STEP) % 2 !== 0 || Math.round(feet[2] / STEP) % 2 !== 0) {
          continue
        }
        const eye = eyeAt(feet)
        for (const point of points) {
          const direction = directionTo(eye, point)
          if (findInteractable(eye, direction)?.id === target.id && wallBefore(eye, direction, target.box)) {
            usedThroughWalls.push(`${target.id} from (${feet[0]}, ${feet[2]})`)
          }
        }
      }
    }
    expect(usedThroughWalls).toEqual([])
  }, 60_000)

  it('keeps every exhibit usable wherever it could be aimed at with no wall in the way', () => {
    const lost: string[] = []
    for (const target of exhibits.values()) {
      let reachable = 0
      let stillUsable = 0
      for (const feet of spotsNear(target)) {
        const eye = eyeAt(feet)
        const direction = directionTo(eye, target.box.center)
        if (pickIgnoringWalls(eye, direction)?.id !== target.id || wallBefore(eye, direction, target.box)) {
          continue
        }
        reachable += 1
        if (findInteractable(eye, direction)?.id === target.id) {
          stillUsable += 1
        }
      }
      // The vault's prize is only drawn once its door opens (checked below); everything else is reachable now.
      if (target.zone !== 'vault' && (reachable === 0 || stillUsable < reachable * 0.99)) {
        lost.push(`${target.id}: usable from ${stillUsable} of ${reachable} spots`)
      }
    }
    expect(exhibits.size).toBeGreaterThanOrEqual(53)
    expect(lost).toEqual([])
  })

  it('lets the vault prize be used from anywhere inside the open vault', () => {
    runtime.doorOpenness.set(doorId.vault, 1)
    try {
      const prize = exhibits.get('vault:prize')!
      const insideVault = walkableFloor(lab, [SPAWN.position[0], SPAWN.position[2]], STEP).filter(([x, z]) => zoneAt(x, z) === 'vault')
      expect(insideVault.length).toBeGreaterThan(100)
      updateVisibleZones('vault')
      const blocked = insideVault.filter(([x, z]) => {
        const eye = eyeAt([x, 0, z])
        return findInteractable(eye, directionTo(eye, prize.box.center))?.id !== 'vault:prize'
      })
      expect(blocked).toEqual([])
    } finally {
      runtime.doorOpenness.set(doorId.vault, 0)
    }
  })

  it('finds what is in the crosshair at every tour stop, as targeting that ignored walls would', () => {
    const centerTarget = (viewpoint: Viewpoint) => {
      const [x, y, z] = viewpoint.position
      updateVisibleZones(zoneAt(x, z))
      const eye = eyeAt([x, y, z])
      const direction: Vec3Tuple = [-Math.sin(viewpoint.yaw) * Math.cos(viewpoint.pitch), Math.sin(viewpoint.pitch), -Math.cos(viewpoint.yaw) * Math.cos(viewpoint.pitch)]
      return { before: pickIgnoringWalls(eye, direction)?.id ?? null, now: findInteractable(eye, direction)?.id ?? null }
    }
    const targets = TOUR_STOPS.map((stop) => centerTarget(stop.viewpoint))
    for (const { before, now } of targets) {
      expect(now).toBe(before)
    }
    // The end-to-end tests stand at the work stop and use the big screen.
    expect(targets[1]?.now).toBe('work:screen')
  })

  it('refuses a tap through a wall and accepts one from in front', () => {
    const toolWall = exhibits.get('projects:skills')!
    const onUse = vi.fn()
    const unregister = registerInteractable({ ...toolWall, onUse })
    const camera = new PerspectiveCamera(70, 16 / 9, 0.05, 200)
    runtime.camera = camera
    const quiet = vi.spyOn(console, 'info').mockImplementation(() => {})
    try {
      const tapCenterFrom = (feet: Vec3Tuple, aimAt: Vec3Tuple) => {
        camera.position.set(...eyeAt(feet))
        camera.lookAt(...aimAt)
        camera.updateMatrixWorld()
        updateVisibleZones(zoneAt(feet[0], feet[2]))
        return activateAtScreen(0, 0)
      }
      // Find a corridor spot whose straight-ahead ray reaches the tool wall only through the wall.
      const corridorSpot = standingSpots.find((feet) => {
        if (zoneAt(feet[0], feet[2]) !== 'corridor:projects') {
          return false
        }
        updateVisibleZones('corridor:projects')
        const eye = eyeAt(feet)
        const direction = directionTo(eye, toolWall.box.center)
        return pickIgnoringWalls(eye, direction)?.id === 'projects:skills' && wallBefore(eye, direction, toolWall.box)
      })
      expect(corridorSpot).toBeDefined()
      expect(tapCenterFrom(corridorSpot!, toolWall.box.center)).toBe(false)
      expect(onUse).not.toHaveBeenCalled()

      let frontSpot: Vec3Tuple | undefined
      for (const feet of spotsNear(toolWall, 0)) {
        const eye = eyeAt(feet)
        const direction = directionTo(eye, toolWall.box.center)
        if (pickIgnoringWalls(eye, direction)?.id === 'projects:skills' && !wallBefore(eye, direction, toolWall.box)) {
          frontSpot = feet
          break
        }
      }
      expect(frontSpot).toBeDefined()
      expect(tapCenterFrom(frontSpot!, toolWall.box.center)).toBe(true)
      expect(onUse).toHaveBeenCalledOnce()
    } finally {
      quiet.mockRestore()
      unregister()
      registerInteractable(toolWall)
      runtime.camera = null
    }
  })
})
