import { vi } from 'vitest'
import { aimShot, launchBall, shotSpeed, type Ball, type ShotAim, type ShotJump } from '../../../src/lab/hobbies/basketball'
import { BasketballGame, FULL_CHARGE_SECONDS, type BasketballEvent, type BasketballFrame, type MissReason } from '../../../src/lab/hobbies/basketballGame'
import type { Vec3Tuple } from '../../../src/lab/layout'
import { DEFAULT_TUNING } from '../../../src/lab/physics/playerController'
import { HOBBY_PLACES } from '../../../src/lab/placements'

/**
 * Scripted shooters for the basketball tests. They drive the real BasketballGame frame by frame, the way
 * BasketballSystem does in the lab, with the shot lined up from the player's feet and look angles (wing frame).
 */

export const RIM = HOBBY_PLACES.hoop.rim
export const FREE_THROW_FEET: Vec3Tuple = [RIM[0], 0, HOBBY_PLACES.freeThrowZ]
/** GameLoop clamps the look pitch to this, so a visitor looking all the way up or down repeats it exactly. */
export { PITCH_LIMIT } from '../../../src/lab/runtime'
export const FRAME_RATES = [30, 60, 120, 144] as const

/** Where a visitor stands (feet, wing frame) and looks (local yaw: 0 faces −z, toward the hoop; pitch: up is +). */
export interface Stance {
  feet: Vec3Tuple
  yaw: number
  pitch: number
}

export function stanceAim(stance: Stance): ShotAim {
  const [x, y, z] = stance.feet
  return aimShot([x, y + DEFAULT_TUNING.eyeHeight, z], stance.yaw, stance.pitch)
}

/** The stance at `feet` that looks from the eye straight at `target`. */
export function lookingAt(feet: Vec3Tuple, target: Vec3Tuple): Stance {
  const dx = target[0] - feet[0]
  const dz = target[2] - feet[2]
  const dy = target[1] - (feet[1] + DEFAULT_TUNING.eyeHeight)
  return { feet, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }
}

/** A frame of a visitor holding a ball in the Training Facility; `overrides` change any part of it. */
export function courtFrame(stance: Stance, overrides: Partial<BasketballFrame> = {}): BasketballFrame {
  return {
    delta: 1 / 60,
    holding: true,
    inWing: true,
    paused: false,
    useHeld: false,
    progressEpoch: 0,
    tampered: false,
    aim: () => stanceAim(stance),
    // A shooter standing on the floor, unless a test times a jump shot.
    secondsSinceJump: () => null,
    ...overrides,
  }
}

export type ShotOutcome = 'made' | MissReason

export interface JudgedShot {
  outcome: ShotOutcome | null
  /** Seconds from the release to the judgment. */
  judgedAfter: number
  events: BasketballEvent[]
}

/**
 * One shot on a fresh game: hold "use" for `holdSeconds`, let go, and play on until the shot is judged (or
 * `maxSeconds` pass). `frameSeconds` gives each frame's duration, for jittery frame rates.
 */
export function shootOnce(stance: Stance, holdSeconds: number, frameSeconds: () => number, maxSeconds = 6): JudgedShot {
  // However short, a press holds for at least one frame.
  return playShot(new BasketballGame(), stance, Math.max(holdSeconds, Number.MIN_VALUE), frameSeconds, maxSeconds)
}

/**
 * The power that releases a shot at `speed` m/s: a set shot up to full charge, and a perfectly timed jump shot above
 * that. Ball-physics scenarios (a wedged ball, a bank off the wall) name the release speed they need with it, so they
 * stay put when the power curve is tuned.
 */
export function powerForSpeed(speed: number): { charge: number; jump: ShotJump } {
  const slowest = shotSpeed(0)
  const fastest = shotSpeed(1)
  if (speed >= slowest && speed <= fastest) {
    return { charge: (speed - slowest) / (fastest - slowest), jump: null }
  }
  const jumpShot = { timing: 1 }
  const charge = (speed / (shotSpeed(1, jumpShot) / fastest) - slowest) / (fastest - slowest)
  if (!(charge >= 0 && charge <= 1)) {
    throw new Error(`no shot is released at ${speed} m/s`)
  }
  return { charge, jump: jumpShot }
}

/** A ball launched along `aim` at `speed` m/s (see powerForSpeed). */
export function launchAtSpeed(aim: ShotAim, speed: number): Ball {
  const { charge, jump } = powerForSpeed(speed)
  return launchBall(aim, charge, jump)
}

/** One shot through the game released at `speed` m/s (a jump shot above a full set shot), then as shootOnce. */
export function shootAtSpeed(stance: Stance, speed: number, frameSeconds: () => number, maxSeconds = 6): JudgedShot {
  const { charge, jump } = powerForSpeed(speed)
  const game = new BasketballGame()
  const events = game.update(courtFrame(stance, { delta: charge * FULL_CHARGE_SECONDS, useHeld: true }))
  // Let go on take-off for a jump shot.
  events.push(...game.update(courtFrame(stance, { secondsSinceJump: () => (jump === null ? null : 0) })))
  return playShot(game, stance, 0, frameSeconds, maxSeconds, events)
}

