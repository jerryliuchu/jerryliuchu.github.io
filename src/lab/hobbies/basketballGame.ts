import type { Vec3Tuple } from '../layout'
import { HOBBY_PLACES } from '../placements'
import { BALL_RADIUS, distanceFromRim, launchBall, stepBall, type Ball, type BallEvent, type ShotAim, type ShotJump } from './basketball'

/**
 * The basketball game around the ball's physics (basketball.ts): charging and releasing shots, judging each released
 * shot exactly once, and keeping the streak of made shots. It is plain code with no React or three.js, so the lab's
 * BasketballSystem and the unit tests run the very same rules.
 */

/** Seconds from one release until the next shot can start charging. */
export const SHOT_COOLDOWN_SECONDS = 1
/** Seconds of holding "use" to go from no power to full power. */
export const FULL_CHARGE_SECONDS = 1.6
/** A ball still in play at this age is a miss; like every judged ball, it stays on the court as a loose ball. */
export const BALL_LIFETIME_SECONDS = 4
/** A ball resting on the rim or the board this long (lodged between them, or on top of the board) is a miss. */
export const REST_SECONDS = 0.3
/**
 * Shots count from at least this far out (measured along the floor from the rim's center to the shooter), which
 * the arc painted around the hoop shows. Closer in, a lob straight up drops in almost whatever the power, so a
 * streak there would take no skill (basketball-scan.test.ts maps where).
 */
export const MIN_SHOT_DISTANCE = 3
/** A basket shot from this far out or more (the dashed line on the court) is worth three points instead of two. */
export const THREE_POINT_DISTANCE = HOBBY_PLACES.hoop.threePointDistance
/**
 * A jump shot: a release this soon after the feet leave the floor gets the jump's whole boost (JUMP_SHOT_EXTRA in
 * basketball.ts), and the boost fades by JUMP_SHOT_WINDOW_SECONDS. Later in the jump the legs' push is spent, as in
 * real basketball, so the shot only has the arms' power (ARMS_ONLY_LOSS).
 */
export const JUMP_SHOT_PERFECT_SECONDS = 0.08
export const JUMP_SHOT_WINDOW_SECONDS = 0.14
/** Balls left lying on the court; past this many, the oldest is taken away. */
export const MAX_LOOSE_BALLS = 24
/** A loose ball on the floor slower than this has stopped rolling, and stays put. */
const SETTLED_SPEED = 0.05

/**
 * The jump a release `seconds` after take-off is part of: null for a set shot (no jump), otherwise a timing of 1
 * within JUMP_SHOT_PERFECT_SECONDS, fading to 0 at JUMP_SHOT_WINDOW_SECONDS and after.
 */
export function jumpShotTiming(seconds: number | null): ShotJump {
  if (seconds === null) {
    return null
  }
  if (seconds <= JUMP_SHOT_PERFECT_SECONDS) {
    return { timing: 1 }
  }
  if (seconds >= JUMP_SHOT_WINDOW_SECONDS) {
    return { timing: 0 }
  }
  return { timing: (JUMP_SHOT_WINDOW_SECONDS - seconds) / (JUMP_SHOT_WINDOW_SECONDS - JUMP_SHOT_PERFECT_SECONDS) }
}

/**
 * Why a shot is a miss: it reached the floor, came to rest on the rim or the board, stayed up too long, or was still
 * in play when the next shot left the hand; or it dropped through the ring but doesn't count, because it came up
 * through the ring from below, went behind the backboard, or was shot from inside the arc.
 */
export type MissReason = 'floor' | 'rest' | 'expired' | 'replaced' | 'fromBelow' | 'behindBoard' | 'tooClose'

/** What ends a streak besides a miss. */
export type StreakEndReason = 'putDown' | 'leftWing' | 'progressReset' | 'tampered'

export type BasketballEvent =
  /** `jump`: the jump the shot was taken in, null for a set shot (see jumpShotTiming). */
  | { kind: 'released'; charge: number; jump: ShotJump }
  | { kind: 'made'; streak: number; points: 2 | 3 }
  | { kind: 'missed'; reason: MissReason; streakLost: number }
  /** `shotInPlay`: a shot was still in play, and it counts as a miss. */
  | { kind: 'streakEnded'; reason: StreakEndReason; streakLost: number; shotInPlay: boolean }
  | { kind: 'hit'; surface: 'rim' | 'floor' }

/** Everything the game needs to know about one frame. */
export interface BasketballFrame {
  /** The frame's duration, already clamped (clampFrameDelta). */
  delta: number
  /** Whether the visitor has a ball in hand. */
  holding: boolean
  inWing: boolean
  /** A panel is open: charging and shooting wait, while a ball in the air keeps flying. */
  paused: boolean
  useHeld: boolean
  /** The store's progressEpoch, which "Reset progress" moves on. */
  progressEpoch: number
  /** Whether the visit has been marked as tampered (src/state/integrity.ts). */
  tampered: boolean
  /** The shot the visitor would take right now, or null if there is no shooter; asked for only on a release. */
  aim(): ShotAim | null
  /** Seconds since the shooter's feet left the floor in a jump (0 if they leave it this frame), or null. */
  secondsSinceJump(): number | null
}

