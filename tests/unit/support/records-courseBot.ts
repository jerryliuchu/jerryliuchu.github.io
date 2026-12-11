import { footprintOverlapsTop } from '../../../src/lab/physics/capsule'
import { ColliderWorld, toLocalXZ, type BoxCollider } from '../../../src/lab/physics/colliders'
import { DEFAULT_TUNING, PlayerController, RUNNING_SHOES_MULTIPLIER, type MoveIntent } from '../../../src/lab/physics/playerController'
import { DEG, toWorld, wingFrame } from '../../../src/lab/layout'
import { CATWALK_COURSE, LAP_RINGS, MAINTENANCE_COURSE, TRAINING_COURSE } from '../../../src/lab/placements'
import { buildLab } from '../../../src/lab/world/architecture'
import { FOAM_TAG, PAD_TAG, type CourseId } from '../../../src/lab/world/courses'
import { PALETTES } from '../../../src/lab/world/palette'

/**
 * Honest bots for checking the record floors (src/state/recordRules.ts) against play: a parkour runner and a lap
 * runner on the real lab colliders, driven frame by frame at any frame rate and timed the way the lab's systems time
 * them (src/lab/systems/Challenges.tsx): a course clock starts on the first frame the player isn't standing on the
 * start pad and stops on the first frame they stand on the finish pad; a lap runs from entering ring 0's checkpoint
 * box to entering it again after the other rings in order. Adapted from the speed investigation's simulator.
 */

/** How long each frame lasts, by frame number. */
export type FrameTimes = (frame: number) => number

export function steadyFrames(fps: number): FrameTimes {
  return () => 1 / fps
}

/** About 60 Hz with the wobble browsers deliver, and now and then a long frame, as when a tab hitches. */
export function jitteryFrames(seed: number): FrameTimes {
  const random = seededRandom(seed)
  return () => (random() < 0.04 ? 0.05 + random() * 0.05 : (1000 / 60 + (random() - 0.5) * 6) / 1000)
}

export const FRAME_PATTERNS: { name: string; frames: () => FrameTimes }[] = [
  ...[30, 60, 120, 144, 240].map((fps) => ({ name: `${fps} fps`, frames: () => steadyFrames(fps) })),
  { name: 'jittery', frames: () => jitteryFrames(7) },
]

/** mulberry32: small, fast and deterministic. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let cachedWorld: ColliderWorld | null = null

/** The lab's static colliders, as LabRoot builds them; every door on these routes is open while the player is near. */
export function labWorld(): ColliderWorld {
  if (cachedWorld === null) {
    const log = console.info
    console.info = () => {}
    try {
      cachedWorld = new ColliderWorld(buildLab(PALETTES.light).colliders)
    } finally {
      console.info = log
    }
  }
  return cachedWorld
}

export interface LabCourse {
  id: CourseId
  /** Every platform in order, ending with the finish pad. */
  boxes: BoxCollider[]
  /** At the back of the start pad, facing the first platform, so the runner builds speed before the clock starts. */
  start: [number, number, number]
}

export function labCourses(world: ColliderWorld): Record<CourseId, LabCourse> {
  const hobbies = wingFrame('hobbies')
  const platforms: Record<CourseId, BoxCollider[]> = {
    catwalks: CATWALK_COURSE.steps.map((step) => platformBox(world, step.at[0], step.at[2], step.top)),
    maintenance: MAINTENANCE_COURSE.platforms.map((platform) => platformBox(world, platform.at[0], platform.at[2], platform.top)),
    training: TRAINING_COURSE.platforms.map((platform) => {
      const [x, , z] = toWorld(hobbies, platform.position)
      return platformBox(world, x, z, platform.top)
    }),
  }
  const course = (id: CourseId): LabCourse => {
    const startPad = taggedBox(world, PAD_TAG.start(id))
    const boxes = [...platforms[id], taggedBox(world, PAD_TAG.finish(id))]
    const first = boxes[0]!
    const length = Math.hypot(first.cx - startPad.cx, first.cz - startPad.cz)
    const back = 0.5
    return {
      id,
      boxes,
      start: [startPad.cx - ((first.cx - startPad.cx) / length) * back, startPad.top, startPad.cz - ((first.cz - startPad.cz) / length) * back],
    }
  }
  return { catwalks: course('catwalks'), maintenance: course('maintenance'), training: course('training') }
}

/** Which platforms to aim for (by index into `boxes`), where on each, and how much flight to plan for when jumping. */
export interface CoursePlan {
  legs: number[]
  aims: [number, number][]
  reachTimes: number[]
}

/**
 * The fastest plans a seeded search found on the real colliders (world x, z aims), with and without the running
 * shoes. Every gap takes a sprinting jump, so no plan skips a platform.
 */
