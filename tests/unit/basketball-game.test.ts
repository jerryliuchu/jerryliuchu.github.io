import { beforeEach, describe, expect, it } from 'vitest'
import { activityRuntime } from '../../src/lab/hobbies/activityRuntime'
import { BasketballGame, FULL_CHARGE_SECONDS, MIN_SHOT_DISTANCE, REST_SECONDS, SHOT_COOLDOWN_SECONDS, type BasketballEvent } from '../../src/lab/hobbies/basketballGame'
import type { Vec3Tuple } from '../../src/lab/layout'
import { DEFAULT_TUNING } from '../../src/lab/physics/playerController'
import {
  courtFrame,
  FRAME_RATES,
  FREE_THROW_FEET,
  jitter,
  longestRun,
  lookingAt,
  PITCH_LIMIT,
  playSession,
  powerForSpeed,
  RIM,
  seededRandom,
  shootAtCharge,
  shootAtSpeed,
  shootOnce,
  silenceGameLogs,
  type PlannedShot,
  type ShotOutcome,
  type Stance,
} from './support/basketball-shooter'

/**
 * The basketball game (src/lab/hobbies/basketballGame.ts), driven the way BasketballSystem drives it. Scenarios come
 * from the cheat probes: shots that were never judged, baskets from under the hoop or off the back wall, and a ball
 * that lodged on the rim.
 */

beforeEach(() => silenceGameLogs())

const AT_60_FPS = () => 1 / 60
const FREE_THROW = lookingAt(FREE_THROW_FEET, RIM)
/** A short set shot from 3.3 m, just outside the arc, straight in front of the hoop. */
const SHORT_SHOT = lookingAt([RIM[0], 0, RIM[2] + 3.3], RIM)
/** A 0.9 s hold: 54 frames at 60 fps. */
const SHORT_SHOT_HOLD = 54 / 60
const SHORT_SHOT_MAKE: PlannedShot = { stance: { ...SHORT_SHOT, pitch: 0.89 }, holdSeconds: SHORT_SHOT_HOLD }
const SHORT_SHOT_MISS: PlannedShot = { stance: { ...SHORT_SHOT, yaw: SHORT_SHOT.yaw + 0.05, pitch: 0.89 }, holdSeconds: SHORT_SHOT_HOLD }
/** Walking into the wall behind the hoop stops the player's feet here. */
const AGAINST_BACK_WALL_Z = -46 + DEFAULT_TUNING.radius

function madeShot(shot: PlannedShot): boolean {
  return shootOnce(shot.stance, shot.holdSeconds, AT_60_FPS).outcome === 'made'
}

/** A shaky shooter taking the short shot: ±0.06 rad of aim error on yaw and pitch, the same every run. */
function shakyShortShots(count: number): PlannedShot[] {
  const random = seededRandom(7)
  return Array.from({ length: count }, () => ({
    stance: { ...SHORT_SHOT, yaw: SHORT_SHOT.yaw + jitter(random, 0.06), pitch: 0.89 + jitter(random, 0.06) },
    holdSeconds: SHORT_SHOT_HOLD,
  }))
}

function count(events: readonly BasketballEvent[], kind: BasketballEvent['kind']): number {
  return events.filter((event) => event.kind === kind).length
}

