import { MOVE_SECONDS, ROUTES } from '../lab/hobbies/climbing'
import { markerSpeed, SET_SECONDS } from '../lab/hobbies/curl'
import type { Vec3Tuple } from '../lab/layout'
import { DEFAULT_TUNING, RUNNING_SHOES_MULTIPLIER } from '../lab/physics/playerController'
import { CATWALK_COURSE, LAP_RINGS, MAINTENANCE_COURSE, TRAINING_COURSE } from '../lab/placements'
import type { RecordId } from './ids'

/**
 * What each personal best can be: a time (lower is better) or a count (higher is better), and the range the game can
 * actually produce. A result or a stored best outside its range came from a hand-edited save or a console, not from
 * play, so it is never saved or shown.
 *
 * Every bound is derived from the game's own data and is deliberately loose: the fastest time allowed is a provable
 * lower limit (no honest run, at any frame rate, gets under it), not a guess at what good players manage. The store
 * loads these rules at startup, so this file and everything it imports stay plain data, free of three.js.
 */

export type RecordRule =
  | { kind: 'seconds'; direction: 'lower'; min: number; max: number }
  | { kind: 'count'; direction: 'higher'; min: number; max: number }

/**
 * The fastest the player moves on a course: a shoe sprint plus a jump's whole upward speed. Collisions only ever take
 * away the part of the velocity that points into a surface, so the most a ledge's edge can do is turn that rise into
 * forward speed.
 */
export const FASTEST_PLAYER_SPEED = Math.hypot(DEFAULT_TUNING.sprintSpeed * RUNNING_SHOES_MULTIPLIER, DEFAULT_TUNING.jumpSpeed)

/**
 * The most simulated time one frame can hold. Course and lap clocks read the time once per frame, so a run's start can
 * be seen this late, with the player already that far along.
 */
const LONGEST_SIMULATED_FRAME_SECONDS = DEFAULT_TUNING.maxStepsPerFrame * DEFAULT_TUNING.fixedStep

/** Timers add up frame times in floating point, which can land a hair under an exact sum. */
const CLOCK_ROUNDING = 0.001

/** A day: far longer than any real run, and short enough that every time reads as minutes and seconds. */
const MAX_RECORD_SECONDS = 24 * 60 * 60

/** A generous cap: shots take about a second each, so a streak this long would take hours of perfect shooting. */
const MAX_BASKETBALL_STREAK = 9999

/**
 * How far from a lap ring's center the lap can count it: the ring's 1.25 m radius plus the player's. LapSystem
 * (src/lab/systems/Challenges.tsx) counts each ring inside a box whose corners are under 1.5 m from its center.
 */
const LAP_RING_REACH = 1.25 + DEFAULT_TUNING.radius

interface Footprint {
  center: Vec3Tuple
  size: readonly [number, number]
}

function horizontalDistance(a: Vec3Tuple, b: Vec3Tuple): number {
  return Math.hypot(b[0] - a[0], b[2] - a[2])
}

/** The farthest the player's center gets from a pad's center while standing on it: a corner plus the body's radius. */
function standingReach(footprint: Footprint): number {
  return Math.hypot(footprint.size[0] / 2, footprint.size[1] / 2) + DEFAULT_TUNING.radius
}

/**
 * A course can't be run faster than the straight line between where the player last stood on the start pad and
 * where they first stand on the finish pad, at the fastest speed there is.
 */
function fastestCourseSeconds(start: Footprint, finish: Footprint): number {
  const shortestPath = Math.max(0, horizontalDistance(start.center, finish.center) - standingReach(start) - standingReach(finish))
  return shortestPath / FASTEST_PLAYER_SPEED - LONGEST_SIMULATED_FRAME_SECONDS
}

/** The finish pad sits on a course's last platform, so the platform's footprint holds the whole pad. */
function lastPlatform<T>(platforms: readonly T[]): T {
  const last = platforms[platforms.length - 1]
  if (last === undefined) {
    throw new Error('A parkour course needs at least one platform')
  }
  return last
}

