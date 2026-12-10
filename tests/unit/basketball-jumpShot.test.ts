import { describe, expect, it } from 'vitest'
import { aimShot, launchBall, predictShotPath, shotSpeed, stepBall, type BallEvent, type ShotJump } from '../../src/lab/hobbies/basketball'
import { JUMP_SHOT_PERFECT_SECONDS, JUMP_SHOT_WINDOW_SECONDS, jumpShotTiming, THREE_POINT_DISTANCE } from '../../src/lab/hobbies/basketballGame'
import type { Vec3Tuple } from '../../src/lab/layout'
import { DEFAULT_TUNING } from '../../src/lab/physics/tuning'
import { HOBBY_PLACES } from '../../src/lab/placements'

const RIM = HOBBY_PLACES.hoop.rim
const { eyeHeight, jumpSpeed, gravity } = DEFAULT_TUNING
const JUMP_APEX = jumpSpeed ** 2 / (2 * gravity)
/** Feet height `seconds` into a jump. */
const feetAfter = (seconds: number) => jumpSpeed * seconds - (gravity * seconds * seconds) / 2

/** Directions to stand in around the hoop: straight out, the wings, and toward the corners. */
const ANGLES = [0, 0.5, -0.5, 1.1, -1.1]

/** Whether a shot from `distance` out along `angle`, feet at `feetY`, goes in for some power and aim. */
function canMake(distance: number, angle: number, feetY: number, jump: ShotJump, charges = [0.6, 0.8, 0.9, 1]): boolean {
  const eye: Vec3Tuple = [RIM[0] + Math.sin(angle) * distance, feetY + eyeHeight, RIM[2] + Math.cos(angle) * distance]
  const yaw = Math.atan2(eye[0] - RIM[0], eye[2] - RIM[2])
  for (const charge of charges) {
    for (let pitch = 0; pitch <= 1.25; pitch += 0.01) {
      if (goesIn(aimShot(eye, yaw, pitch), charge, jump)) {
        return true
      }
    }
  }
  return false
}

function goesIn(aim: ReturnType<typeof aimShot>, charge: number, jump: ShotJump): boolean {
  const ball = launchBall(aim, charge, jump)
  const events: BallEvent[] = []
  for (let time = 0; time < 3; time += 1 / 60) {
    stepBall(ball, 1 / 60, events)
    if (events.includes('through')) {
      return !ball.roseThroughRing && !ball.wentBehindBoard && !ball.touchedBackWall && !ball.touchedFloor
    }
    if (ball.touchedFloor) {
      return false
    }
  }
  return false
}

describe('jump shot timing', () => {
  it('gives the whole boost right at take-off, fades it out, and none to a set shot or a late release', () => {
    expect(jumpShotTiming(null)).toBeNull()
    expect(jumpShotTiming(0)).toEqual({ timing: 1 })
    expect(jumpShotTiming(JUMP_SHOT_PERFECT_SECONDS)).toEqual({ timing: 1 })
    expect(jumpShotTiming((JUMP_SHOT_PERFECT_SECONDS + JUMP_SHOT_WINDOW_SECONDS) / 2)?.timing).toBeCloseTo(0.5)
    expect(jumpShotTiming(JUMP_SHOT_WINDOW_SECONDS)).toEqual({ timing: 0 })
    expect(jumpShotTiming(0.3)).toEqual({ timing: 0 })
  })

  it('makes a timed jump shot stronger than a set shot, and a late one weaker', () => {
    expect(shotSpeed(1, { timing: 1 })).toBeGreaterThan(shotSpeed(1))
    expect(shotSpeed(1, { timing: 0 })).toBeLessThan(shotSpeed(1))
  })
})