/** One shot at exactly `charge` (0…1): a single held frame as long as that charge takes, then as shootOnce. */
export function shootAtCharge(stance: Stance, charge: number, frameSeconds: () => number, maxSeconds = 6): JudgedShot {
  const game = new BasketballGame()
  const events = game.update(courtFrame(stance, { delta: charge * FULL_CHARGE_SECONDS, useHeld: true }))
  return playShot(game, stance, 0, frameSeconds, maxSeconds, events)
}

/** Whether a hold of `holdSeconds` goes on through the next frame: a hold ends on the frame closest to its length. */
export function stillHolding(heldSeconds: number, holdSeconds: number, nextFrameSeconds: number): boolean {
  return heldSeconds + nextFrameSeconds / 2 < holdSeconds
}

/** Holds "use" for `holdSeconds` (none if 0), then plays on until the shot is judged. */
function playShot(game: BasketballGame, stance: Stance, holdSeconds: number, frameSeconds: () => number, maxSeconds: number, events: BasketballEvent[] = []): JudgedShot {
  let heldSeconds = 0
  let sinceRelease = 0
  let released = false
  while (sinceRelease < maxSeconds) {
    const delta = frameSeconds()
    const holding = !released && holdSeconds > 0 && (heldSeconds === 0 || stillHolding(heldSeconds, holdSeconds, delta))
    const frameEvents = game.update(courtFrame(stance, { delta, useHeld: holding }))
    heldSeconds += holding ? delta : 0
    events.push(...frameEvents)
    released ||= frameEvents.some((event) => event.kind === 'released')
    if (released) {
      sinceRelease += delta
    }
    const judgment = frameEvents.find((event) => event.kind === 'made' || event.kind === 'missed')
    if (judgment !== undefined) {
      return { outcome: judgment.kind === 'made' ? 'made' : judgment.reason, judgedAfter: sinceRelease, events }
    }
  }
  return { outcome: null, judgedAfter: sinceRelease, events }
}

export interface PlannedShot {
  stance: Stance
  holdSeconds: number
}

/** A shooter who waits to see each shot judged before the next, or one who holds again as soon as the cooldown ends. */
export type Patience = 'waits' | 'eager'

export interface Session {
  game: BasketballGame
  events: BasketballEvent[]
  /** Every judgment in order (true for a basket), including shots that counted as misses when a streak ended. */
  judgments: boolean[]
  releases: number
  bestStreak: number
}

/** One visitor shooting `shots` in a row on one game, frame by frame. */
export function playSession(shots: readonly PlannedShot[], patience: Patience, frameSeconds: () => number, maxSeconds = 3600): Session {
  const game = new BasketballGame()
  const session: Session = { game, events: [], judgments: [], releases: 0, bestStreak: 0 }
  let next = 0
  let current: PlannedShot | null = null
  let heldSeconds = 0
  let elapsed = 0
  while (elapsed < maxSeconds && (next < shots.length || current !== null || session.judgments.length < session.releases)) {
    const waiting = patience === 'waits' && session.judgments.length < session.releases
    if (current === null && next < shots.length && game.cooldown === 0 && !waiting) {
      current = shots[next]!
      next += 1
      heldSeconds = 0
    }
    const delta = frameSeconds()
    const holding = current !== null && (heldSeconds === 0 || stillHolding(heldSeconds, current.holdSeconds, delta))
    const stance = current?.stance ?? shots[Math.max(0, next - 1)]!.stance
    elapsed += delta
    const events = game.update(courtFrame(stance, { delta, useHeld: holding }))
    heldSeconds += holding ? delta : 0
    for (const event of events) {
      session.events.push(event)
      if (event.kind === 'released') {
        session.releases += 1
        current = null
      } else if (event.kind === 'made') {
        session.judgments.push(true)
        session.bestStreak = Math.max(session.bestStreak, event.streak)
      } else if (event.kind === 'missed' || (event.kind === 'streakEnded' && event.shotInPlay)) {
        session.judgments.push(false)
      }
    }
  }
  return session
}

/** Deterministic PRNG (mulberry32), so the "random" jitter in these tests is the same on every run. */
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

/** A random value in [-spread, spread]. */
export function jitter(random: () => number, spread: number): number {
  return (random() * 2 - 1) * spread
}

/** Longest run of consecutive makes: the streak a correct game awards for this sequence of shots. */
export function longestRun(outcomes: readonly boolean[]): number {
  let longest = 0
  let current = 0
  for (const made of outcomes) {
    current = made ? current + 1 : 0
    longest = Math.max(longest, current)
  }
  return longest
}

const consoleInfo = console.info.bind(console)

/** The game logs every release and judgment; thousands of scripted shots would flood the test output. */
export function silenceGameLogs(): void {
  vi.spyOn(console, 'info').mockImplementation((message?: unknown, ...details: unknown[]) => {
    if (typeof message === 'string' && message.startsWith('lab.basketball.')) {
      return
    }
    consoleInfo(message, ...details)
  })
}
