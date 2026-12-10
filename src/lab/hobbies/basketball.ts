import { HOBBY_PLACES } from '../placements'
import { WINGS, CORRIDOR, toLocal, wingFrame, type Vec3Tuple } from '../layout'

/**
 * Basketball physics, in the Training Facility's own frame (where the court is axis-aligned): a ball under gravity
 * that bounces off the floor, the walls, the backboard and the rim. The ball also keeps note of where it has been (up
 * through the ring, behind the board, held up by the rim), which the game (basketballGame.ts) needs to judge a shot.
 */
export const BALL_RADIUS = 0.12
const GRAVITY = 9.8
const RIM_TUBE = 0.02
const SUBSTEPS = 4
/** How much of its speed into the backboard a ball keeps when it bounces off. */
const BOARD_RESTITUTION = 0.55
/** Impacts slower than this are silent: a ball resting on the rim touches it on every substep. */
const AUDIBLE_IMPACT_SPEED = 1
/** A contact whose normal points at least this far up holds the ball up, rather than just deflecting it. */
const SUPPORT_NORMAL_Y = 0.5
/**
 * A ball held up while moving slower than this is resting (lodged, or sitting on the board). A ball rolling on the
 * rim before it drops in moves several times faster (basketball-shots.test.ts measures it).
 */
const RESTING_SPEED = 0.25
/** Where the ball leaves the hand: this far along the view from the eye, and this far below it. */
const HAND_FORWARD = 0.45
const HAND_DROP = 0.15

export interface Ball {
  position: Vec3Tuple
  velocity: Vec3Tuple
  age: number
  /** It has dropped down through the ring; whether that counts as a basket is the game's call. */
  droppedThrough: boolean
  touchedFloor: boolean
  /** It went up through the ring's opening from below, as a ball thrown from under the hoop does. */
  roseThroughRing: boolean
  /** It has been behind the backboard (past its back face), where the hoop is only reachable off the wall. */
  wentBehindBoard: boolean
  touchedBackWall: boolean
  /** How long the rim or the board has held the ball up, barely moving, without a break, in seconds. */
  restingSeconds: number
}

/** 'through' is the ball dropping down through the ring; the others are impacts hard enough to hear. */
export type BallEvent = 'bounce' | 'rim' | 'board' | 'through'

/** A shot as the shooter lines it up, in the wing frame. */
export interface ShotAim {
  eye: Vec3Tuple
  /** The point in front of the eye that the ball leaves from, unless something is in the way (see launchPoint). */
  hand: Vec3Tuple
  /** Unit vector along the view. */
  direction: Vec3Tuple
}

const COURT_FRAME = wingFrame('hobbies')
const { rim, rimRadius, board, boardSize } = HOBBY_PLACES.hoop
const BOARD_HALF: Vec3Tuple = [boardSize[0] / 2, boardSize[1] / 2, boardSize[2] / 2]
const BOARD_BACK_Z = board[2] - BOARD_HALF[2]
/** A ball dropping through the rim's plane this close to the center clears the tube and goes in. */
const MADE_RADIUS = rimRadius - BALL_RADIUS * 0.35
/** A ball rising through the rim's plane this close to the center overlaps the ring's opening on its way up. */
const RING_OPENING_REACH = rimRadius + BALL_RADIUS
const ROOM = {
  minX: -WINGS.hobbies.width / 2,
  maxX: WINGS.hobbies.width / 2,
  minZ: -(CORRIDOR.end + WINGS.hobbies.depth),
  maxZ: -CORRIDOR.end,
  ceiling: WINGS.hobbies.height,
}
/** The wall behind the hoop. */
export const BACK_WALL_Z = ROOM.minZ
/** The box the ball's center stays inside: the room, less the ball's radius on every side. */
const BALL_SPACE_MIN: Vec3Tuple = [ROOM.minX + BALL_RADIUS, BALL_RADIUS, ROOM.minZ + BALL_RADIUS]
const BALL_SPACE_MAX: Vec3Tuple = [ROOM.maxX - BALL_RADIUS, ROOM.ceiling - BALL_RADIUS, ROOM.maxZ - BALL_RADIUS]