export const FOUND_PLANS: Record<CourseId, { shoes: CoursePlan; noShoes: CoursePlan }> = {
  catwalks: {
    shoes: { legs: [0, 1, 2, 3], aims: [[4.586, -2.236], [8.026, 0.684], [6.623, 3.96], [10.482, 7.564]], reachTimes: [0.394, 0.286, 0.82, 0.102] },
    noShoes: { legs: [0, 1, 2, 3], aims: [[5.258, -2.146], [8.373, 0.466], [6.312, 4.534], [9.787, 7.251]], reachTimes: [0.322, 0.363, 0.431, 0.358] },
  },
  maintenance: {
    shoes: {
      legs: [0, 1, 2, 3, 4],
      aims: [[-6.829, -1.317], [-6.471, -5.512], [-0.276, -4.868], [6.474, -4.32], [6.301, -4.566]],
      reachTimes: [0.418, 0.791, 0.304, 0.666, 0.146],
    },
    noShoes: {
      legs: [0, 1, 2, 3, 4],
      aims: [[-6.641, -0.887], [-6.135, -5.685], [-0.366, -4.69], [6.017, -4.247], [6.336, -4.503]],
      reachTimes: [0.277, 0.403, 0.252, 0.209, 0.665],
    },
  },
  training: {
    shoes: {
      legs: [0, 1, 2, 3, 4],
      aims: [[-28.763, 19.14], [-31.898, 21.479], [-29.866, 25.746], [-25.153, 22.297], [-24.952, 22.575]],
      reachTimes: [0.465, 0.278, 0.549, 0.388, 0.671],
    },
    noShoes: {
      legs: [0, 1, 2, 3, 4],
      aims: [[-28.612, 19.23], [-32.072, 21.532], [-29.48, 24.915], [-25.609, 22.977], [-24.89, 22.16]],
      reachTimes: [0.714, 0.485, 0.443, 0.644, 0.399],
    },
  },
}

/** A random plan: any platform may be skipped (never the finish pad), aimed anywhere on its top, jumped for early or late. */
export function randomPlan(course: LabCourse, random: () => number): CoursePlan {
  const finishIndex = course.boxes.length - 1
  const legs = course.boxes.map((_, index) => index).filter((index) => index === finishIndex || random() >= 0.3)
  const aims = legs.map((index): [number, number] => {
    const box = course.boxes[index]!
    const localX = (random() * 2 - 1) * box.hx * 0.8
    const localZ = (random() * 2 - 1) * box.hz * 0.8
    return [box.cx + localX * box.cos + localZ * box.sin, box.cz - localX * box.sin + localZ * box.cos]
  })
  return { legs, aims, reachTimes: legs.map(() => 0.15 + random() * 0.6) }
}

export interface RunResult {
  finished: boolean
  /** Course-clock seconds, from leaving the start pad to standing on the finish pad. */
  seconds: number
  /** The fastest horizontal speed seen on any physics step of the run. */
  topSpeed: number
}

const SPRINT: MoveIntent = { strafe: 0, forward: 1, sprint: true }

/** Sprints over each leg in turn, jumping when the next box is in reach or the ground runs out. */
export function runCourse(world: ColliderWorld, course: LabCourse, plan: CoursePlan, speedMultiplier: number, frames: FrameTimes): RunResult {
  const player = settledPlayer(world, course.start, speedMultiplier)
  const startTag = PAD_TAG.start(course.id)
  const finishTag = PAD_TAG.finish(course.id)
  const radius = DEFAULT_TUNING.radius
  let topSpeed = 0
  player.addStepListener((stepped) => {
    topSpeed = Math.max(topSpeed, Math.hypot(stepped.velocity.x, stepped.velocity.z))
  })
  let time = 0
  let startedAt: number | null = null
  let leg = 0
  const result = (finished: boolean): RunResult => ({ finished, seconds: startedAt === null ? 0 : time - startedAt, topSpeed })
  for (let frame = 0; time < 30; frame++) {
    const boxIndex = plan.legs[leg]
    const target = boxIndex === undefined ? undefined : course.boxes[boxIndex]
    if (target === undefined) {
      break
    }
    const aim = plan.aims[leg] ?? [target.cx, target.cz]
    const yaw = Math.atan2(-(aim[0] - player.position.x), -(aim[1] - player.position.z))
    if (player.grounded && shouldJump(world, player, target, plan.reachTimes[leg] ?? 0.5)) {
      player.requestJump()
    }
    const delta = frames(frame)
    player.update(delta, SPRINT, yaw)
    time += delta
    const tag = player.grounded ? player.groundTag : null
    if (startedAt === null) {
      if (tag !== startTag) {
        startedAt = time
      }
      continue
    }
    if (tag === finishTag) {
      return result(true)
    }
    if (player.grounded && footprintOverlapsTop(player.position.x, player.position.z, radius * 0.6, target) && Math.abs(player.position.y - target.top) < 0.05) {
      leg += 1
    }
    const offCourse = tag === FOAM_TAG || (player.grounded && player.position.y < 0.05 && time - startedAt > 1.6)
    if (offCourse) {
      return result(false)
    }
  }
  return result(false)
}