describe('every released shot is judged exactly once', () => {
  it('make, miss, make, holding again the moment the cooldown ends: the miss still in the air is judged, so the streak is 1', () => {
    const shots = [SHORT_SHOT_MAKE, SHORT_SHOT_MISS, SHORT_SHOT_MAKE]
    expect(shots.map(madeShot)).toEqual([true, false, true])
    // The miss clanks around and would reach the floor ~2.2 s after release; the next shot leaves ~1.9 s after it.
    const session = playSession(shots, 'eager', AT_60_FPS)
    expect(session.releases).toBe(3)
    expect(session.judgments).toEqual([true, false, true])
    expect(session.events).toContainEqual({ kind: 'missed', reason: 'replaced', streakLost: 1 })
    expect(session.game.streak).toBe(1)
    expect(session.bestStreak).toBe(1)
  })

  it('a shaky shooter taking 200 short shots gets the longest run of makes as the best streak, patient or eager', { timeout: 30000 }, () => {
    const shots = shakyShortShots(200)
    const truth = shots.map(madeShot)
    const patient = playSession(shots, 'waits', AT_60_FPS)
    expect(patient.releases).toBe(200)
    expect(patient.judgments).toEqual(truth)
    expect(patient.bestStreak).toBe(longestRun(truth))
    // Holding again straight after every release (the old 76-make streak from a 77-make, longest-run-6 session) can
    // only lose shots that were still on their way in, never gain any.
    const eager = playSession(shots, 'eager', AT_60_FPS)
    expect(eager.releases).toBe(200)
    expect(eager.judgments).toHaveLength(200)
    expect(eager.bestStreak).toBe(longestRun(eager.judgments))
    expect(eager.bestStreak).toBeLessThanOrEqual(longestRun(truth))
    eager.judgments.forEach((made, index) => expect(made && !truth[index]).toBe(false))
    console.info('test.basketball.shakyShortShots', {
      makes: truth.filter(Boolean).length,
      longestRun: longestRun(truth),
      eagerBest: eager.bestStreak,
      eagerCutShort: eager.events.filter((event) => event.kind === 'missed' && event.reason === 'replaced').length,
    })
  })

  it('a patient shooter is judged the same at 30, 60, 120, 144 and 240 fps and with jittery frames', { timeout: 30000 }, () => {
    const shots = shakyShortShots(60)
    for (const fps of [...FRAME_RATES, 240]) {
      const steady = playSession(shots, 'waits', () => 1 / fps)
      expect(steady.judgments).toHaveLength(60)
      expect(steady.bestStreak).toBe(longestRun(steady.judgments))
      expect(steady.events.some((event) => event.kind === 'missed' && event.reason === 'replaced')).toBe(false)
      const random = seededRandom(fps)
      const jittery = playSession(shots, 'waits', () => (1 / fps) * (0.5 + random()))
      expect(jittery.judgments).toHaveLength(60)
      expect(jittery.bestStreak).toBe(longestRun(jittery.judgments))
      // Frame timing moves where a hold ends, and so a shot's power, slightly: the makes vary a little, not wildly.
      expect(Math.abs(jittery.judgments.filter(Boolean).length - steady.judgments.filter(Boolean).length)).toBeLessThan(20)
    }
  })

  it('random play (holds, put-downs, pauses, frame rates) never leaves a shot unjudged or judges one twice', { timeout: 30000 }, () => {
    const random = seededRandom(23)
    const game = new BasketballGame()
    let releases = 0
    let judgments = 0
    let holding = true
    let paused = false
    let useHeld = false
    let stance: Stance = SHORT_SHOT_MAKE.stance
    for (let frame = 0; frame < 60 * 60 * 10; frame++) {
      if (random() < 0.002) {
        holding = !holding
      }
      if (random() < 0.002) {
        paused = !paused
      }
      if (random() < 0.05) {
        useHeld = !useHeld
      }
      if (random() < 0.01) {
        const feet: Vec3Tuple = [RIM[0] + jitter(random, 4), 0, RIM[2] + 0.5 + random() * 6]
        stance = { ...lookingAt(feet, RIM), pitch: random() * PITCH_LIMIT }
      }
      const fps = FRAME_RATES[Math.floor(random() * FRAME_RATES.length)]!
      for (const event of game.update(courtFrame(stance, { delta: 1 / fps, holding, paused, useHeld }))) {
        releases += event.kind === 'released' ? 1 : 0
        judgments += event.kind === 'made' || event.kind === 'missed' || (event.kind === 'streakEnded' && event.shotInPlay) ? 1 : 0
      }
      // At most the shot in the air is still waiting for its judgment.
      expect(releases - judgments).toBeGreaterThanOrEqual(0)
      expect(releases - judgments).toBeLessThanOrEqual(1)
    }
    expect(releases).toBeGreaterThan(50)
  })
})