interface Shot {
  ball: Ball
  /** How far from the rim the shooter stood (see MIN_SHOT_DISTANCE and THREE_POINT_DISTANCE). */
  shooterDistance: number
  judged: boolean
}

/** A ball already judged, left to bounce and roll until it stops; it never counts for anything again. */
interface LooseBall {
  ball: Ball
  settled: boolean
}

export class BasketballGame {
  private shot: Shot | null = null
  private readonly looseBalls: LooseBall[] = []
  private cooldownLeft = 0
  private chargeLevel = 0
  private isCharging = false
  private streakCount = 0
  private wasHolding = false
  private progressEpoch: number | null = null
  private sawTamper = false

  /** Consecutive made shots. */
  get streak(): number {
    return this.streakCount
  }

  /** How charged the shot being lined up is, 0…1. */
  get charge(): number {
    return this.chargeLevel
  }

  get charging(): boolean {
    return this.isCharging
  }

  /** Seconds until the next shot can start charging. */
  get cooldown(): number {
    return this.cooldownLeft
  }

  /** Where the shot still being judged is, for drawing it; null when there is none. */
  get ballPosition(): Readonly<Vec3Tuple> | null {
    return this.shot?.ball.position ?? null
  }

  /** Every ball on the court, for drawing them: the shot in play (if any) and the loose balls, oldest first. */
  get ballPositions(): readonly Readonly<Vec3Tuple>[] {
    const positions = this.looseBalls.map((loose) => loose.ball.position)
    return this.shot === null ? positions : [...positions, this.shot.ball.position]
  }

  /** Balls left lying around the court (not counting a shot still in play). */
  get looseBallCount(): number {
    return this.looseBalls.length
  }

  /** Takes away every loose ball; a shot still in the air keeps flying and is judged as usual. */
  clearBalls(): number {
    const cleared = this.looseBalls.length
    this.looseBalls.length = 0
    console.info('lab.basketball.ballsCleared', { cleared })
    return cleared
  }

  /** Runs one frame and returns what happened, in order. */
  update(frame: BasketballFrame): BasketballEvent[] {
    const events: BasketballEvent[] = []
    this.endStreakIfNeeded(frame, events)
    this.cooldownLeft = Math.max(0, this.cooldownLeft - frame.delta)
    if (frame.holding && !frame.paused) {
      this.chargeOrRelease(frame, events)
    }
    this.flyBall(frame.delta, events)
    this.rollLooseBalls(frame.delta, events)
    return events
  }

  private endStreakIfNeeded(frame: BasketballFrame, events: BasketballEvent[]): void {
    if (this.progressEpoch !== null && frame.progressEpoch !== this.progressEpoch) {
      this.endStreak('progressReset', events)
    }
    this.progressEpoch = frame.progressEpoch
    if (frame.tampered && !this.sawTamper) {
      this.sawTamper = true
      this.endStreak('tampered', events)
    }
    if (this.wasHolding && !frame.holding) {
      this.chargeLevel = 0
      this.isCharging = false
      this.endStreak(frame.inWing ? 'putDown' : 'leftWing', events)
    } else if (!frame.inWing && this.hasStreakOrShot()) {
      this.endStreak('leftWing', events)
    }
    this.wasHolding = frame.holding
  }

  private hasStreakOrShot(): boolean {
    return this.streakCount > 0 || (this.shot !== null && !this.shot.judged)
  }

  private endStreak(reason: StreakEndReason, events: BasketballEvent[]): void {
    const streakLost = this.streakCount
    const shotInPlay = this.shot !== null && !this.shot.judged
    this.streakCount = 0
    if (this.shot !== null) {
      this.shot.judged = true
    }
    console.info('lab.basketball.streakEnded', { reason, streakLost, shotInPlay })
    events.push({ kind: 'streakEnded', reason, streakLost, shotInPlay })
  }

  private chargeOrRelease(frame: BasketballFrame, events: BasketballEvent[]): void {
    if (frame.useHeld && this.cooldownLeft === 0) {
      this.isCharging = true
      this.chargeLevel = Math.min(1, this.chargeLevel + frame.delta / FULL_CHARGE_SECONDS)
    } else if (this.isCharging) {
      this.release(frame.aim(), jumpShotTiming(frame.secondsSinceJump()), events)
    }
  }

