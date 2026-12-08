import { describe, expect, it } from 'vitest'
import {
  fastestClimbSeconds,
  handForMove,
  moveProgress,
  MOVE_SECONDS,
  ROUTE_ORDER,
  ROUTES,
  startClimb,
  stepClimb,
  type ClimbEvent,
  type ClimbState,
  type Hand,
} from '../../src/lab/hobbies/climbing'
import { clampFrameDelta } from '../../src/lab/runtime'
import type { ClimbRoute } from '../../src/state/gameStore'
import { jitteryFrames, REFRESH_RATES, seededRandom, steadyFrames } from './support/activities-frames'

/** Float slack for times built by adding MOVE_SECONDS move after move. */
const EPSILON = 1e-9

interface ClimbRun {
  state: ClimbState
  event: ClimbEvent
  /** movedAt after each move, in order. */
  moveTimes: number[]
}

/** Climbs until the top (or a fall, or 60 s), asking `press` each frame which hand is pressed. */
function climb(route: ClimbRoute, nextFrame: () => number, press: (state: ClimbState) => Hand | null): ClimbRun {
  const state = startClimb(route)
  const moveTimes: number[] = []
  let event: ClimbEvent = null
  while (state.elapsed < 60) {
    event = stepClimb(state, nextFrame(), press(state))
    if (event === 'moved' || event === 'topped') {
      moveTimes.push(state.movedAt)
    }
    if (event === 'topped' || event === 'fell') {
      break
    }
  }
  return { state, event, moveTimes }
}

/** The quickest possible climber: holds down the hand the next move needs on every frame. */
const quickest = (state: ClimbState): Hand | null => handForMove(state.route, state.hold)