function squarePad(pad: { position: Vec3Tuple; size: number }): Footprint {
  return { center: pad.position, size: [pad.size, pad.size] }
}

const MAINTENANCE_FINISH = lastPlatform(MAINTENANCE_COURSE.platforms)
const TRAINING_FINISH = lastPlatform(TRAINING_COURSE.platforms)

/** A lap visits every ring in order and comes back to the first, covering at least the gap between neighbours' reach. */
function fastestLapSeconds(): number {
  let shortestPath = 0
  LAP_RINGS.forEach((ring, index) => {
    const next = LAP_RINGS[(index + 1) % LAP_RINGS.length]!
    shortestPath += Math.max(0, horizontalDistance(ring.position, next.position) - 2 * LAP_RING_REACH)
  })
  return shortestPath / FASTEST_PLAYER_SPEED - LONGEST_SIMULATED_FRAME_SECONDS
}

/**
 * The first move off the bottom hold can happen at once, and every later move waits MOVE_SECONDS for the one before,
 * so topping out takes at least (moves - 1) x MOVE_SECONDS.
 */
function fastestClimbSeconds(route: keyof typeof ROUTES): number {
  const moves = ROUTES[route].holds.length - 1
  return (moves - 1) * MOVE_SECONDS - CLOCK_ROUNDING
}

/**
 * Each rep needs its own pass of the marker through the green zone. The zone is centered and only narrows, so the
 * marker enters it at most once per bar length it travels, and it travels at most its top speed for the whole set.
 */
function mostCurlReps(): number {
  const fastestMarker = markerSpeed(Number.MAX_SAFE_INTEGER)
  return Math.floor(fastestMarker * SET_SECONDS) + 1
}

/** A time: lower is better, and nothing faster than `min` is possible. */
function timeRule(min: number): RecordRule {
  return { kind: 'seconds', direction: 'lower', min, max: MAX_RECORD_SECONDS }
}

/** A count: higher is better, from zero up to `max`. */
function countRule(max: number): RecordRule {
  return { kind: 'count', direction: 'higher', min: 0, max }
}

export const RECORD_RULES: Record<RecordId, RecordRule> = {
  'course:catwalks': timeRule(fastestCourseSeconds(squarePad(CATWALK_COURSE.start), squarePad(CATWALK_COURSE.finish))),
  'course:training': timeRule(
    // Both pads are in the Training Facility's own frame; distances are the same in any frame.
    fastestCourseSeconds(squarePad(TRAINING_COURSE.start), { center: TRAINING_FINISH.position, size: TRAINING_FINISH.size }),
  ),
  'course:maintenance': timeRule(fastestCourseSeconds(squarePad(MAINTENANCE_COURSE.start), { center: MAINTENANCE_FINISH.at, size: MAINTENANCE_FINISH.size })),
  lap: timeRule(fastestLapSeconds()),
  'climb:green': timeRule(fastestClimbSeconds('green')),
  'climb:blue': timeRule(fastestClimbSeconds('blue')),
  'climb:red': timeRule(fastestClimbSeconds('red')),
  curl: countRule(mostCurlReps()),
  basketball: countRule(MAX_BASKETBALL_STREAK),
}

/** Whether `value` is a result the game can produce for this record (and so can be saved and shown). */
export function isPossibleResult(id: RecordId, value: number): boolean {
  if (!Number.isFinite(value)) {
    return false
  }
  const rule = RECORD_RULES[id]
  if (rule.kind === 'count' && !Number.isSafeInteger(value)) {
    return false
  }
  // No time is ever zero, even where the derived minimum is.
  if (rule.kind === 'seconds' && value <= 0) {
    return false
  }
  return value >= rule.min && value <= rule.max
}

/** Whether `value` beats `previous` (no previous best means any result is the best so far). */
export function isBetterResult(id: RecordId, value: number, previous: number | null): boolean {
  if (previous === null) {
    return true
  }
  return RECORD_RULES[id].direction === 'lower' ? value < previous : value > previous
}