/** How far `point` is from the rim's center, measured along the floor. */
export function distanceFromRim(point: Vec3Tuple): number {
  return Math.hypot(point[0] - rim[0], point[2] - rim[2])
}

/**
 * Release speeds of an uncharged and a fully charged set shot (feet on the floor), in m/s. A free throw at an ordinary
 * arc takes about 80-85% of the charge, so it has to be timed: a full charge goes long, and a set shot can't reach the
 * 3-point line at all (basketball-jumpShot.test.ts checks both).
 */
const SLOWEST_SHOT = 3.45
const FASTEST_SHOT = 8.45
/**
 * A jump shot, as in real basketball: released together with the jump, the legs' push adds to the arms' and the shot
 * gets this much more power; released later in the air, the push is spent and the shot has only the arms' power, this
 * much less. So a full set shot falls short of the 3-point line, a late release from the top of a jump does too, and
 * only a well-timed jump shot reaches it (basketball-jumpShot.test.ts measures all three).
 */
export const JUMP_SHOT_EXTRA = 0.18
export const ARMS_ONLY_LOSS = 0.15

/** How the jump changes a shot's power: 1 for a set shot, from 1 − ARMS_ONLY_LOSS (badly timed) to 1 + JUMP_SHOT_EXTRA. */
export function jumpPowerFactor(jump: ShotJump): number {
  if (jump === null) {
    return 1
  }
  return 1 - ARMS_ONLY_LOSS + (ARMS_ONLY_LOSS + JUMP_SHOT_EXTRA) * clampUnit(jump.timing)
}

/**
 * A shot's jump: null for a set shot from the floor, otherwise how well the release was timed with the jump, 0…1
 * (see jumpShotTiming in basketballGame.ts).
 */
export type ShotJump = { timing: number } | null

/** Shot speed from how long the shot was charged (0…1) and the jump it was taken in, if any. */
export function shotSpeed(charge: number, jump: ShotJump = null): number {
  return (SLOWEST_SHOT + clampUnit(charge) * (FASTEST_SHOT - SLOWEST_SHOT)) * jumpPowerFactor(jump)
}

function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value))
}

/**
 * The shot of a shooter whose eye is at `eye`, looking the way a camera with these angles looks (three.js rotation
 * order YXZ): `localYaw` is rotation.y relative to the wing (0 faces −z) and `pitch` is rotation.x (positive is up).
 */
export function aimShot(eye: Vec3Tuple, localYaw: number, pitch: number): ShotAim {
  const sinYaw = Math.sin(localYaw)
  const cosYaw = Math.cos(localYaw)
  const sinPitch = Math.sin(pitch)
  const cosPitch = Math.cos(pitch)
  const direction: Vec3Tuple = [-sinYaw * cosPitch, sinPitch, -cosYaw * cosPitch]
  const up: Vec3Tuple = [sinYaw * sinPitch, cosPitch, cosYaw * sinPitch]
  const hand: Vec3Tuple = [
    eye[0] + direction[0] * HAND_FORWARD - up[0] * HAND_DROP,
    eye[1] + direction[1] * HAND_FORWARD - up[1] * HAND_DROP,
    eye[2] + direction[2] * HAND_FORWARD - up[2] * HAND_DROP,
  ]
  return { eye, hand, direction }
}

/**
 * The shot of a shooter whose eye is at `eye` in world coordinates, looking with the lab camera's world angles
 * (rotation.y and rotation.x), as the game loop sets them.
 */
export function aimShotFromWorld(eye: Vec3Tuple, yaw: number, pitch: number): ShotAim {
  return aimShot(toLocal(COURT_FRAME, eye), yaw - COURT_FRAME.yaw, pitch)
}

/**
 * Where the ball leaves the hand: the hand point, or as far toward it from the eye as the ball fits, so a ball is
 * never released inside the backboard or beyond a wall.
 */
