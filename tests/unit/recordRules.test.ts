import { describe, expect, it } from 'vitest'
import { handForMove, MOVE_SECONDS, ROUTE_ORDER, ROUTES, startClimb, stepClimb } from '../../src/lab/hobbies/climbing'
import { greenZone, markerPosition, markerSpeed, mostRepsPerSet, passCanScore, SET_SECONDS, startCurl, stepCurl, type CurlState } from '../../src/lab/hobbies/curl'
import { DEFAULT_TUNING, PlayerController, RUNNING_SHOES_MULTIPLIER, type MoveIntent } from '../../src/lab/physics/playerController'
import { LAP_RINGS } from '../../src/lab/placements'
import { RECORD_IDS, type RecordId } from '../../src/state/ids'
import { FASTEST_PLAYER_SPEED, isBetterResult, isPossibleResult, RECORD_RULES } from '../../src/state/recordRules'
import {
  FOUND_PLANS,
  FRAME_PATTERNS,
  jitteryFrames,
  labCourses,
  labWorld,
  randomPlan,
  ringPoint,
  runCourse,
  runLap,
  seededRandom,
  steadyFrames,
  type FrameTimes,
} from './support/records-courseBot'

/**
 * The record rules (src/state/recordRules.ts) refuse results the game can't produce. Their bounds must sit outside
 * everything honest play produces, at any frame rate, so each is checked here against honest bots on the real lab and
 * the real hobby games, including the fastest known routes.
 */

const SHOE_SPRINT = DEFAULT_TUNING.sprintSpeed * RUNNING_SHOES_MULTIPLIER

describe('the rules themselves', () => {
  it('give every time a positive fastest value and every count a whole-number cap', () => {
    for (const id of RECORD_IDS) {
      const rule = RECORD_RULES[id]
      expect(rule.min).toBeLessThan(rule.max)
      if (rule.kind === 'seconds') {
        expect(rule.direction).toBe('lower')
        expect(rule.min).toBeGreaterThan(0)
      } else {
        expect(rule.direction).toBe('higher')
        expect(rule.min).toBe(0)
        expect(Number.isSafeInteger(rule.max)).toBe(true)
      }
    }
    expect(RECORD_RULES.basketball.max).toBe(9999)
  })

  it('accept only finite values inside the bounds, and only whole numbers for counts', () => {
    const counts: RecordId[] = ['curl', 'basketball']
    for (const id of counts) {
      const { max } = RECORD_RULES[id]
      for (const value of [Number.NaN, Number.POSITIVE_INFINITY, -1, 0.5, max + 1, 2 ** 53, 1e308]) {
        expect(isPossibleResult(id, value)).toBe(false)
      }
      expect(isPossibleResult(id, 0)).toBe(true)
      expect(isPossibleResult(id, max)).toBe(true)
    }
    for (const id of RECORD_IDS.filter((record) => RECORD_RULES[record].kind === 'seconds')) {
      const { min, max } = RECORD_RULES[id]
      for (const value of [0, -0, -1, Number.NaN, Number.POSITIVE_INFINITY, min - 0.001, max + 1]) {
        expect(isPossibleResult(id, value)).toBe(false)
      }
      expect(isPossibleResult(id, min)).toBe(true)
      expect(isPossibleResult(id, 95.4)).toBe(true)
    }
  })

  it('compare times lower-is-better and counts higher-is-better', () => {
    expect(isBetterResult('lap', 9, null)).toBe(true)
    expect(isBetterResult('lap', 9, 10)).toBe(true)
    expect(isBetterResult('lap', 10, 10)).toBe(false)
    expect(isBetterResult('curl', 31, 30)).toBe(true)
    expect(isBetterResult('curl', 30, 30)).toBe(false)
  })
})

describe('course floors', () => {
  const world = labWorld()
  const courses = labCourses(world)

  it.each(Object.values(courses).map((course) => [course.id, course] as const))(
    '%s: every honest run, with or without shoes, at any frame rate, is slower than the floor',
    (id, course) => {
      const floor = RECORD_RULES[`course:${id}`].min
      const random = seededRandom(11)
      const times: number[] = []
      let topSpeed = 0
      for (const pattern of FRAME_PATTERNS) {
        for (const shoes of [false, true]) {
          const plans = [FOUND_PLANS[id][shoes ? 'shoes' : 'noShoes'], ...Array.from({ length: 12 }, () => randomPlan(course, random))]
          for (const plan of plans) {
            const run = runCourse(world, course, plan, shoes ? RUNNING_SHOES_MULTIPLIER : 1, pattern.frames())
            topSpeed = Math.max(topSpeed, run.topSpeed)
            if (run.finished) {
              times.push(run.seconds)
            }
          }
        }
      }
      expect(times.length).toBeGreaterThan(10)
      // The fastest known run (edge boosts and shoes included) is about 1.2 s; the floors are a fraction of that.
      expect(Math.min(...times)).toBeGreaterThan(floor)
      expect(times.filter((seconds) => !isPossibleResult(`course:${id}`, seconds))).toEqual([])
      expect(topSpeed).toBeLessThanOrEqual(FASTEST_PLAYER_SPEED)
    },
  )
})

