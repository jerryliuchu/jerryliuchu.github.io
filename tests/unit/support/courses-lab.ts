/**
 * Test support for the courses-and-cores tests: the real lab's colliders, a player standing in them, and a simple
 * course bot (adapted from the speed-lens probes) that sprints and jumps its way along a plan of platforms.
 */
import { vi } from 'vitest'
import { footprintOverlapsTop } from '../../../src/lab/physics/capsule'
import { ColliderWorld, toLocalXZ, type BoxCollider } from '../../../src/lab/physics/colliders'
import { DEFAULT_TUNING, PlayerController, RUNNING_SHOES_MULTIPLIER, type MoveIntent } from '../../../src/lab/physics/playerController'
import { DEG, toWorld, wingFrame, type Vec3Tuple } from '../../../src/lab/layout'
import { CATWALK_COURSE, LAP_RINGS, MAINTENANCE_COURSE, TRAINING_COURSE } from '../../../src/lab/placements'
import { clampFrameDelta, runtime } from '../../../src/lab/runtime'
import { doorId } from '../../../src/lab/systems/zones'
import { buildLab } from '../../../src/lab/world/architecture'
import { standsOn } from '../../../src/lab/systems/courseTiming'
import { coursePadBox, FOAM_TAG, PAD_TAG, type CourseId } from '../../../src/lab/world/courses'
import { doorColliders } from '../../../src/lab/world/Doors'
import { PALETTES } from '../../../src/lab/world/palette'
import { WING_IDS } from '../../../src/state/ids'

export const STILL: MoveIntent = { strafe: 0, forward: 0, sprint: false }
export const WALK: MoveIntent = { strafe: 0, forward: 1, sprint: false }
export const SPRINT: MoveIntent = { strafe: 0, forward: 1, sprint: true }
export const STEP_SECONDS = DEFAULT_TUNING.fixedStep

let cachedColliders: BoxCollider[] | null = null
let cachedWorld: ColliderWorld | null = null

/** The lab's colliders as LabRoot builds them: the static world, then the doors, all open except the vault's. */
export function labColliders(): BoxCollider[] {
  if (cachedColliders === null) {
    const quiet = vi.spyOn(console, 'info').mockImplementation(() => {})
    try {
      cachedColliders = [...buildLab(PALETTES.light).colliders, ...doorColliders()]
    } finally {
      quiet.mockRestore()
    }
  }
  for (const wing of WING_IDS) {
    runtime.doorOpenness.set(doorId.wing(wing), 1)
  }
  runtime.doorOpenness.set(doorId.elevator, 1)
  runtime.doorOpenness.set(doorId.vault, 0)
  return cachedColliders
}

export function labWorld(): ColliderWorld {
  const colliders = labColliders()
  cachedWorld ??= new ColliderWorld(colliders)
  return cachedWorld
}

/** A player standing at `at` (feet), settled onto the ground. */
export function playerAt(world: ColliderWorld, at: readonly [number, number, number], speedMultiplier = 1): PlayerController {
  const player = new PlayerController(world)
  player.setRunningShoes(speedMultiplier === RUNNING_SHOES_MULTIPLIER)
  player.teleport(at[0], at[1], at[2])
  for (let step = 0; step < 30; step++) {
    player.update(STEP_SECONDS, STILL, 0)
  }
  return player
}

/** three.js rotation.y that faces from (x, z) toward (tx, tz); 0 faces −z. */
export function yawToward(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - x), -(tz - z))
}

export function taggedBox(world: ColliderWorld, tag: string): BoxCollider {
  const box = world.colliders.find((collider) => collider.tag === tag)
  if (box === undefined) {
    throw new Error(`no collider tagged ${tag}`)
  }
  return box
}

/** The collider whose top is at `top` (±2 cm) and whose footprint holds (x, z): a platform's slab. */
function platformBox(world: ColliderWorld, x: number, z: number, top: number): BoxCollider {
  const box = world.colliders.find((candidate) => Math.abs(candidate.top - top) < 0.02 && footprintOverlapsTop(x, z, 0.01, candidate))
  if (box === undefined) {
    throw new Error(`no platform at (${x}, ${z}) with top ${top}`)
  }
  return box
}

/** Shortest horizontal distance from (x, z) to a box's top face (0 when over it). */
function distanceToFootprint(x: number, z: number, box: BoxCollider): number {
  const [localX, localZ] = toLocalXZ(box, x, z)
  const offX = localX - Math.max(-box.hx, Math.min(box.hx, localX))
  const offZ = localZ - Math.max(-box.hz, Math.min(box.hz, localZ))
  return Math.hypot(offX, offZ)
}

export interface LabCourse {
  id: CourseId
  startTag: string
  finishTag: string
  startPad: BoxCollider
  /** Every platform in order, ending with the finish pad. */
  boxes: BoxCollider[]
  /** At the back of the start pad, facing the first platform, so the runner builds speed before the clock starts. */
  start: Vec3Tuple
}