export function launchPoint(eye: Vec3Tuple, hand: Vec3Tuple): Vec3Tuple {
  const reach = Math.max(0, Math.min(fractionInsideRoom(eye, hand), fractionBeforeBoard(eye, hand)))
  return [eye[0] + (hand[0] - eye[0]) * reach, eye[1] + (hand[1] - eye[1]) * reach, eye[2] + (hand[2] - eye[2]) * reach]
}

/** How far along the segment from `from` to `to` (0…1) the ball's center stays inside the room. */
function fractionInsideRoom(from: Vec3Tuple, to: Vec3Tuple): number {
  let fraction = 1
  for (let axis = 0; axis < 3; axis++) {
    const start = from[axis]!
    const end = to[axis]!
    if (end > BALL_SPACE_MAX[axis]!) {
      fraction = Math.min(fraction, (BALL_SPACE_MAX[axis]! - start) / (end - start))
    } else if (end < BALL_SPACE_MIN[axis]!) {
      fraction = Math.min(fraction, (BALL_SPACE_MIN[axis]! - start) / (end - start))
    }
  }
  return fraction
}

/** How far along the segment (0…1) the ball gets before it would touch the backboard; 1 if it never does. */
function fractionBeforeBoard(from: Vec3Tuple, to: Vec3Tuple): number {
  let enter = 0
  let exit = 1
  for (let axis = 0; axis < 3; axis++) {
    const low = board[axis]! - BOARD_HALF[axis]! - BALL_RADIUS
    const high = board[axis]! + BOARD_HALF[axis]! + BALL_RADIUS
    const start = from[axis]!
    const length = to[axis]! - start
    if (Math.abs(length) < 1e-9) {
      if (start < low || start > high) {
        return 1
      }
      continue
    }
    const first = (low - start) / length
    const second = (high - start) / length
    enter = Math.max(enter, Math.min(first, second))
    exit = Math.min(exit, Math.max(first, second))
    if (enter > exit) {
      return 1
    }
  }
  return enter
}

/**
 * Starts a shot along the aim (charge 0…1). A gentle aim assist pulls shots that would come down within half a meter
 * of the hoop toward its center, so near-misses feel fair.
 */
export function launchBall(aim: ShotAim, charge: number, jump: ShotJump = null): Ball {
  const from = launchPoint(aim.eye, aim.hand)
  const { direction } = aim
  // Shoot with an arc: tilt the aim upward a little.
  const lifted: Vec3Tuple = [direction[0], direction[1] + 0.35, direction[2]]
  const length = Math.hypot(...lifted)
  const speed = shotSpeed(charge, jump)
  const velocity: Vec3Tuple = [(lifted[0] / length) * speed, (lifted[1] / length) * speed, (lifted[2] / length) * speed]
  const descendTime = timeToDescendTo(from[1], velocity[1], rim[1])
  if (descendTime !== null) {
    const errorX = rim[0] - (from[0] + velocity[0] * descendTime)
    const errorZ = rim[2] - (from[2] + velocity[2] * descendTime)
    if (Math.hypot(errorX, errorZ) < AIM_ASSIST_RADIUS) {
      velocity[0] += (errorX / descendTime) * AIM_ASSIST_STRENGTH
      velocity[2] += (errorZ / descendTime) * AIM_ASSIST_STRENGTH
    }
  }
  const ball: Ball = {
    position: [...from],
    velocity,
    age: 0,
    droppedThrough: false,
    touchedFloor: false,
    roseThroughRing: false,
    wentBehindBoard: false,
    touchedBackWall: false,
    restingSeconds: 0,
  }
  // The ball rides in the hand from eye height to the launch point, so a release that carries it up through the ring
  // (a jump under the hoop) counts as coming up through it.
  notePath(ball, aim.eye, from)
  return ball
}

/** A shot that would come down this close to the rim's center (m) is nudged this fraction of the way toward it. */
const AIM_ASSIST_RADIUS = 0.5
const AIM_ASSIST_STRENGTH = 0.75