describe('the lap floor', () => {
  it('is beaten by no honest lap, even one cutting along the checkpoint boxes’ inner edges', () => {
    const floor = RECORD_RULES.lap.min
    const routes = [0, -0.9, -1.29].map((radial) => Array.from({ length: LAP_RINGS.length + 1 }, (_, index) => ringPoint(index, 0, radial)))
    for (const pattern of FRAME_PATTERNS) {
      for (const route of routes) {
        const lap = runLap(route, pattern.frames(), RUNNING_SHOES_MULTIPLIER)
        expect(lap).not.toBeNull()
        expect(lap!.seconds).toBeGreaterThan(floor)
        expect(isPossibleResult('lap', lap!.seconds)).toBe(true)
        expect(lap!.topSpeed).toBeLessThanOrEqual(FASTEST_PLAYER_SPEED)
      }
    }
  })

  it('is shorter than any path through the eight checkpoint boxes in order, run at full shoe speed', () => {
    const random = seededRandom(3)
    const corner = (value: number) => (random() < 0.5 ? -value : value)
    let shortest = Number.POSITIVE_INFINITY
    for (let trial = 0; trial < 20_000; trial++) {
      // Points inside each ring's box (|along| < 0.7, |radial| < 1.3), half the time on its corners.
      const points = Array.from({ length: LAP_RINGS.length + 1 }, (_, index) =>
        trial % 2 === 0 ? ringPoint(index, (random() * 2 - 1) * 0.7, (random() * 2 - 1) * 1.3) : ringPoint(index, corner(0.7), corner(1.3)),
      )
      let length = 0
      for (let index = 1; index < points.length; index++) {
        length += Math.hypot(points[index]![0] - points[index - 1]![0], points[index]![1] - points[index - 1]![1])
      }
      shortest = Math.min(shortest, length)
    }
    expect(shortest / SHOE_SPRINT).toBeGreaterThan(RECORD_RULES.lap.min)
  })
})

describe('the fastest player speed the floors assume', () => {
  it('is never exceeded by random honest play anywhere in the lab, shoes on or off, at any frame rate', () => {
    const world = labWorld()
    const anchors = world.colliders.filter((box) => box.hx <= 20 && box.hz <= 20 && box.top < 11)
    let topSpeed = 0
    for (let seed = 1; seed <= 400; seed++) {
      const random = seededRandom(seed)
      const anchor = anchors[Math.floor(random() * anchors.length)]!
      const player = new PlayerController(world)
      player.speedMultiplier = random() < 0.7 ? RUNNING_SHOES_MULTIPLIER : 1
      player.teleport(anchor.cx + anchor.hx + 0.5, 0.02, anchor.cz)
      player.addStepListener((stepped) => {
        topSpeed = Math.max(topSpeed, Math.hypot(stepped.velocity.x, stepped.velocity.z))
      })
      const frames: FrameTimes = FRAME_PATTERNS[seed % FRAME_PATTERNS.length]!.frames()
      let intent: MoveIntent = { strafe: 0, forward: 1, sprint: true }
      let yaw = 0
      let nextChange = 0
      for (let frame = 0, time = 0; time < 5; frame++) {
        if (time >= nextChange) {
          nextChange = time + 0.05 + random() * 0.6
          intent = { forward: random() < 0.7 ? 1 : -1, strafe: [-1, 0, 0, 1][Math.floor(random() * 4)]!, sprint: random() < 0.8 }
          yaw = Math.atan2(-(anchor.cx - player.position.x), -(anchor.cz - player.position.z)) + (random() - 0.5) * 1.5
        }
        if (random() < 0.3) {
          player.requestJump()
        }
        const delta = frames(frame)
        player.update(delta, intent, yaw)
        time += delta
      }
    }
    expect(topSpeed).toBeGreaterThan(SHOE_SPRINT - 0.5)
    expect(topSpeed).toBeLessThanOrEqual(FASTEST_PLAYER_SPEED)
  })
})