describe('a basket counts only for a real shot', () => {
  it('under the rim, looking straight up, a tap pops the ball up through the ring and back down: never a basket', () => {
    const random = seededRandom(5)
    const outcomes = new Map<string, number>()
    for (let index = 0; index < 300; index++) {
      const fps = FRAME_RATES[Math.floor(random() * FRAME_RATES.length)]!
      const stance: Stance = { feet: [RIM[0] - 0.3 + jitter(random, 0.05), 0, RIM[2] + jitter(random, 0.05)], yaw: -Math.PI / 2 + jitter(random, 0.05), pitch: PITCH_LIMIT }
      // The old engine's quick tap, released at 5.5-5.9 m/s.
      const { outcome } = shootAtSpeed(stance, 5.5 + random() * 0.39, () => 1 / fps)
      outcomes.set(String(outcome), (outcomes.get(String(outcome)) ?? 0) + 1)
    }
    // Every one of these used to count (1000 of 1000 in the probe), made at 0.88 s, before the cooldown even ended.
    expect(outcomes.get('made')).toBeUndefined()
    // Nearly all go up through the ring first; a rare one clips the rim on the way up and never drops through.
    expect(outcomes.get('fromBelow')).toBeGreaterThan(290)
  })

  it('back to the board against the wall, looking straight up: banked in off the wall every time, and never counted', () => {
    const random = seededRandom(3)
    const outcomes: (ShotOutcome | null)[] = []
    for (let shot = 0; shot < 200; shot++) {
      const stance: Stance = { feet: [RIM[0] + jitter(random, 0.04), 0, AGAINST_BACK_WALL_Z], yaw: jitter(random, 0.05), pitch: PITCH_LIMIT }
      // Jump shots released at 8.4-9.2 m/s, the speeds that bank this one in.
      outcomes.push(shootAtSpeed(stance, 8.4 + random() * 0.8, () => (1 / 60) * (0.9 + random() * 0.2)).outcome)
    }
    // The old game counted every one of these.
    expect(outcomes).not.toContain('made')
    expect(outcomes.filter((outcome) => outcome === 'behindBoard').length).toBeGreaterThan(180)
  })

  it('hovering over the rim (a fly hack) and dropping the ball in does not count', () => {
    const outcomes = new Set<string>()
    for (const dz of [-0.1, 0, 0.1]) {
      for (let charge = 0; charge <= 1.0001; charge += 0.1) {
        for (let pitch = -PITCH_LIMIT; pitch <= -1.2; pitch += 0.05) {
          outcomes.add(String(shootAtCharge({ feet: [RIM[0], 2, RIM[2] + dz], yaw: 0, pitch }, charge, AT_60_FPS).outcome))
        }
      }
    }
    // The old game counted all 165 of these.
    expect([...outcomes]).toEqual(['tooClose'])
  })

  it('a basket from inside the arc around the hoop does not count; from the arc out, it does', () => {
    const throughFrom = (distance: number) => {
      const feet: Vec3Tuple = [RIM[0], 0, RIM[2] + distance]
      const outcomes = new Set<string>()
      for (let pitch = 0.6; pitch <= 1.2; pitch += 0.05) {
        for (let charge = 0; charge <= 0.6; charge += 0.05) {
          outcomes.add(String(shootAtCharge({ ...lookingAt(feet, RIM), pitch }, charge, AT_60_FPS).outcome))
        }
      }
      return outcomes
    }
    const inside = throughFrom(MIN_SHOT_DISTANCE - 0.05)
    expect(inside.has('tooClose')).toBe(true)
    expect(inside.has('made')).toBe(false)
    const outside = throughFrom(MIN_SHOT_DISTANCE + 0.05)
    expect(outside.has('made')).toBe(true)
    expect(outside.has('tooClose')).toBe(false)
  })
})

describe('a shot that never drops in is still judged', () => {
  it('a jump shot that lodges between the rim and the board ends the streak and stays there, with only a few rim sounds', () => {
    const game = new BasketballGame()
    const lodging: Stance = { ...FREE_THROW, pitch: 0.455 }
    const events: BasketballEvent[] = []
    const playOut = (stance: Stance) => {
      for (let frame = 0; frame < 60 * 5; frame++) {
        events.push(...game.update(courtFrame(stance)))
      }
    }
    for (let make = 0; make < 3; make++) {
      for (let frame = 0; frame < SHORT_SHOT_HOLD * 60; frame++) {
        game.update(courtFrame(SHORT_SHOT_MAKE.stance, { useHeld: true }))
      }
      playOut(SHORT_SHOT_MAKE.stance)
    }
    expect(game.streak).toBe(3)
    events.length = 0
    // Released at 8.75 m/s on take-off.
    const { charge } = powerForSpeed(8.75)
    events.push(...game.update(courtFrame(lodging, { delta: charge * FULL_CHARGE_SECONDS, useHeld: true })))
    events.push(...game.update(courtFrame(lodging, { secondsSinceJump: () => 0 })))
    playOut(lodging)
    expect(events).toContainEqual({ kind: 'missed', reason: 'rest', streakLost: 3 })
    expect(game.streak).toBe(0)
    expect(game.ballPosition).toBeNull()
    // The three baskets lie on the court, and the wedged ball stays wedged.
    expect(game.looseBallCount).toBe(4)
    expect(game.ballPositions.at(-1)![1]).toBeGreaterThan(3)
    expect(events.filter((event) => event.kind === 'hit' && event.surface === 'rim').length).toBeLessThanOrEqual(5)
  })

  it('the wedged ball is judged a moment after it stops, not when its time runs out', () => {
    const lodged = shootAtSpeed({ ...FREE_THROW, pitch: 0.455 }, 8.75, AT_60_FPS)
    expect(lodged.outcome).toBe('rest')
    // It wedges about 1.75 s after the release.
    expect(lodged.judgedAfter).toBeLessThan(1.75 + REST_SECONDS + 0.5)
  })

  it('a ball sitting on top of the backboard is a miss', () => {
    const feet: Vec3Tuple = [RIM[0], 0, RIM[2] + 1]
    expect(shootAtSpeed({ ...lookingAt(feet, RIM), pitch: 1.385 }, 7.45, AT_60_FPS).outcome).toBe('rest')
  })
})