/** A course with its colliders found in the real lab. */
export function labCourse(world: ColliderWorld, id: CourseId): LabCourse {
  const hobbies = wingFrame('hobbies')
  const platforms: Record<CourseId, BoxCollider[]> = {
    catwalks: CATWALK_COURSE.steps.map((step) => platformBox(world, step.at[0], step.at[2], step.top)),
    maintenance: MAINTENANCE_COURSE.platforms.map((platform) => platformBox(world, platform.at[0], platform.at[2], platform.top)),
    training: TRAINING_COURSE.platforms.map((platform) => {
      const [x, , z] = toWorld(hobbies, platform.position)
      return platformBox(world, x, z, platform.top)
    }),
  }
  const startPad = taggedBox(world, PAD_TAG.start(id))
  const boxes = [...platforms[id], taggedBox(world, PAD_TAG.finish(id))]
  const first = boxes[0]!
  const length = Math.hypot(first.cx - startPad.cx, first.cz - startPad.cz)
  const back = 0.5
  return {
    id,
    startTag: PAD_TAG.start(id),
    finishTag: PAD_TAG.finish(id),
    startPad,
    boxes,
    start: [startPad.cx - ((first.cx - startPad.cx) / length) * back, startPad.top, startPad.cz - ((first.cz - startPad.cz) / length) * back],
  }
}

/** A bot plan: which boxes to land on (indices into LabCourse.boxes), where to aim on each, and how early to jump for each. */
export interface CoursePlan {
  legs: number[]
  /** World (x, z). */
  aims: [number, number][]
  /** Seconds of flight the bot plans for when deciding whether the next box is in reach. */
  reachTimes: number[]
}

/**
 * The fastest unshod plans the speed-lens probes found on the real lab (a seeded random search, then a local search),
 * kept so tests replay them in milliseconds. A bot is not an optimal player: these are upper bounds on the fastest
 * honest runs, not the fastest possible.
 */
export const FAST_PLANS: Record<CourseId, CoursePlan> = {
  catwalks: {
    legs: [0, 1, 2, 3],
    aims: [[4.864, -2.14], [8.63, 0.794], [6.287, 4.505], [9.429, 7.064]],
    reachTimes: [0.439, 0.336, 0.333, 0.524],
  },
  maintenance: {
    legs: [0, 1, 2, 3, 4],
    aims: [[-7.11, -1.243], [-6.034, -6.078], [-0.495, -4.709], [6.09, -4.659], [6.355, -4.292]],
    reachTimes: [0.338, 0.453, 0.321, 0.33, 0.706],
  },
  training: {
    legs: [0, 1, 2, 3, 4],
    aims: [[-28.682, 19.084], [-31.785, 21.168], [-29.087, 25.281], [-25.648, 22.815], [-25.109, 22.695]],
    reachTimes: [0.776, 0.44, 0.232, 0.533, 0.948],
  },

}

/** Every platform in order, aiming at each one's center: the route a first-time visitor takes. */
export function fullRoutePlan(course: LabCourse, reachTime = 0.5): CoursePlan {
  return {
    legs: course.boxes.map((_, index) => index),
    aims: course.boxes.map((box) => [box.cx, box.cz]),
    reachTimes: course.boxes.map(() => reachTime),
  }
}

export interface BotOptions {
  /** The raw frame delta for frame `frame`, before GameLoop's clamp. */
  frameSeconds: (frame: number) => number
  /** Runs at the start of every frame, before the player moves: CourseSystem's place in the lab's frame order. */
  beforeFrame?: () => void
  /** The bot stops once this returns true. */
  done: () => boolean
  maxFrames?: number
}

/**
 * Runs a frame loop the way GameLoop does (clamped delta, runtime.time advanced, the jump requested, then the player
 * moved), steering the player along `plan`: it sprints at the next box and jumps when the box is in reach or the
 * ground runs out. A leg is done once the player stands on its box after leaving the start pad. Returns how many
 * frames ran.
 */
export function driveCourseBot(world: ColliderWorld, player: PlayerController, course: LabCourse, plan: CoursePlan, options: BotOptions): number {
  const { frameSeconds, beforeFrame, done, maxFrames = 4000 } = options
  const radius = DEFAULT_TUNING.radius
  const standsOnBox = (box: BoxCollider) =>
    player.grounded && footprintOverlapsTop(player.position.x, player.position.z, radius * 0.6, box) && Math.abs(player.position.y - box.top) < 0.05
  let leg = 0
  let departed = false
  for (let frame = 0; frame < maxFrames; frame++) {
    beforeFrame?.()
    if (done()) {
      return frame
    }
    const target = course.boxes[plan.legs[Math.min(leg, plan.legs.length - 1)]!]!
    const aim = plan.aims[leg] ?? [target.cx, target.cz]
    const yaw = yawToward(player.position.x, player.position.z, aim[0], aim[1])
    if (player.grounded && !standsOnBox(target)) {
      const rise = target.top - player.position.y
      const aheadX = player.position.x + (player.velocity.x * 3) / 120
      const aheadZ = player.position.z + (player.velocity.z * 3) / 120
      const nearby: BoxCollider[] = []
      world.query(aheadX - 1, aheadZ - 1, aheadX + 1, aheadZ + 1, nearby)
      // The foam pit's frame is level with the training course's start pad, but landing on it ends the run.
      const supported = nearby.some(
        (box) => box.tag !== FOAM_TAG && Math.abs(box.top - player.position.y) < 0.05 && footprintOverlapsTop(aheadX, aheadZ, radius * 0.6, box),
      )
      const gap = distanceToFootprint(player.position.x, player.position.z, target)
      const speed = Math.hypot(player.velocity.x, player.velocity.z)
      const inReach = gap <= speed * (plan.reachTimes[leg] ?? 0.5) && rise > DEFAULT_TUNING.stepHeight - 0.02
      if ((inReach || !supported) && rise > -2) {
        player.requestJump()
      }
    }
    const delta = clampFrameDelta(frameSeconds(frame))
    runtime.time += delta
    player.update(delta, SPRINT, yaw)
    if (!departed) {
      departed = !(player.grounded && player.groundTag === course.startTag)
    } else if (standsOnBox(target)) {
      leg += 1
    }
  }
  return maxFrames
}

