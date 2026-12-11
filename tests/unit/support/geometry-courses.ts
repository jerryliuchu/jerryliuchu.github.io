import { HUB, toWorld, wingFrame, type Vec3Tuple } from '../../../src/lab/layout'
import { footprintOverlapsTop } from '../../../src/lab/physics/capsule'
import type { BoxCollider, ColliderWorld } from '../../../src/lab/physics/colliders'
import { DEFAULT_TUNING, type MoveIntent, type PlayerController } from '../../../src/lab/physics/playerController'
import { CATWALK_COURSE, MAINTENANCE_COURSE, TRAINING_COURSE } from '../../../src/lab/placements'
import { PAD_TAG, type CourseId } from '../../../src/lab/world/courses'
import { BACK, frameClock, playerAt, SPRINT, WALK, yawToward, type FramePattern } from './geometry-play'

/** One jump of a parkour course: from one surface to the next. */
export interface CourseHop {
  course: CourseId
  from: BoxCollider
  to: BoxCollider
}

function taggedBox(world: ColliderWorld, tag: string): BoxCollider {
  const box = world.colliders.find((collider) => collider.tag === tag)
  if (box === undefined) {
    throw new Error(`no collider tagged ${tag}`)
  }
  return box
}

/** The platform slab whose top is at `top` over (x, z). */
function platformBox(world: ColliderWorld, at: Vec3Tuple, top: number): BoxCollider {
  const box = world.colliders.find((collider) => Math.abs(collider.top - top) < 0.02 && footprintOverlapsTop(at[0], at[2], 0.01, collider))
  if (box === undefined) {
    throw new Error(`no platform at (${at[0]}, ${at[2]}) with top ${top}`)
  }
  return box
}

/** Every hop of the three courses, start pad to finish pad, with the surfaces found in the real lab. */
export function courseHops(world: ColliderWorld): CourseHop[] {
  const hobbies = wingFrame('hobbies')
  const surfaces: Record<CourseId, BoxCollider[]> = {
    catwalks: CATWALK_COURSE.steps.map((step) => platformBox(world, step.at, step.top)),
    maintenance: MAINTENANCE_COURSE.platforms.slice(0, -1).map((platform) => platformBox(world, platform.at, platform.top)),
    training: TRAINING_COURSE.platforms.slice(0, -1).map((platform) => platformBox(world, toWorld(hobbies, platform.position), platform.top)),
  }
  const hops: CourseHop[] = []
  for (const course of ['catwalks', 'maintenance', 'training'] as const) {
    const route = [taggedBox(world, PAD_TAG.start(course)), ...surfaces[course], taggedBox(world, PAD_TAG.finish(course))]
    for (let index = 0; index + 1 < route.length; index++) {
      hops.push({ course, from: route[index]!, to: route[index + 1]! })
    }
  }
  return hops
}

/** Landed on the hop's target; the catwalk run's finish pad also counts the catwalk around it (same height). */
function landedOn(player: PlayerController, to: BoxCollider): boolean {
  const { x, y, z } = player.position
  if (!player.grounded) {
    return false
  }
  if (Math.abs(y - to.top) < 0.02 && footprintOverlapsTop(x, z, 0.2, to)) {
    return true
  }
  return to.tag === PAD_TAG.finish('catwalks') && Math.abs(y - HUB.catwalkTop) < 0.07 && Math.hypot(x, z) > HUB.catwalkInnerRadius - DEFAULT_TUNING.radius
}

/**
 * Whether a plain visitor can make the hop at this frame rate: stand on `from`, back up a little, walk or sprint at
 * `to` and jump as the ground runs out. Tries run-ups, aims and jump timings until one lands.
 */
export function canHop(world: ColliderWorld, hop: CourseHop, pattern: FramePattern, speedMultiplier: number): boolean {
  const { from, to } = hop
  for (const intent of [WALK, SPRINT]) {
    for (const runUp of [0, 0.3, 0.6]) {
      for (const lateral of [0, -0.2, 0.2]) {
        for (let lead = 0; lead <= 1.3001; lead += 0.05) {
          if (tryHop(world, from, to, { intent, runUp, lateral, lead, pattern, speedMultiplier })) {
            return true
          }
        }
      }
    }
  }
  return false
}

/**
 * Whether a visitor who only walks can make the hop: walk at `to` from a standstill or a short run-up, jumping anywhere
 * from 1.3 m before the edge to 0.6 m past it (a late press that the coyote time still turns into a jump).
 */
export function canHopWalking(world: ColliderWorld, hop: CourseHop, pattern: FramePattern): boolean {
  const { from, to } = hop
  for (const runUp of [0, 0.3, 0.6]) {
    for (const lateral of [0, -0.2, 0.2]) {
      for (let lead = -0.6; lead <= 1.3001; lead += 0.05) {
        if (tryHop(world, from, to, { intent: WALK, runUp, lateral, lead, pattern, speedMultiplier: 1 })) {
          return true
        }
      }
    }
  }
  return false
}

interface HopTry {
  intent: MoveIntent
  runUp: number
  lateral: number
  /** Jump when the point this far ahead of the feet is no longer over the take-off surface; negative is behind them. */
  lead: number
  pattern: FramePattern
  speedMultiplier: number
}

function tryHop(world: ColliderWorld, from: BoxCollider, to: BoxCollider, attempt: HopTry): boolean {
  const player = playerAt(world, [from.cx, from.top + 0.02, from.cz], attempt.speedMultiplier)
  const nextFrame = frameClock(attempt.pattern, Math.round((attempt.lead < 0 ? 2 - attempt.lead : attempt.lead) * 100) + 1)
  const length = Math.hypot(to.cx - from.cx, to.cz - from.cz)
  const [alongX, alongZ] = [(to.cx - from.cx) / length, (to.cz - from.cz) / length]
  const target: [number, number] = [to.cx - alongZ * attempt.lateral, to.cz + alongX * attempt.lateral]
  const backYaw = yawToward(player.position.x, player.position.z, target[0], target[1])
  for (let time = 0; time < attempt.runUp / 4.5; ) {
    const frame = nextFrame()
    player.update(frame, BACK, backYaw)
    time += frame
  }
  const yaw = yawToward(player.position.x, player.position.z, target[0], target[1])
  let jumped = false
  for (let time = 0; time < 2.5; ) {
    // A late press (negative lead) comes after the feet have left the edge, while they are still near its height.
    const nearTakeOff = attempt.lead < 0 ? player.position.y > from.top - 0.3 : player.grounded && Math.abs(player.position.y - from.top) < 0.07
    if (!jumped && nearTakeOff) {
      const aheadX = player.position.x - Math.sin(yaw) * attempt.lead
      const aheadZ = player.position.z - Math.cos(yaw) * attempt.lead
      if (!footprintOverlapsTop(aheadX, aheadZ, 0.001, from)) {
        player.requestJump()
        jumped = true
      }
    }
    const frame = nextFrame()
    player.update(frame, attempt.intent, yaw)
    time += frame
    if (jumped && landedOn(player, to)) {
      return true
    }
    if (jumped && player.grounded && Math.abs(player.position.y - from.top) > 0.07) {
      return false
    }
  }
  return false
}
