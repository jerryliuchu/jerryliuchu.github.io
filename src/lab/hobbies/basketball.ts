import { HOBBY_PLACES } from '../placements'
import { WINGS, CORRIDOR } from '../layout'

/**
 * Basketball physics, in the Training Facility's own frame (where the court is axis-aligned): a ball under gravity
 * that bounces off the floor, the walls, the backboard and the rim, and counts as made when it drops through the hoop.
 */
export const BALL_RADIUS = 0.12
const GRAVITY = 9.8
const RIM_TUBE = 0.02
const SUBSTEPS = 4

export interface Ball {
  position: [number, number, number]
  velocity: [number, number, number]
  age: number
  made: boolean
  touchedFloor: boolean
}

export type BallEvent = 'bounce' | 'rim' | 'board' | 'made'

const { rim, rimRadius, board } = {
  rim: HOBBY_PLACES.hoop.rim,
  rimRadius: HOBBY_PLACES.hoop.rimRadius,
  board: HOBBY_PLACES.hoop.board,
}
const BOARD_HALF: [number, number, number] = [0.9, 0.525, 0.03]
const ROOM = {
  minX: -WINGS.hobbies.width / 2,
  maxX: WINGS.hobbies.width / 2,
  minZ: -(CORRIDOR.end + WINGS.hobbies.depth),
  maxZ: -CORRIDOR.end,
  ceiling: WINGS.hobbies.height,
}

/** Shot speed from how long the shot was charged (0…1). */
export function shotSpeed(charge: number): number {
  return 5.5 + Math.max(0, Math.min(1, charge)) * 6.5
}

/**
 * Starts a shot from `from` along `direction` (unit vector, both in the wing frame). A gentle aim assist pulls shots
 * that would come down within half a meter of the hoop toward its center, so near-misses feel fair.
 */
export function launchBall(from: [number, number, number], direction: [number, number, number], charge: number): Ball {
  // Shoot with an arc: tilt the aim upward a little.
  const lifted: [number, number, number] = [direction[0], direction[1] + 0.35, direction[2]]
  const length = Math.hypot(...lifted)
  const speed = shotSpeed(charge)
  const velocity: [number, number, number] = [(lifted[0] / length) * speed, (lifted[1] / length) * speed, (lifted[2] / length) * speed]
  const descendTime = timeToDescendTo(from[1], velocity[1], rim[1])
  if (descendTime !== null) {
    const errorX = rim[0] - (from[0] + velocity[0] * descendTime)
    const errorZ = rim[2] - (from[2] + velocity[2] * descendTime)
    if (Math.hypot(errorX, errorZ) < 0.5) {
      velocity[0] += (errorX / descendTime) * 0.75
      velocity[2] += (errorZ / descendTime) * 0.75
    }
  }
  return { position: [...from], velocity, age: 0, made: false, touchedFloor: false }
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
    const [px, py, pz] = ball.position
    ball.velocity[1] -= GRAVITY * dt
    const next: [number, number, number] = [px + ball.velocity[0] * dt, py + ball.velocity[1] * dt, pz + ball.velocity[2] * dt]
    ball.position = next

    // Through the hoop: crossing the rim's plane going down, inside the ring.
    if (!ball.made && py > rim[1] && next[1] <= rim[1] && Math.hypot(next[0] - rim[0], next[2] - rim[2]) < rimRadius - BALL_RADIUS * 0.35) {
      ball.made = true
      events.push('made')
    }
    collideRoom(ball, events)
    collideBoard(ball, events)
    collideRim(ball, events)
  }
  ball.age += delta
}

function collideRoom(ball: Ball, events: BallEvent[]): void {
  const p = ball.position
  const v = ball.velocity
  if (p[1] < BALL_RADIUS) {
    p[1] = BALL_RADIUS
    if (v[1] < -1) {
      events.push('bounce')
    }
    v[1] = -v[1] * 0.62
    v[0] *= 0.85
    v[2] *= 0.85
    ball.touchedFloor = true
  }
  if (p[1] > ROOM.ceiling - BALL_RADIUS) {
    p[1] = ROOM.ceiling - BALL_RADIUS
    v[1] = -Math.abs(v[1]) * 0.5
  }
  for (const [axis, min, max] of [
    [0, ROOM.minX, ROOM.maxX],
    [2, ROOM.minZ, ROOM.maxZ],
  ] as const) {
    if (p[axis] < min + BALL_RADIUS) {
      p[axis] = min + BALL_RADIUS
      v[axis] = Math.abs(v[axis]) * 0.6
    } else if (p[axis] > max - BALL_RADIUS) {
      p[axis] = max - BALL_RADIUS
      v[axis] = -Math.abs(v[axis]) * 0.6
    }
  }
}

function collideBoard(ball: Ball, events: BallEvent[]): void {
  const p = ball.position
  const closest = [0, 1, 2].map((axis) => Math.max(board[axis]! - BOARD_HALF[axis]!, Math.min(board[axis]! + BOARD_HALF[axis]!, p[axis]!)))
  const offset = [p[0] - closest[0]!, p[1] - closest[1]!, p[2] - closest[2]!]
  const distance = Math.hypot(...offset)
  if (distance >= BALL_RADIUS || distance < 1e-6) {
    return
  }
  const normal = offset.map((component) => component / distance) as [number, number, number]
  bounceOff(ball, normal, BALL_RADIUS - distance, 0.55)
  events.push('board')
}

function collideRim(ball: Ball, events: BallEvent[]): void {
  const p = ball.position
  const dx = p[0] - rim[0]
  const dz = p[2] - rim[2]
  const horizontal = Math.hypot(dx, dz)
  if (horizontal < 1e-6) {
    return
  }
  // The nearest point on the rim's circle, then treat the rim as a thin tube around it.
  const nearest: [number, number, number] = [rim[0] + (dx / horizontal) * rimRadius, rim[1], rim[2] + (dz / horizontal) * rimRadius]
  const offset: [number, number, number] = [p[0] - nearest[0], p[1] - nearest[1], p[2] - nearest[2]]
  const distance = Math.hypot(...offset)
  const reach = BALL_RADIUS + RIM_TUBE
  if (distance >= reach || distance < 1e-6) {
    return
  }
  bounceOff(ball, [offset[0] / distance, offset[1] / distance, offset[2] / distance], reach - distance, 0.5)
  events.push('rim')
}

function bounceOff(ball: Ball, normal: [number, number, number], depth: number, restitution: number): void {
  const p = ball.position
  const v = ball.velocity
  p[0] += normal[0] * depth
  p[1] += normal[1] * depth
  p[2] += normal[2] * depth
  const into = v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2]
  if (into < 0) {
    const impulse = -(1 + restitution) * into
    v[0] += normal[0] * impulse
    v[1] += normal[1] * impulse
    v[2] += normal[2] * impulse
  }
}
