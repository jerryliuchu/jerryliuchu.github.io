import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import {
  aimShot,
  aimShotFromWorld,
  BACK_WALL_Z,
  BALL_RADIUS,
  distanceFromRim,
  launchBall,
  launchPoint,
  stepBall,
  type Ball,
  type BallEvent,
} from '../../src/lab/hobbies/basketball'
import { REST_SECONDS } from '../../src/lab/hobbies/basketballGame'
import { toLocal, toWorld, wingFrame, type Vec3Tuple } from '../../src/lab/layout'
import { DEFAULT_TUNING } from '../../src/lab/physics/playerController'
import { HOBBY_PLACES } from '../../src/lab/placements'
import { FRAME_RATES, FREE_THROW_FEET, jitter, launchAtSpeed, lookingAt, PITCH_LIMIT, RIM, seededRandom, stanceAim, type Stance } from './support/basketball-shooter'

/** The ball's physics (src/lab/hobbies/basketball.ts): where a shot leaves the hand, and what the ball notes on the way. */

const BOARD = HOBBY_PLACES.hoop.board
const BOARD_SIZE = HOBBY_PLACES.hoop.boardSize
const BOARD_BACK_Z = BOARD[2] - BOARD_SIZE[2] / 2
/** Walking into the wall behind the hoop stops the player's feet here (the wall, plus the capsule's radius). */
const AGAINST_BACK_WALL_Z = BACK_WALL_Z + DEFAULT_TUNING.radius

interface Flight {
  ball: Ball
  events: BallEvent[]
  /** The longest the ball rested (lodged, or sitting on the board) before it dropped through the ring, if it did. */
  restingBeforeThrough: number
}

/** Plays a ball until it touches the floor or `seconds` pass, the way the game steps it each frame. */
function fly(ball: Ball, fps: number, seconds = 4): Flight {
  const events: BallEvent[] = []
  let restingBeforeThrough = 0
  while (ball.age < seconds && !ball.touchedFloor) {
    stepBall(ball, 1 / fps, events)
    if (!ball.droppedThrough) {
      restingBeforeThrough = Math.max(restingBeforeThrough, ball.restingSeconds)
    }
  }
  return { ball, events, restingBeforeThrough }
}

/** A shot released at `speed` m/s: the scenarios below name the speed their ball physics needs. */
function shoot(stance: Stance, speed: number, fps = 60, seconds = 4): Flight {
  return fly(launchAtSpeed(stanceAim(stance), speed), fps, seconds)
}

describe('aimShot', () => {
  it('lines a shot up exactly as a three.js camera with the same position and YXZ rotation would (as the lab draws it)', () => {
    const random = seededRandom(1)
    const camera = new PerspectiveCamera()
    camera.rotation.order = 'YXZ'
    const forward = new Vector3()
    const hand = new Vector3()
    for (let index = 0; index < 500; index++) {
      // The wing frame of the Training Facility is turned, so compare in a plain, unturned frame.
      const eye: Vec3Tuple = [jitter(random, 10), 1 + random() * 3, -30 - random() * 15]
      const yaw = jitter(random, Math.PI)
      const pitch = jitter(random, PITCH_LIMIT)
      camera.position.set(...eye)
      camera.rotation.set(pitch, yaw, 0)
      camera.updateMatrixWorld(true)
      camera.getWorldDirection(forward)
      hand.set(0, -0.15, -0.45).applyQuaternion(camera.quaternion).add(camera.position)
      const aim = aimShot(eye, yaw, pitch)
      expect(aim.direction[0]).toBeCloseTo(forward.x, 9)
      expect(aim.direction[1]).toBeCloseTo(forward.y, 9)
      expect(aim.direction[2]).toBeCloseTo(forward.z, 9)
      expect(aim.hand[0]).toBeCloseTo(hand.x, 9)
      expect(aim.hand[1]).toBeCloseTo(hand.y, 9)
      expect(aim.hand[2]).toBeCloseTo(hand.z, 9)
    }
  })

  it('from world coordinates and the game loop camera angles, gives the same shot in the Training Facility frame', () => {
    const frame = wingFrame('hobbies')
    const random = seededRandom(2)
    const camera = new PerspectiveCamera()
    camera.rotation.order = 'YXZ'
    const forward = new Vector3()
    const hand = new Vector3()
    for (let index = 0; index < 200; index++) {
      const eye = toWorld(frame, [RIM[0] + jitter(random, 6), 1 + random() * 3, RIM[2] + random() * 15])
      const yaw = jitter(random, Math.PI)
      const pitch = jitter(random, PITCH_LIMIT)
      camera.position.set(...eye)
      camera.rotation.set(pitch, yaw, 0)
      camera.updateMatrixWorld(true)
      camera.getWorldDirection(forward)
      hand.set(0, -0.15, -0.45).applyQuaternion(camera.quaternion).add(camera.position)
      const aim = aimShotFromWorld(eye, yaw, pitch)
      const expectedHand = toLocal(frame, [hand.x, hand.y, hand.z])
      const expectedDirection = toLocal({ origin: [0, 0, 0], yaw: frame.yaw }, [forward.x, forward.y, forward.z])
      for (let axis = 0; axis < 3; axis++) {
        expect(aim.hand[axis]).toBeCloseTo(expectedHand[axis]!, 9)
        expect(aim.direction[axis]).toBeCloseTo(expectedDirection[axis]!, 9)
      }
    }
  })
})

