import { DEG } from '../layout'
import { footprintOverlapsTop } from '../physics/capsule'
import type { BoxCollider } from '../physics/colliders'
import { DEFAULT_TUNING, RUNNING_SHOES_MULTIPLIER, type PlayerController, type Vec3 } from '../physics/playerController'
import { LAP_RING_RADIUS, LAP_RINGS, type LapRing } from '../placements'
import { FOAM_TAG, type CourseId } from '../world/courses'

/**
 * Timing for the parkour courses and the running-shoes lap, run after every fixed physics step (PlayerController's
 * step listeners) rather than once per frame. A course run starts on the step the player leaves the start pad and ends
 * on the step they stand on the finish pad; its time is the sum of the fixed steps in between. A frame's timing (a stall,
 * a clock set back or sped up) changes how many steps the frame holds, never how many steps a run takes, so it can't
 * change a recorded time.
 */

/** What the timers read from the player after each fixed step. */
export type TimedPlayer = Pick<PlayerController, 'position' | 'grounded' | 'groundTag' | 'steps' | 'teleports' | 'tuning'>

/**
 * The player's body as the lab builds it, read once when this module loads, so a page script that edits the shared
 * tuning later can't widen a pad or a ring.
 */
const BODY = Object.freeze({ radius: DEFAULT_TUNING.radius, height: DEFAULT_TUNING.height })

/**
 * A change of footing (stepping off a start pad, back onto it) counts once it has lasted this many
 * fixed steps (0.05 s). At a pad's edge the physics can flip the player's footing between the pad and the floor on
 * every step; this keeps that from re-arming a course or starting a run over and over. A run's start is dated back to
 * its first step off the pad, so this never shortens a time.
 */
export const SETTLE_STEPS = Math.round(0.05 / DEFAULT_TUNING.fixedStep)

const MAX_RUN_SECONDS = 180
/** Time allowed between leaving the start pad and leaving the floor, before touching the floor ends a run. */
const FLOOR_GRACE_SECONDS = 1.6
/** Feet lower than this are on the lab's floor. */
const FLOOR_TOUCH_HEIGHT = 0.05
/** Slack on a pad's height check, for the millimeter the feet sink and rise between steps. */
const PAD_HEIGHT_SLACK = 0.01

// ── Parkour courses ───────────────────────────────────────────────────────────────────────────────────────────

/** A course as the timer sees it: its pads' colliders, tags included, which the caller keeps out of a page script's reach. */
export interface TimedCourse {
  id: CourseId
  startPad: BoxCollider
  finishPad: BoxCollider
}

export interface RunConditions {
  shoesOn: boolean
  /** Whether this visit is marked as tampered (src/state/integrity.ts). */
  tampered: boolean
}

export type CourseEvent =
  /** The player stands on a start pad; any run in progress is dropped. */
  | { kind: 'armed'; course: CourseId }
  /** An armed course was dropped without a run (the player was teleported off the pad). */
  | { kind: 'disarmed'; course: CourseId }
  /** The player left the start pad; `seconds` of the run have already gone by (the settling steps). */
  | { kind: 'started'; course: CourseId; seconds: number }
  | { kind: 'finished'; course: CourseId; seconds: number }
  | { kind: 'failed'; course: CourseId; reason: 'foam' | 'floor' }
  /** The run went on longer than any course takes and was dropped quietly. */
  | { kind: 'expired'; course: CourseId }
  /** The run (or the run about to start) doesn't count. */
  | { kind: 'voided'; course: CourseId; reason: 'teleport' | 'shoes' | 'tampered' }

interface Armed {
  kind: 'armed'
  course: TimedCourse
  teleports: number
  stepsOffPad: number
  /** Simulated time since the first step off the pad, which is where a run that follows starts. */
  secondsOffPad: number
}

interface Running {
  kind: 'running'
  course: TimedCourse
  teleports: number
  seconds: number
  stepsOnStartPad: number
}

type CourseState = { kind: 'idle' } | Armed | Running

const IDLE: CourseState = { kind: 'idle' }

/** Arms a course on its start pad and times a run from leaving the pad to standing on the finish pad. */
export class CourseTimer {
  private state: CourseState = IDLE

  constructor(
    private readonly player: TimedPlayer,
    private readonly courses: readonly TimedCourse[],
  ) {}

  /** Call once after every fixed step. */
  step(conditions: RunConditions): CourseEvent | null {
    const startPad = this.courses.find((course) => standsOn(this.player, course.startPad)) ?? null
    switch (this.state.kind) {
      case 'idle':
        return startPad === null ? null : this.arm(startPad)
      case 'armed':
        return this.stepArmed(this.state, startPad, conditions)
      case 'running':
        return this.stepRunning(this.state, startPad, conditions)
    }
  }