describe('climbing times', () => {
  it('tops out at exactly the route floor at every refresh rate, steady or jittery', () => {
    for (const route of ROUTE_ORDER) {
      const floor = fastestClimbSeconds(route)
      const times: number[] = []
      for (const fps of [...REFRESH_RATES, 1000]) {
        for (const nextFrame of [steadyFrames(fps), jitteryFrames(fps, fps)]) {
          const { state, event } = climb(route, nextFrame, quickest)
          expect(event).toBe('topped')
          expect(state.slips).toBe(0)
          times.push(state.movedAt)
        }
      }
      for (const time of times) {
        expect(time).toBeCloseTo(floor, 9)
      }
    }
    expect(fastestClimbSeconds('green')).toBeCloseTo(7 * MOVE_SECONDS, 12)
    expect(fastestClimbSeconds('blue')).toBeCloseTo(5 * MOVE_SECONDS, 12)
    expect(fastestClimbSeconds('red')).toBeCloseTo(4 * MOVE_SECONDS, 12)
  })

  it('credits an on-time press at the moment its move became allowed, and never earlier', () => {
    const state = startClimb('green')
    // The first move is allowed from the start; at 60 Hz the second becomes allowed 0.22 s in, during the 14th frame
    // (0.2167–0.2333 s). Presses before that are ignored.
    expect(stepClimb(state, 1 / 60, quickest(state))).toBe('moved')
    expect(state.movedAt).toBe(0)
    for (let frame = 2; frame <= 13; frame++) {
      expect(stepClimb(state, 1 / 60, quickest(state))).toBeNull()
    }
    expect(stepClimb(state, 1 / 60, quickest(state))).toBe('moved')
    expect(state.movedAt).toBeCloseTo(MOVE_SECONDS, 12)
    expect(state.elapsed).toBeCloseTo(14 / 60, 12)
  })

  it('times a late press from its own frame, so waiting at a hold is never saved up for later moves', () => {
    const state = startClimb('green')
    expect(stepClimb(state, 0.05, quickest(state))).toBe('moved')
    // Rest at the hold for a second and a half, then hammer the right hands.
    for (let frame = 0; frame < 90; frame++) {
      stepClimb(state, 1 / 60, null)
    }
    const restedUntil = state.elapsed
    const moveTimes: number[] = []
    while (state.hold < ROUTES.green.holds.length - 1) {
      const event = stepClimb(state, 1 / 60, quickest(state))
      if (event === 'moved' || event === 'topped') {
        moveTimes.push(state.movedAt)
      }
    }
    // The first move after the rest counts from the frame it was pressed in, not from when it became allowed.
    expect(moveTimes[0]).toBeCloseTo(restedUntil + 1 / 60, 12)
    for (let index = 1; index < moveTimes.length; index++) {
      expect(moveTimes[index]! - moveTimes[index - 1]!).toBeGreaterThanOrEqual(MOVE_SECONDS - EPSILON)
    }
  })

  it('keeps every move at least MOVE_SECONDS apart under any frame times and presses (fuzz)', () => {
    const random = seededRandom(7)
    const hands: (Hand | null)[] = ['left', 'right', null]
    for (let trial = 0; trial < 400; trial++) {
      const route = ROUTE_ORDER[trial % ROUTE_ORDER.length]!
      // Raw frame times as a misbehaving clock might report them, through the same clamp GameLoop uses.
      const rawFrames = [() => -random() * 0.05, () => Number.NaN, () => 0, () => random() * 0.15, () => 1 / 240]
      const nextFrame = () => clampFrameDelta(rawFrames[Math.floor(random() * rawFrames.length)]!())
      const press = (state: ClimbState) => (random() < 0.6 ? quickest(state) : hands[Math.floor(random() * hands.length)]!)
      const { state, event, moveTimes } = climb(route, nextFrame, press)
      let previous = -MOVE_SECONDS
      for (const time of moveTimes) {
        expect(time - previous).toBeGreaterThanOrEqual(MOVE_SECONDS - EPSILON)
        previous = time
      }
      expect(state.movedAt).toBeLessThanOrEqual(state.elapsed + EPSILON)
      expect(moveProgress(state)).toBeGreaterThanOrEqual(0)
      expect(moveProgress(state)).toBeLessThanOrEqual(1)
      if (event === 'topped') {
        expect(state.movedAt).toBeGreaterThanOrEqual(fastestClimbSeconds(route) - EPSILON)
      }
    }
  })

  it('records an honest climber within a frame of each real press, at any refresh rate', () => {
    const random = seededRandom(11)
    // The same visitor, pressing 120–300 ms after each hold lights up (when its move is allowed), on three screens.
    const reactions = Array.from({ length: ROUTES.green.holds.length - 1 }, () => 0.12 + random() * 0.18)
    const realTime = reactions.slice(1).reduce((total, reaction) => total + MOVE_SECONDS + reaction, reactions[0]!)
    for (const fps of [60, 144, 240]) {
      const state = startClimb('green')
      let pressAt = reactions[0]!
      let event: ClimbEvent = null
      while (event !== 'topped') {
        // A press is seen in the first frame that ends after it.
        const pressed = state.elapsed + 1 / fps >= pressAt ? handForMove('green', state.hold) : null
        event = stepClimb(state, 1 / fps, pressed)
        if (event === 'moved') {
          pressAt = state.movedAt + MOVE_SECONDS + reactions[state.hold]!
        }
      }
      expect(state.movedAt).toBeGreaterThanOrEqual(realTime - EPSILON)
      expect(state.movedAt).toBeLessThan(realTime + reactions.length / fps)
      expect(state.movedAt).toBeLessThanOrEqual(state.elapsed)
    }
  })

  it('ignores presses during a move, slips on the wrong hand, and stops at the top hold', () => {
    const state = startClimb('green')
    let frames = 0
    // The needed hand on every frame at 1000 Hz: one move per MOVE_SECONDS, no slips.
    while (stepClimb(state, 0.001, handForMove('green', state.hold) ?? 'left') !== 'topped') {
      frames += 1
    }
    expect(state.slips).toBe(0)
    expect(state.elapsed).toBeGreaterThanOrEqual(7 * MOVE_SECONDS - EPSILON)
    expect(frames).toBeGreaterThan(1500)
    expect(handForMove('green', state.hold)).toBeNull()
    expect(stepClimb(state, 0.5, 'left')).toBeNull()
    expect(state.hold).toBe(ROUTES.green.holds.length - 1)

    const slipping = startClimb('blue')
    const wrongHand = handForMove('blue', 0) === 'left' ? 'right' : 'left'
    expect(stepClimb(slipping, 1 / 60, wrongHand)).toBe('slipped')
    expect(slipping.stamina).toBeCloseTo(100 - ROUTES.blue.slipCost - ROUTES.blue.drainPerSecond / 60, 9)
    expect(slipping.hold).toBe(0)
  })
})