describe('launchPoint', () => {
  it('releases the ball at the hand in the open court', () => {
    const aim = stanceAim(lookingAt(FREE_THROW_FEET, RIM))
    expect(launchPoint(aim.eye, aim.hand)).toEqual(aim.hand)
  })

  it('never releases the ball beyond a wall: a hand pushed into the back wall is pulled back to where the ball fits', () => {
    // Facing the wall behind the hoop from beside the board, looking straight ahead: the hand point is past the wall.
    const eye: Vec3Tuple = [RIM[0] + 2, DEFAULT_TUNING.eyeHeight, BACK_WALL_Z + 0.36]
    const aim = aimShot(eye, 0, 0)
    expect(aim.hand[2]).toBeLessThan(BACK_WALL_Z + BALL_RADIUS)
    const from = launchPoint(aim.eye, aim.hand)
    expect(from[2]).toBeCloseTo(BACK_WALL_Z + BALL_RADIUS, 9)
    // Pulled straight back toward the eye.
    expect(from[0]).toBeCloseTo(eye[0], 9)
  })

  it('never releases the ball inside the backboard: jumping under the board and looking up stops it below the board', () => {
    // Mid-jump under the board, facing the wall, looking straight up: the way from the eye to the hand point goes up
    // through the board.
    const boardBottom = BOARD[1] - BOARD_SIZE[1] / 2
    const eye: Vec3Tuple = [BOARD[0], boardBottom - 0.3, BOARD[2]]
    const aim = aimShot(eye, 0, PITCH_LIMIT)
    expect(aim.hand[1]).toBeGreaterThan(boardBottom)
    const from = launchPoint(aim.eye, aim.hand)
    expect(from[1]).toBeCloseTo(boardBottom - BALL_RADIUS, 9)
    expect(launchBall(aim, 0).position).toEqual(from)
  })
})

describe('what a ball notes about its path', () => {
  it('a free throw that goes in came down from above, in front of the board', () => {
    const { ball } = shoot({ ...lookingAt(FREE_THROW_FEET, RIM), pitch: 0.8 }, 8.14)
    expect(ball.droppedThrough).toBe(true)
    expect(ball.roseThroughRing).toBe(false)
    expect(ball.wentBehindBoard).toBe(false)
    expect(ball.touchedBackWall).toBe(false)
  })

  it('back to the board against the wall, looking straight up: the ball starts behind the board and banks off the wall', () => {
    const stance: Stance = { feet: [RIM[0], 0, AGAINST_BACK_WALL_Z], yaw: 0, pitch: PITCH_LIMIT }
    const aim = stanceAim(stance)
    expect(launchPoint(aim.eye, aim.hand)[2]).toBeLessThan(BOARD_BACK_Z)
    const { ball } = shoot(stance, 8.75)
    // Under the old rules this dropped in every time; the ball's notes are what rule it out.
    expect(ball.droppedThrough).toBe(true)
    expect(ball.wentBehindBoard).toBe(true)
    expect(ball.touchedBackWall).toBe(true)
  })

  it('under the rim, looking straight up: a tapped ball goes up through the ring before it drops back through', () => {
    const { ball } = shoot({ feet: [RIM[0] - 0.3, 0, RIM[2]], yaw: -Math.PI / 2, pitch: PITCH_LIMIT }, 5.5)
    expect(ball.droppedThrough).toBe(true)
    expect(ball.roseThroughRing).toBe(true)
  })

  it('a release at the top of a jump under the rim, with the hand already above the ring, still counts as rising through it', () => {
    const jumpApex = DEFAULT_TUNING.jumpSpeed ** 2 / (2 * DEFAULT_TUNING.gravity)
    const stance: Stance = { feet: [RIM[0] - 0.2, jumpApex, RIM[2]], yaw: -Math.PI / 2, pitch: PITCH_LIMIT }
    const aim = stanceAim(stance)
    expect(aim.eye[1]).toBeLessThan(RIM[1])
    expect(aim.hand[1]).toBeGreaterThan(RIM[1])
    expect(launchBall(aim, 0).roseThroughRing).toBe(true)
  })
})