/** How finely a shot's path is traced for the shot guide, and how long the guide follows it at most. */
const PATH_STEP_SECONDS = 1 / 120
const PATH_MAX_SECONDS = 3

/**
 * Where a shot released now would fly, up to its first contact with anything (the floor, a wall, the board or the
 * rim) or through the hoop: the exact path launchBall and stepBall would give it, for the dotted shot guide.
 */
export function predictShotPath(aim: ShotAim, charge: number, jump: ShotJump = null): Vec3Tuple[] {
  const ball = launchBall(aim, charge, jump)
  const path: Vec3Tuple[] = [[...ball.position]]
  const events: BallEvent[] = []
  for (let time = 0; time < PATH_MAX_SECONDS; time += PATH_STEP_SECONDS) {
    const [vx, vy, vz] = ball.velocity
    stepBall(ball, PATH_STEP_SECONDS, events)
    path.push([...ball.position])
    // In free flight only gravity acts, so any other change in velocity is a contact.
    const deflected = Math.abs(ball.velocity[0] - vx) > 1e-9 || Math.abs(ball.velocity[2] - vz) > 1e-9 || ball.velocity[1] > vy
    if (ball.touchedFloor || ball.droppedThrough || deflected) {
      break
    }
  }
  return path
}

/** When a ball thrown upward at `vy` from height `y0` comes back down through height `y` (the later root). */
export function timeToDescendTo(y0: number, vy: number, y: number): number | null {
  // y0 + vy·t − g·t²/2 = y  →  (g/2)t² − vy·t + (y − y0) = 0
  const a = GRAVITY / 2
  const discriminant = vy * vy - 4 * a * (y - y0)
  if (discriminant < 0) {
    return null
  }
  const later = (vy + Math.sqrt(discriminant)) / (2 * a)
  return later > 0 ? later : null
}

export function stepBall(ball: Ball, delta: number, events: BallEvent[]): void {
  const dt = delta / SUBSTEPS
  for (let substep = 0; substep < SUBSTEPS; substep++) {
    const before = ball.position
    const [px, py, pz] = before
    ball.velocity[1] -= GRAVITY * dt
    const next: Vec3Tuple = [px + ball.velocity[0] * dt, py + ball.velocity[1] * dt, pz + ball.velocity[2] * dt]
    ball.position = next

    // Through the hoop: crossing the rim's plane going down, inside the ring.
    if (!ball.droppedThrough && py > rim[1] && next[1] <= rim[1] && distanceFromRim(next) < MADE_RADIUS) {
      ball.droppedThrough = true
      events.push('through')
    }
    collideRoom(ball, events)
    const boardNormal = collideBoard(ball, events)
    const rimNormal = collideRim(ball, events)
    const resting = (holdsUp(boardNormal) || holdsUp(rimNormal)) && Math.hypot(...ball.velocity) < RESTING_SPEED
    ball.restingSeconds = resting ? ball.restingSeconds + dt : 0
    notePath(ball, before, ball.position)
  }
  ball.age += delta
}

/** Notes what the ball's move from `from` to `to` says about its path: up through the ring, or behind the board. */
function notePath(ball: Ball, from: Vec3Tuple, to: Vec3Tuple): void {
  if (from[1] < rim[1] && to[1] >= rim[1]) {
    const t = (rim[1] - from[1]) / (to[1] - from[1])
    const crossing: Vec3Tuple = [from[0] + (to[0] - from[0]) * t, rim[1], from[2] + (to[2] - from[2]) * t]
    if (distanceFromRim(crossing) < RING_OPENING_REACH) {
      ball.roseThroughRing = true
    }
  }
  if (to[2] < BOARD_BACK_Z) {
    ball.wentBehindBoard = true
  }
}

function holdsUp(normal: Vec3Tuple | null): boolean {
  return normal !== null && normal[1] > SUPPORT_NORMAL_Y
}