  private arm(course: TimedCourse): CourseEvent {
    this.state = { kind: 'armed', course, teleports: this.player.teleports, stepsOffPad: 0, secondsOffPad: 0 }
    return { kind: 'armed', course: course.id }
  }

  private end(event: CourseEvent): CourseEvent {
    this.state = IDLE
    return event
  }

  private stepArmed(armed: Armed, startPad: TimedCourse | null, conditions: RunConditions): CourseEvent | null {
    const course = armed.course.id
    if (this.player.teleports !== armed.teleports) {
      return this.end({ kind: 'disarmed', course })
    }
    if (startPad === armed.course) {
      armed.stepsOffPad = 0
      armed.secondsOffPad = 0
      return null
    }
    if (startPad !== null) {
      return this.arm(startPad)
    }
    // The first step off the pad is where the run starts; the time counts from its end.
    if (armed.stepsOffPad > 0) {
      armed.secondsOffPad += this.player.tuning.fixedStep
    }
    armed.stepsOffPad += 1
    if (armed.stepsOffPad < SETTLE_STEPS) {
      return null
    }
    if (conditions.tampered) {
      return this.end({ kind: 'voided', course, reason: 'tampered' })
    }
    if (conditions.shoesOn) {
      return this.end({ kind: 'voided', course, reason: 'shoes' })
    }
    this.state = { kind: 'running', course: armed.course, teleports: armed.teleports, seconds: armed.secondsOffPad, stepsOnStartPad: 0 }
    return { kind: 'started', course, seconds: armed.secondsOffPad }
  }

  private stepRunning(run: Running, startPad: TimedCourse | null, conditions: RunConditions): CourseEvent | null {
    const player = this.player
    const course = run.course.id
    if (player.teleports !== run.teleports) {
      return this.end({ kind: 'voided', course, reason: 'teleport' })
    }
    if (conditions.tampered) {
      return this.end({ kind: 'voided', course, reason: 'tampered' })
    }
    if (conditions.shoesOn) {
      return this.end({ kind: 'voided', course, reason: 'shoes' })
    }
    // Each step adds its own length, so the time is what the steps simulated even if the shared tuning was edited.
    run.seconds += player.tuning.fixedStep
    run.stepsOnStartPad = startPad === null ? 0 : run.stepsOnStartPad + 1
    if (startPad !== null && run.stepsOnStartPad >= SETTLE_STEPS) {
      return this.arm(startPad)
    }
    if (standsOn(player, run.course.finishPad)) {
      return this.end({ kind: 'finished', course, seconds: run.seconds })
    }
    // One step on the foam or its frame ends the run: a wait for the footing to settle there would let a player who
    // keeps jumping hop across the pit, each landing too short to count, and climb back on from below.
    if (player.grounded && player.groundTag === FOAM_TAG) {
      return this.end({ kind: 'failed', course, reason: 'foam' })
    }
    if (player.grounded && player.position.y < FLOOR_TOUCH_HEIGHT && run.seconds > FLOOR_GRACE_SECONDS) {
      return this.end({ kind: 'failed', course, reason: 'floor' })
    }
    if (run.seconds > MAX_RUN_SECONDS) {
      return this.end({ kind: 'expired', course })
    }
    return null
  }
}

/**
 * Whether the player stands on `pad`: grounded on a box with the pad's tag, and really there, so a retagged box
 * elsewhere doesn't count. The physics can ground the player on a pad's edge with the body's center up to its radius
 * outside the pad, and with the feet as low as the surface the pad rests on, one pad thickness below its top.
 */
export function standsOn(player: TimedPlayer, pad: BoxCollider): boolean {
  const { x, y, z } = player.position
  const thickness = pad.top - pad.bottom
  return (
    player.grounded &&
    player.groundTag === pad.tag &&
    Math.abs(y - pad.top) <= thickness + PAD_HEIGHT_SLACK &&
    footprintOverlapsTop(x, z, BODY.radius, pad)
  )
}

// ── Running-shoes lap ─────────────────────────────────────────────────────────────────────────────────────────

export type LapEvent =
  | { kind: 'started' }
  | { kind: 'passed'; ring: number; next: number }
  /** A lap is done, and the next one has started. */
  | { kind: 'finished'; seconds: number }
  /** The player went through the next ring against the lap's direction. */
  | { kind: 'wrongWay'; ring: number }
  | { kind: 'voided'; reason: 'teleport' | 'tampered' }

type Crossing = 'forward' | 'backward' | 'none'

/** Times laps of the atrium: from passing through ring 0 to passing through it again after every other ring, in order. */
export class LapTimer {
  /** The ring to pass through next; ring 0 starts and finishes a lap. */
  private next = 0
  /** Simulated seconds since the lap started, or null before one has. */
  private seconds: number | null = null
  private readonly previous: Vec3
  private teleports: number