describe('a ball coming to rest', () => {
  it('a free throw that wedges between the rim and the board rests there, and its rim sound plays only on real impacts', () => {
    const flight = shoot({ ...lookingAt(FREE_THROW_FEET, RIM), pitch: 0.455 }, 8.75)
    const { ball } = flight
    expect(ball.droppedThrough).toBe(false)
    expect(ball.touchedFloor).toBe(false)
    // Wedged 0.3 m behind the rim's center, a ball's radius in front of the board.
    expect(ball.position[0]).toBeCloseTo(RIM[0], 2)
    expect(ball.position[1]).toBeCloseTo(3.176, 2)
    expect(ball.position[2]).toBeCloseTo(BOARD[2] + BOARD_SIZE[2] / 2 + BALL_RADIUS, 2)
    expect(ball.restingSeconds).toBeGreaterThan(2)
    // It touches the rim on every substep while wedged (over 500 times), but only the first few impacts are audible.
    expect(flight.events.filter((event) => event === 'rim').length).toBeLessThanOrEqual(5)
  })

  it('a steep shot from 1 m that lands on top of the backboard rests there', () => {
    const feet: Vec3Tuple = [RIM[0], 0, RIM[2] + 1]
    const { ball } = shoot({ ...lookingAt(feet, RIM), pitch: 1.385 }, 7.45)
    expect(ball.droppedThrough).toBe(false)
    // The longest rest, before it slid off the back of the board.
    let longestRest = 0
    const again = launchAtSpeed(stanceAim({ ...lookingAt(feet, RIM), pitch: 1.385 }), 7.45)
    while (again.age < 4 && !again.touchedFloor) {
      stepBall(again, 1 / 60, [])
      longestRest = Math.max(longestRest, again.restingSeconds)
    }
    expect(longestRest).toBeGreaterThan(REST_SECONDS * 2)
  })

  it('a ball that rolls on the rim and drops in is never resting, at any frame rate', { timeout: 30000 }, () => {
    const random = seededRandom(17)
    let through = 0
    let touchedRimFirst = 0
    let longestRestBeforeThrough = 0
    for (let index = 0; index < 6000; index++) {
      const distance = 3 + random() * 4
      const angle = jitter(random, 1.3)
      const feet: Vec3Tuple = [RIM[0] + Math.sin(angle) * distance, 0, RIM[2] + Math.cos(angle) * distance]
      const base = lookingAt(feet, RIM)
      const stance: Stance = { feet, yaw: base.yaw + jitter(random, 0.06), pitch: 0.3 + random() * 1.15 }
      // Every release speed a shot can have, from an uncharged set shot to a full jump shot.
      const flight = shoot(stance, 5 + random() * 4.2, [...FRAME_RATES, 240][index % 5]!)
      if (flight.ball.droppedThrough) {
        through += 1
        touchedRimFirst += flight.events[0] === 'rim' ? 1 : 0
        longestRestBeforeThrough = Math.max(longestRestBeforeThrough, flight.restingBeforeThrough)
      }
    }
    console.info('test.basketball.rimRolls', { through, touchedRimFirst, longestRestBeforeThrough })
    expect(through).toBeGreaterThan(300)
    expect(touchedRimFirst).toBeGreaterThan(30)
    expect(longestRestBeforeThrough).toBe(0)
  })

  it('measures distance from the rim along the floor', () => {
    expect(distanceFromRim([RIM[0] + 3, 10, RIM[2] - 4])).toBeCloseTo(5, 9)
  })
})