function shouldJump(world: ColliderWorld, player: PlayerController, target: BoxCollider, reachTime: number): boolean {
  const radius = DEFAULT_TUNING.radius
  const rise = target.top - player.position.y
  const onTarget = footprintOverlapsTop(player.position.x, player.position.z, radius * 0.6, target) && Math.abs(rise) < 0.05
  if (onTarget) {
    return false
  }
  // Ground running out: would the feet still be over something at this height a few steps on?
  const aheadX = player.position.x + player.velocity.x * (3 / 120)
  const aheadZ = player.position.z + player.velocity.z * (3 / 120)
  const nearby: BoxCollider[] = []
  world.query(aheadX - 1, aheadZ - 1, aheadX + 1, aheadZ + 1, nearby)
  // The foam pit's frame is level with the training course's start pad, but landing on it ends the run.
  const supported = nearby.some(
    (box) => box.tag !== FOAM_TAG && Math.abs(box.top - player.position.y) < 0.05 && footprintOverlapsTop(aheadX, aheadZ, radius * 0.6, box),
  )
  const gap = distanceToFootprint(player.position.x, player.position.z, target)
  const inReach = gap <= Math.hypot(player.velocity.x, player.velocity.z) * reachTime && rise > DEFAULT_TUNING.stepHeight - 0.02
  return (inReach || !supported) && rise > -2
}

/** The lap ring checkpoint box LapSystem uses: half extents along the lap and across it, and the highest feet. */
const LAP_BOX = { alongHalf: 0.7, radialHalf: 1.3, maxFeetHeight: 2.6 } as const

/** The world (x, z) at `along` / `radial` meters from ring `index`'s center, as LapSystem measures them. */
export function ringPoint(index: number, along: number, radial: number): [number, number] {
  const ring = LAP_RINGS[index % LAP_RINGS.length]!
  const angle = ring.angle * DEG
  return [ring.position[0] + along * Math.cos(angle) + radial * Math.sin(angle), ring.position[2] + along * Math.sin(angle) - radial * Math.cos(angle)]
}

function ringAt(player: PlayerController): number | null {
  let current: number | null = null
  LAP_RINGS.forEach((ring, index) => {
    const angle = ring.angle * DEG
    const dx = player.position.x - ring.position[0]
    const dz = player.position.z - ring.position[2]
    const along = dx * Math.cos(angle) + dz * Math.sin(angle)
    const radial = dx * Math.sin(angle) - dz * Math.cos(angle)
    if (Math.abs(along) < LAP_BOX.alongHalf && Math.abs(radial) < LAP_BOX.radialHalf && player.position.y < LAP_BOX.maxFeetHeight) {
      current = index
    }
  })
  return current
}

/**
 * A lap in running shoes steering at `waypoints` (one per ring, ring 0 at both ends), from a flying start. Returns the
 * lap time and top speed, or null if the lap never completes.
 */
export function runLap(waypoints: [number, number][], frames: FrameTimes, speedMultiplier: number): { seconds: number; topSpeed: number } | null {
  const [first, second] = [waypoints[0]!, waypoints[1]!]
  const length = Math.hypot(first[0] - second[0], first[1] - second[1])
  const start: [number, number, number] = [first[0] + ((first[0] - second[0]) / length) * 6, 0, first[1] + ((first[1] - second[1]) / length) * 6]
  const player = settledPlayer(labWorld(), start, speedMultiplier)
  let topSpeed = 0
  player.addStepListener((stepped) => {
    topSpeed = Math.max(topSpeed, Math.hypot(stepped.velocity.x, stepped.velocity.z))
  })
  let inside: number | null = null
  let next = 0
  let target = 0
  let startedAt: number | null = null
  let time = 0
  for (let frame = 0; time < 20; frame++) {
    const aim = waypoints[Math.min(target, waypoints.length - 1)]!
    const delta = frames(frame)
    player.update(delta, SPRINT, Math.atan2(-(aim[0] - player.position.x), -(aim[1] - player.position.z)))
    time += delta
    const current = ringAt(player)
    const entered = current !== null && current !== inside
    inside = current
    if (!entered || current !== next) {
      continue
    }
    if (current === 0 && startedAt !== null) {
      return { seconds: time - startedAt, topSpeed }
    }
    if (current === 0) {
      startedAt = time
    }
    next = (current + 1) % LAP_RINGS.length
    target += 1
  }
  return null
}

function settledPlayer(world: ColliderWorld, at: readonly [number, number, number], speedMultiplier: number): PlayerController {
  const player = new PlayerController(world)
  player.setRunningShoes(speedMultiplier === RUNNING_SHOES_MULTIPLIER)
  player.teleport(at[0], at[1], at[2])
  for (let frame = 0; frame < 30; frame++) {
    player.update(1 / 120, { strafe: 0, forward: 0, sprint: false }, 0)
  }
  return player
}

function taggedBox(world: ColliderWorld, tag: string): BoxCollider {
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