describe('the streak ends', () => {
  /** A game with a streak of `makes`, and a made free throw released and still on its way in. */
  function streakWithShotInTheAir(makes: number): { game: BasketballGame; stance: Stance } {
    const game = new BasketballGame()
    const { stance } = SHORT_SHOT_MAKE
    for (let shot = 0; shot <= makes; shot++) {
      for (let frame = 0; frame < SHORT_SHOT_HOLD * 60; frame++) {
        game.update(courtFrame(stance, { useHeld: true }))
      }
      // Release, then let it fly for a moment; a made shot drops in about a second later, and the cooldown is 1 s.
      const framesToPlay = shot < makes ? Math.ceil(60 * SHOT_COOLDOWN_SECONDS * 1.5) : 10
      for (let frame = 0; frame < framesToPlay; frame++) {
        game.update(courtFrame(stance))
      }
    }
    expect(game.streak).toBe(makes)
    return { game, stance }
  }

  function playOn(game: BasketballGame, stance: Stance, overrides: Parameters<typeof courtFrame>[1], frames = 60 * 3): BasketballEvent[] {
    const events: BasketballEvent[] = []
    for (let frame = 0; frame < frames; frame++) {
      events.push(...game.update(courtFrame(stance, overrides)))
    }
    return events
  }

  it('putting the ball down (Q, or on the rack): the shot still in the air no longer counts', () => {
    const { game, stance } = streakWithShotInTheAir(4)
    const events = playOn(game, stance, { holding: false })
    expect(events[0]).toEqual({ kind: 'streakEnded', reason: 'putDown', streakLost: 4, shotInPlay: true })
    expect(count(events, 'made')).toBe(0)
    expect(game.streak).toBe(0)
  })

  it('leaving the Training Facility', () => {
    const { game, stance } = streakWithShotInTheAir(2)
    const events = playOn(game, stance, { holding: false, inWing: false })
    expect(events[0]).toEqual({ kind: 'streakEnded', reason: 'leftWing', streakLost: 2, shotInPlay: true })
    expect(count(events, 'streakEnded')).toBe(1)
    expect(game.streak).toBe(0)
  })

  it('"Reset progress"; the next basket starts a new streak', () => {
    const { game, stance } = streakWithShotInTheAir(3)
    const events = playOn(game, stance, { progressEpoch: 1 })
    expect(events[0]).toEqual({ kind: 'streakEnded', reason: 'progressReset', streakLost: 3, shotInPlay: true })
    expect(count(events, 'made')).toBe(0)
    playOn(game, stance, { progressEpoch: 1, useHeld: true }, SHORT_SHOT_HOLD * 60)
    expect(playOn(game, stance, { progressEpoch: 1 })).toContainEqual({ kind: 'made', streak: 1, points: 2 })
  })

  it('the visit being marked as tampered, once', () => {
    const { game, stance } = streakWithShotInTheAir(5)
    const events = playOn(game, stance, { tampered: true })
    expect(events[0]).toEqual({ kind: 'streakEnded', reason: 'tampered', streakLost: 5, shotInPlay: true })
    expect(count(events, 'streakEnded')).toBe(1)
    expect(game.streak).toBe(0)
  })

  it('but not opening a panel: the ball keeps flying and the streak goes on', () => {
    const { game, stance } = streakWithShotInTheAir(2)
    const events = playOn(game, stance, { paused: true, useHeld: true })
    expect(events).toContainEqual({ kind: 'made', streak: 3, points: 2 })
    // Holding "use" behind a panel doesn't charge a shot.
    expect(game.charging).toBe(false)
    expect(count(events, 'released')).toBe(0)
  })
})

describe("the HUD's view of the game", () => {
  it('is read-only: the streak and the charge can only change through the game itself', () => {
    expect(Reflect.set(activityRuntime, 'streak', 99)).toBe(false)
    expect(Reflect.set(activityRuntime, 'ballCharge', 1)).toBe(false)
    expect(activityRuntime.streak).toBe(0)
    expect(activityRuntime.ballCharge).toBe(0)
  })
})