  private release(aim: ShotAim | null, jump: ShotJump, events: BasketballEvent[]): void {
    const charge = this.chargeLevel
    this.chargeLevel = 0
    this.isCharging = false
    if (aim === null) {
      console.warn('lab.basketball.releaseWithoutShooter', { charge })
      return
    }
    if (this.shot !== null) {
      this.judgeMiss(this.shot, 'replaced', events)
      this.leaveLoose(this.shot)
    }
    const ball = launchBall(aim, charge, jump)
    const shooterDistance = distanceFromRim(aim.eye)
    this.shot = { ball, shooterDistance, judged: false }
    this.cooldownLeft = SHOT_COOLDOWN_SECONDS
    console.info('lab.basketball.released', {
      charge: round(charge),
      jumpTiming: jump === null ? 'set shot' : round(jump.timing),
      from: ball.position.map(round),
      shooterDistance: round(shooterDistance),
    })
    events.push({ kind: 'released', charge, jump })
  }

  /** A judged ball stays on the court as a loose ball; the oldest goes once there are too many. */
  private leaveLoose(shot: Shot): void {
    if (this.shot === shot) {
      this.shot = null
    }
    this.looseBalls.push({ ball: shot.ball, settled: false })
    if (this.looseBalls.length > MAX_LOOSE_BALLS) {
      this.looseBalls.shift()
    }
  }

  private rollLooseBalls(delta: number, events: BasketballEvent[]): void {
    const ballEvents: BallEvent[] = []
    for (const loose of this.looseBalls) {
      if (loose.settled) {
        continue
      }
      ballEvents.length = 0
      stepBall(loose.ball, delta, ballEvents)
      for (const ballEvent of ballEvents) {
        if (ballEvent === 'rim' || ballEvent === 'bounce') {
          events.push({ kind: 'hit', surface: ballEvent === 'rim' ? 'rim' : 'floor' })
        }
      }
      const { position, velocity, restingSeconds } = loose.ball
      const onFloor = position[1] <= BALL_RADIUS + 1e-6
      if ((onFloor && Math.hypot(...velocity) < SETTLED_SPEED) || restingSeconds >= REST_SECONDS) {
        // Stopped on the floor, or lodged on the rim or the board: it stays exactly there.
        velocity[0] = 0
        velocity[1] = 0
        velocity[2] = 0
        loose.settled = true
      }
    }
  }

  private flyBall(delta: number, events: BasketballEvent[]): void {
    const shot = this.shot
    if (shot === null) {
      return
    }
    const ballEvents: BallEvent[] = []
    stepBall(shot.ball, delta, ballEvents)
    for (const ballEvent of ballEvents) {
      if (ballEvent === 'through') {
        this.judgeThrough(shot, events)
      } else if (ballEvent === 'rim') {
        events.push({ kind: 'hit', surface: 'rim' })
      } else if (ballEvent === 'bounce') {
        events.push({ kind: 'hit', surface: 'floor' })
      }
    }
    const ball = shot.ball
    if (ball.touchedFloor) {
      this.judgeMiss(shot, 'floor', events)
    }
    if (ball.restingSeconds >= REST_SECONDS) {
      this.judgeMiss(shot, 'rest', events)
    } else if (ball.age > BALL_LIFETIME_SECONDS) {
      this.judgeMiss(shot, 'expired', events)
    }
    if (shot.judged) {
      this.leaveLoose(shot)
    }
  }

  /** The ball dropped through the ring: a basket, if it was a real shot from outside the arc. */
  private judgeThrough(shot: Shot, events: BasketballEvent[]): void {
    const ball = shot.ball
    if (ball.roseThroughRing) {
      this.judgeMiss(shot, 'fromBelow', events)
    } else if (ball.wentBehindBoard || ball.touchedBackWall) {
      this.judgeMiss(shot, 'behindBoard', events)
    } else if (shot.shooterDistance < MIN_SHOT_DISTANCE) {
      this.judgeMiss(shot, 'tooClose', events)
    } else if (!shot.judged) {
      shot.judged = true
      this.streakCount += 1
      const points = shot.shooterDistance >= THREE_POINT_DISTANCE ? 3 : 2
      console.info('lab.basketball.made', { streak: this.streakCount, points, shooterDistance: round(shot.shooterDistance), age: round(ball.age) })
      events.push({ kind: 'made', streak: this.streakCount, points })
    }
  }

  private judgeMiss(shot: Shot, reason: MissReason, events: BasketballEvent[]): void {
    if (shot.judged) {
      return
    }
    shot.judged = true
    const streakLost = this.streakCount
    this.streakCount = 0
    console.info('lab.basketball.missed', { reason, streakLost, age: round(shot.ball.age) })
    events.push({ kind: 'missed', reason, streakLost })
  }
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000
}

/**
 * The lab's one game. It lives in module scope, not in React refs or state: a script walking the React tree (a fake
 * DevTools hook) can reach a component's refs, but not this, so it can't hand the game a ball or a streak.
 */
export const basketballGame = new BasketballGame()