  constructor(private readonly player: TimedPlayer) {
    this.previous = { ...player.position }
    this.teleports = player.teleports
  }

  /** Call once after every fixed step. */
  step(tampered: boolean): LapEvent | null {
    const player = this.player
    const teleported = player.teleports !== this.teleports
    const crossing = teleported ? 'none' : ringCrossing(LAP_RINGS[this.next]!, this.previous, player.position)
    this.previous.x = player.position.x
    this.previous.y = player.position.y
    this.previous.z = player.position.z
    if (teleported) {
      this.teleports = player.teleports
      return this.cancel('teleport')
    }
    if (tampered && this.seconds !== null) {
      return this.cancel('tampered')
    }
    if (this.seconds !== null) {
      this.seconds += player.tuning.fixedStep
    }
    if (crossing === 'backward') {
      return { kind: 'wrongWay', ring: this.next }
    }
    if (crossing === 'none') {
      return null
    }
    if (this.next !== 0) {
      const ring = this.next
      this.next = (ring + 1) % LAP_RINGS.length
      return { kind: 'passed', ring, next: this.next }
    }
    if (tampered) {
      return { kind: 'voided', reason: 'tampered' }
    }
    const lapSeconds = this.seconds
    this.seconds = 0
    this.next = 1
    return lapSeconds === null ? { kind: 'started' } : { kind: 'finished', seconds: lapSeconds }
  }

  private cancel(reason: 'teleport' | 'tampered'): LapEvent | null {
    const lapUnderWay = this.seconds !== null
    this.seconds = null
    this.next = 0
    return lapUnderWay ? { kind: 'voided', reason } : null
  }
}

/** The direction of the lap at a ring (clockwise around the atrium), and the direction out from the atrium's center. */
function ringAxes(ring: LapRing): { alongX: number; alongZ: number; outX: number; outZ: number } {
  const angle = ring.angle * DEG
  return { alongX: Math.cos(angle), alongZ: Math.sin(angle), outX: Math.sin(angle), outZ: -Math.cos(angle) }
}

/** How the body moved through `ring` between two steps: through its opening with the lap, against it, or neither. */
function ringCrossing(ring: LapRing, from: Vec3, to: Vec3): Crossing {
  const { alongX, alongZ, outX, outZ } = ringAxes(ring)
  const [ringX, ringY, ringZ] = ring.position
  const alongFrom = (from.x - ringX) * alongX + (from.z - ringZ) * alongZ
  const alongTo = (to.x - ringX) * alongX + (to.z - ringZ) * alongZ
  const forward = alongFrom < 0 && alongTo >= 0
  const backward = alongFrom >= 0 && alongTo < 0
  if (!forward && !backward) {
    return 'none'
  }
  // Where the body was as it crossed the ring's plane, between the two steps.
  const t = alongFrom / (alongFrom - alongTo)
  const x = from.x + (to.x - from.x) * t
  const y = from.y + (to.y - from.y) * t
  const z = from.z + (to.z - from.z) * t
  const out = (x - ringX) * outX + (z - ringZ) * outZ
  const rise = y + BODY.height / 2 - ringY
  if (!fitsThroughRing(out, rise)) {
    return 'none'
  }
  return forward ? 'forward' : 'backward'
}

/**
 * Whether a body whose center crosses a ring's plane `out` meters out from the ring's center and `rise` meters above
 * it goes through the ring: its center inside the ring, and both its sides within the rim. Passing beside a ring or
 * over it doesn't count.
 */
function fitsThroughRing(out: number, rise: number): boolean {
  return Math.abs(out) <= LAP_RING_RADIUS - BODY.radius && Math.hypot(out, rise) < LAP_RING_RADIUS
}

/**
 * The shortest time any lap can record: the loop through the innermost point where each ring still counts, at the
 * running shoes' top speed, less the one step by which the start and the finish can each fall after their ring. No
 * lap the game times can be faster.
 */
export function shortestLapSeconds(): number {
  const innermost = LAP_RINGS.map((ring) => {
    const { outX, outZ } = ringAxes(ring)
    const inset = LAP_RING_RADIUS - BODY.radius
    return { x: ring.position[0] - outX * inset, z: ring.position[2] - outZ * inset }
  })
  let length = 0
  innermost.forEach((point, index) => {
    const following = innermost[(index + 1) % innermost.length]!
    length += Math.hypot(following.x - point.x, following.z - point.z)
  })
  const topSpeed = DEFAULT_TUNING.sprintSpeed * RUNNING_SHOES_MULTIPLIER
  return length / topSpeed - DEFAULT_TUNING.fixedStep
}