function collideRoom(ball: Ball, events: BallEvent[]): void {
  const p = ball.position
  const v = ball.velocity
  if (p[1] < BALL_SPACE_MIN[1]) {
    p[1] = BALL_SPACE_MIN[1]
    if (v[1] < -AUDIBLE_IMPACT_SPEED) {
      events.push('bounce')
    }
    v[1] = -v[1] * 0.62
    v[0] *= 0.85
    v[2] *= 0.85
    ball.touchedFloor = true
  }
  if (p[1] > BALL_SPACE_MAX[1]) {
    p[1] = BALL_SPACE_MAX[1]
    v[1] = -Math.abs(v[1]) * 0.5
  }
  for (const axis of [0, 2] as const) {
    if (p[axis] < BALL_SPACE_MIN[axis]) {
      p[axis] = BALL_SPACE_MIN[axis]
      v[axis] = Math.abs(v[axis]) * 0.6
      if (axis === 2) {
        // The wall at the minimum z is BACK_WALL_Z, behind the hoop.
        ball.touchedBackWall = true
      }
    } else if (p[axis] > BALL_SPACE_MAX[axis]) {
      p[axis] = BALL_SPACE_MAX[axis]
      v[axis] = -Math.abs(v[axis]) * 0.6
    }
  }
}

/** Bounces the ball off the backboard if it touches it, and returns the contact normal (null without contact). */
function collideBoard(ball: Ball, events: BallEvent[]): Vec3Tuple | null {
  const p = ball.position
  const closest = [0, 1, 2].map((axis) => Math.max(board[axis]! - BOARD_HALF[axis]!, Math.min(board[axis]! + BOARD_HALF[axis]!, p[axis]!)))
  const offset: Vec3Tuple = [p[0] - closest[0]!, p[1] - closest[1]!, p[2] - closest[2]!]
  const distance = Math.hypot(...offset)
  if (distance >= BALL_RADIUS || distance < 1e-6) {
    return null
  }
  const normal: Vec3Tuple = [offset[0] / distance, offset[1] / distance, offset[2] / distance]
  if (bounceOff(ball, normal, BALL_RADIUS - distance, BOARD_RESTITUTION) >= AUDIBLE_IMPACT_SPEED) {
    events.push('board')
  }
  return normal
}

/** Bounces the ball off the rim if it touches it, and returns the contact normal (null without contact). */
function collideRim(ball: Ball, events: BallEvent[]): Vec3Tuple | null {
  const p = ball.position
  const dx = p[0] - rim[0]
  const dz = p[2] - rim[2]
  const horizontal = Math.hypot(dx, dz)
  if (horizontal < 1e-6) {
    return null
  }
  // The nearest point on the rim's circle, then treat the rim as a thin tube around it.
  const nearest: Vec3Tuple = [rim[0] + (dx / horizontal) * rimRadius, rim[1], rim[2] + (dz / horizontal) * rimRadius]
  const offset: Vec3Tuple = [p[0] - nearest[0], p[1] - nearest[1], p[2] - nearest[2]]
  const distance = Math.hypot(...offset)
  const reach = BALL_RADIUS + RIM_TUBE
  if (distance >= reach || distance < 1e-6) {
    return null
  }
  const normal: Vec3Tuple = [offset[0] / distance, offset[1] / distance, offset[2] / distance]
  if (bounceOff(ball, normal, reach - distance, 0.5) >= AUDIBLE_IMPACT_SPEED) {
    events.push('rim')
  }
  return normal
}

/** Pushes the ball out along `normal` and reflects its velocity; returns the speed it hit at (0 if moving away). */
function bounceOff(ball: Ball, normal: Vec3Tuple, depth: number, restitution: number): number {
  const p = ball.position
  const v = ball.velocity
  p[0] += normal[0] * depth
  p[1] += normal[1] * depth
  p[2] += normal[2] * depth
  const into = v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2]
  if (into >= 0) {
    return 0
  }
  const impulse = -(1 + restitution) * into
  v[0] += normal[0] * impulse
  v[1] += normal[1] * impulse
  v[2] += normal[2] * impulse
  return -into
}