/**
 * The run's time as the physics steps show it, kept apart from CourseSystem's settling and events: from the first step
 * after the player last stood on the start pad to the first step after that on the finish pad.
 */
export function watchRunSteps(player: PlayerController, course: LabCourse): () => number | null {
  const startPad = coursePadBox(course.id, 'start')
  const finishPad = coursePadBox(course.id, 'finish')
  let lastOnStart: number | null = null
  let finish: number | null = null
  player.addStepListener(() => {
    if (standsOn(player, startPad)) {
      lastOnStart = player.steps
      finish = null
    } else if (finish === null && lastOnStart !== null && standsOn(player, finishPad)) {
      finish = player.steps
    }
  })
  return () => (lastOnStart === null || finish === null ? null : (finish - (lastOnStart + 1)) * STEP_SECONDS)
}

/** Frame deltas around `fps` that wobble by up to `jitter` seconds either way, from a fixed seed. */
export function jitteryFrames(fps: number, jitter: number, seed = 1): (frame: number) => number {
  return (frame) => {
    const noise = Math.sin((frame + 1) * 12.9898 * seed) * 43758.5453
    return 1 / fps + (noise - Math.floor(noise) - 0.5) * 2 * jitter
  }
}

// ── The running-shoes lap ─────────────────────────────────────────────────────────────────────────────────────

export type Point = [number, number]

/** World (x, z) `along` meters past ring `index` in the lap's direction and `out` meters out from the atrium's center. */
export function ringPoint(index: number, along: number, out: number): Point {
  const ring = LAP_RINGS[index % LAP_RINGS.length]!
  const angle = ring.angle * DEG
  return [ring.position[0] + along * Math.cos(angle) + out * Math.sin(angle), ring.position[2] + along * Math.sin(angle) - out * Math.cos(angle)]
}

/** One waypoint per ring, each where the route crosses that ring's plane `out(index)` meters out; laps go round them. */
export function lapRoute(out: (index: number) => number): Point[] {
  return LAP_RINGS.map((_, index) => ringPoint(index, 0, out(index)))
}

export interface LapBotOptions {
  frameSeconds: (frame: number) => number
  beforeFrame?: () => void
  done: () => boolean
  maxFrames?: number
}

/**
 * A runner in shoes on the real lab's floor: a flying start 6 m before the first waypoint, then a sprint at each
 * waypoint in turn, moving on once past that waypoint's ring plane. Returns the player before running, so a test can
 * attach listeners first, and a `run` function that runs the frames.
 */
export function lapBot(world: ColliderWorld, waypoints: Point[], options: LapBotOptions): { player: PlayerController; run: () => void } {
  const [first, second] = [waypoints[0]!, waypoints[1]!]
  const length = Math.hypot(first[0] - second[0], first[1] - second[1])
  const start: [number, number, number] = [first[0] + ((first[0] - second[0]) / length) * 6, 0, first[1] + ((first[1] - second[1]) / length) * 6]
  const player = playerAt(world, start, RUNNING_SHOES_MULTIPLIER)
  const run = () => {
    let target = 0
    const { frameSeconds, beforeFrame, done, maxFrames = 4000 } = options
    for (let frame = 0; frame < maxFrames; frame++) {
      beforeFrame?.()
      if (done()) {
        return
      }
      const aim = waypoints[target % LAP_RINGS.length]!
      const ring = LAP_RINGS[target % LAP_RINGS.length]!
      const angle = ring.angle * DEG
      const along = (player.position.x - aim[0]) * Math.cos(angle) + (player.position.z - aim[1]) * Math.sin(angle)
      if (along > 0) {
        target += 1
      }
      const next = waypoints[target % LAP_RINGS.length]!
      const delta = clampFrameDelta(frameSeconds(frame))
      runtime.time += delta
      player.update(delta, SPRINT, yawToward(player.position.x, player.position.z, next[0], next[1]))
    }
  }
  return { player, run }
}