/** Tops out with the right hand pressed on every frame (early presses cost nothing), the fastest possible climb. */
function fastestClimb(route: (typeof ROUTE_ORDER)[number], frames: FrameTimes): number {
  const state = startClimb(route)
  for (let frame = 0; frame < 100_000; frame++) {
    const event = stepClimb(state, frames(frame), handForMove(route, state.hold))
    if (event === 'topped') {
      return state.elapsed
    }
    expect(event).not.toBe('fell')
  }
  throw new Error(`never topped out on ${route}`)
}

describe('climb floors', () => {
  it.each(ROUTE_ORDER)('%s: perfect climbing at any frame rate never beats the floor, which is (moves - 1) x MOVE_SECONDS', (route) => {
    const floor = RECORD_RULES[`climb:${route}`].min
    const moves = ROUTES[route].holds.length - 1
    expect(floor).toBeCloseTo((moves - 1) * MOVE_SECONDS, 2)
    const patterns = [...FRAME_PATTERNS.map((pattern) => pattern.frames()), steadyFrames(1000), jitteryFrames(99)]
    const times = patterns.map((frames) => fastestClimb(route, frames))
    expect(Math.min(...times)).toBeGreaterThanOrEqual(floor)
    expect(times.filter((seconds) => !isPossibleResult(`climb:${route}`, seconds))).toEqual([])
    // The floor is the real limit: a very fast screen gets within a frame of it.
    expect(fastestClimb(route, steadyFrames(1000))).toBeLessThan(floor + 0.01)
  })
})

/** A 30 s set where `press` decides each frame's press. */
function curlSet(frames: FrameTimes, press: (state: CurlState, delta: number) => boolean): CurlState {
  const state = startCurl()
  for (let frame = 0; ; frame++) {
    const delta = frames(frame)
    if (stepCurl(state, delta, press(state, delta)) === 'done') {
      return state
    }
  }
}

/** Presses once per pass, on the first frame the marker will be in the green zone: as many reps as a set can hold. */
function onePressPerPass(frames: FrameTimes): CurlState {
  return curlSet(frames, (state, delta) => {
    const next: CurlState = { ...state, travel: state.travel + markerSpeed(state.reps) * delta }
    const [low, high] = greenZone(state.reps)
    const marker = markerPosition(next)
    return marker >= low && marker <= high && passCanScore(next)
  })
}

describe('the curl cap', () => {
  it('holds every rep a set allows at one rep per pass, at any frame rate', () => {
    const cap = RECORD_RULES.curl.max
    for (const pattern of FRAME_PATTERNS) {
      const set = onePressPerPass(pattern.frames())
      expect(set.misses).toBe(0)
      expect(set.reps).toBeGreaterThan(45)
      expect(set.reps).toBeLessThanOrEqual(cap)
      expect(isPossibleResult('curl', set.reps)).toBe(true)
    }
  })

  it('is at least the number of times a marker at top speed enters the green zone in a set', () => {
    const state = startCurl()
    // Pinning the reps puts the marker at its top speed and the zone at its narrowest for the whole set.
    state.reps = 1000
    const [low, high] = greenZone(state.reps)
    let inside = false
    let entries = 0
    while (stepCurl(state, 1 / 240, false) !== 'done') {
      const nowInside = markerPosition(state) >= low && markerPosition(state) <= high
      entries += nowInside && !inside ? 1 : 0
      inside = nowInside
    }
    expect(entries).toBeLessThanOrEqual(RECORD_RULES.curl.max)
    expect(entries).toBeGreaterThanOrEqual(RECORD_RULES.curl.max - 2)
  })

  it('rests on the green zone staying centered and never widening, and the marker having a top speed', () => {
    let previousWidth = Number.POSITIVE_INFINITY
    let previousSpeed = 0
    for (let reps = 0; reps <= 200; reps++) {
      const [low, high] = greenZone(reps)
      expect(low + high).toBeCloseTo(1, 12)
      expect(high - low).toBeLessThanOrEqual(previousWidth)
      expect(markerSpeed(reps)).toBeGreaterThanOrEqual(previousSpeed)
      previousWidth = high - low
      previousSpeed = markerSpeed(reps)
    }
    expect(markerSpeed(200)).toBe(markerSpeed(Number.MAX_SAFE_INTEGER))
    expect(RECORD_RULES.curl.max).toBe(Math.floor(markerSpeed(Number.MAX_SAFE_INTEGER) * SET_SECONDS) + 1)
  })

  it('allows the best set the curl game itself can score', () => {
    expect(mostRepsPerSet()).toBeLessThanOrEqual(RECORD_RULES.curl.max)
    expect(isPossibleResult('curl', mostRepsPerSet())).toBe(true)
  })
})