describe('the 3-point line', () => {
  it('is out of reach of a full-power set shot from anywhere on it', () => {
    for (const angle of ANGLES) {
      expect(canMake(THREE_POINT_DISTANCE, angle, 0, null)).toBe(false)
    }
  }, 60_000)

  it('is out of reach of a release late in a jump, even from its top', () => {
    for (const angle of ANGLES) {
      for (const seconds of [JUMP_SHOT_WINDOW_SECONDS, 0.2, jumpSpeed / gravity]) {
        expect(canMake(THREE_POINT_DISTANCE, angle, feetAfter(seconds), jumpShotTiming(seconds))).toBe(false)
      }
    }
    expect(feetAfter(jumpSpeed / gravity)).toBeCloseTo(JUMP_APEX)
  }, 120_000)

  it('is in reach of a jump shot released with the jump, from the line and well behind it', () => {
    for (const distance of [THREE_POINT_DISTANCE + 0.1, THREE_POINT_DISTANCE + 1, THREE_POINT_DISTANCE + 1.6]) {
      for (const seconds of [0, JUMP_SHOT_PERFECT_SECONDS]) {
        expect(canMake(distance, 0, feetAfter(seconds), jumpShotTiming(seconds)), `${distance} m, released ${seconds} s into the jump`).toBe(true)
      }
    }
  }, 60_000)

  it('leaves set shots plenty of range inside it: from the arc to the free-throw line and beyond', () => {
    const freeThrow = RIM[2] - HOBBY_PLACES.freeThrowZ
    for (const distance of [3.1, 4, -freeThrow, 5.2]) {
      expect(canMake(Math.abs(distance), 0, 0, null, [0, 0.2, 0.4, 0.6, 0.8, 1]), `${distance} m`).toBe(true)
    }
  }, 60_000)
})

describe('free throws', () => {
  const freeThrow = (pitch: number, charge: number) => {
    const feet: Vec3Tuple = [RIM[0], 0, HOBBY_PLACES.freeThrowZ]
    const eye: Vec3Tuple = [feet[0], eyeHeight, feet[2]]
    return goesIn(aimShot(eye, 0, pitch), charge, null)
  }
  const ARCS = [0.75, 0.8]

  it('go in at about 80-85% of the charge at an ordinary arc, with a little room either side', () => {
    for (const pitch of ARCS) {
      for (const charge of [0.8, 0.82, 0.84]) {
        expect(freeThrow(pitch, charge), `pitch ${pitch}, ${charge * 100}%`).toBe(true)
      }
    }
  })

  it('need timing: a full charge goes long, and a short hold falls short', () => {
    for (const pitch of ARCS) {
      for (const charge of [0.98, 1, 0.6, 0.7]) {
        expect(freeThrow(pitch, charge), `pitch ${pitch}, ${charge * 100}%`).toBe(false)
      }
    }
  })
})

describe('the shot guide', () => {
  it('traces exactly the path a shot released now flies, up to its first contact', () => {
    const aim = aimShot([RIM[0], eyeHeight, RIM[2] + 5], 0, 0.6)
    const path = predictShotPath(aim, 0.7)
    const ball = launchBall(aim, 0.7)
    const events: BallEvent[] = []
    for (const point of path.slice(1, 40)) {
      stepBall(ball, 1 / 120, events)
      expect(ball.position[0]).toBeCloseTo(point[0], 9)
      expect(ball.position[1]).toBeCloseTo(point[1], 9)
      expect(ball.position[2]).toBeCloseTo(point[2], 9)
    }
    // It ends at the rim, the board or through the hoop, not somewhere past them.
    const end = path.at(-1)!
    expect(Math.hypot(end[0] - RIM[0], end[2] - RIM[2])).toBeLessThan(1.2)
  })

  it('reaches farther for a timed jump shot than for the same shot without the jump', () => {
    // Far enough out that both come down on the floor short of the hoop.
    const start = RIM[2] + 14
    const aim = aimShot([RIM[0], eyeHeight, start], 0, 0.4)
    const reach = (jump: ShotJump) => start - predictShotPath(aim, 1, jump).at(-1)![2]
    expect(reach({ timing: 1 })).toBeGreaterThan(reach(null) + 1)
    expect(reach({ timing: 0 })).toBeLessThan(reach(null))
  })
})
