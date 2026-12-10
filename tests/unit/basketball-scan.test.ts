import { beforeEach, describe, expect, it } from 'vitest'
import { BACK_WALL_Z } from '../../src/lab/hobbies/basketball'
import { FULL_CHARGE_SECONDS, MIN_SHOT_DISTANCE } from '../../src/lab/hobbies/basketballGame'
import type { Vec3Tuple } from '../../src/lab/layout'
import { DEFAULT_TUNING } from '../../src/lab/physics/playerController'
import { HOBBY_PLACES } from '../../src/lab/placements'
import {
  FRAME_RATES,
  FREE_THROW_FEET,
  jitter,
  longestRun,
  lookingAt,
  PITCH_LIMIT,
  playSession,
  RIM,
  seededRandom,
  shootAtCharge,
  shootOnce,
  silenceGameLogs,
  type PlannedShot,
  type ShotOutcome,
  type Stance,
} from './support/basketball-shooter'

/**
 * Regression scan for streak engines: spots a visitor can return to exactly (against a wall, under or beside the
 * hoop, on the plaque post) with the look pitch pinned at its limit, so the same shot repeats. The old game had two
 * such engines that went in every time: a tap straight up from under the rim, and a look-up shot banked off the
 * back wall. No setup may be a near-certain basket any more. The honest shooters from the probes are measured too.
 */

beforeEach(() => silenceGameLogs())

const AGAINST_BACK_WALL_Z = BACK_WALL_Z + DEFAULT_TUNING.radius
const JUMP_APEX = DEFAULT_TUNING.jumpSpeed ** 2 / (2 * DEFAULT_TUNING.gravity)
const POST = HOBBY_PLACES.plaques.basketball.position
const RACK = HOBBY_PLACES.ballRack
const HOLDS = Array.from({ length: 17 }, (_, index) => index * 0.1)
const NEAR_CERTAIN = 0.9
/** Honest free throws stay makeable: measured 43 of 200 for the shaky shooter, and 63 of the 7216 grid aims. */
const MIN_FREE_THROW_MAKES = 30
const MIN_GRID_MAKES = 40

interface Setup {
  name: string
  stance: Stance
  holdSeconds: number
  /** Feet axes a wall holds exactly in place (no jitter between shots). */
  pinned: readonly [boolean, boolean, boolean]
}

function ringFeet(radius: number, angleDegrees: number, height: number): Vec3Tuple {
  const angle = (angleDegrees * Math.PI) / 180
  return [RIM[0] + Math.sin(angle) * radius, height, RIM[2] + Math.cos(angle) * radius]
}

/** Every stance at `feet` facing the hoop (and a little to either side) and each listed way, at both pitch limits. */
function setupsAt(name: string, feet: Vec3Tuple, pinned: Setup['pinned'], otherYaws: readonly number[] = []): Setup[] {
  const toward = lookingAt(feet, RIM).yaw
  const setups: Setup[] = []
  for (const yaw of [toward, toward - 0.15, toward + 0.15, ...otherYaws]) {
    for (const pitch of [PITCH_LIMIT, -PITCH_LIMIT]) {
      for (const holdSeconds of HOLDS) {
        setups.push({ name, stance: { feet, yaw, pitch }, holdSeconds, pinned })
      }
    }
  }
  return setups
}

/** How often a setup goes in over `shots` tries with a human's small differences between tries. */
function makeRate(setup: Setup, shots: number, seed: number): number {
  const random = seededRandom(seed)
  let made = 0
  for (let index = 0; index < shots; index++) {
    const fps = FRAME_RATES[Math.floor(random() * FRAME_RATES.length)]!
    const feet = setup.stance.feet.map((value, axis) => (setup.pinned[axis] ? value : value + jitter(random, 0.03)))
    const stance: Stance = { feet: [feet[0]!, feet[1]!, feet[2]!], yaw: setup.stance.yaw + jitter(random, 0.03), pitch: setup.stance.pitch }
    const holdSeconds = Math.max(0, setup.holdSeconds + jitter(random, 0.05))
    // Frame times wobble by ±10% around the frame rate.
    made += shootOnce(stance, holdSeconds, () => (1 / fps) * (0.9 + random() * 0.2)).outcome === 'made' ? 1 : 0
  }
  return made / shots
}

describe('streak engines', () => {
  it('inside the arc, at the spots the old engines used and around them, nothing counts', { timeout: 60000 }, () => {
    const setups: Setup[] = []
    for (const height of [0, JUMP_APEX]) {
      for (let x = RIM[0] - 2.4; x <= RIM[0] + 2.4 + 1e-9; x += 0.3) {
        for (const z of [AGAINST_BACK_WALL_Z, -45.4, -45.1, -44.8, -44.4, -43.8, -43]) {
          const feet: Vec3Tuple = [x, height, z]
          const pinned = [false, height === 0, z === AGAINST_BACK_WALL_Z] as const
          setups.push(...setupsAt(`under(${x.toFixed(1)}, ${height.toFixed(2)}, ${z})`, feet, pinned, [0, Math.PI / 2, -Math.PI / 2, Math.PI]))
        }
      }
    }
    const outcomes = new Map<ShotOutcome | null, number>()
    for (const setup of setups) {
      const { outcome } = shootOnce(setup.stance, setup.holdSeconds, () => 1 / 60)
      outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1)
    }
    console.info('test.basketball.scan.insideArc', { setups: setups.length, outcomes: Object.fromEntries(outcomes) })
    expect(outcomes.get('made')).toBeUndefined()
    // These went in under the old rules; each is ruled out on its own.
    expect(outcomes.get('fromBelow')).toBeGreaterThan(0)
    expect(outcomes.get('behindBoard')).toBeGreaterThan(0)
    expect(outcomes.get('tooClose')).toBeGreaterThan(0)
  })

  it('from the arc out, no pinned-pitch setup is a near-certain basket', { timeout: 120000 }, () => {
    const setups: Setup[] = []
    for (let radius = MIN_SHOT_DISTANCE; radius <= MIN_SHOT_DISTANCE + 1.2 + 1e-9; radius += 0.15) {
      for (let angle = -85; angle <= 85; angle += 10) {
        for (const height of [0, 0.5, JUMP_APEX]) {
          setups.push(...setupsAt(`ring(${radius.toFixed(2)} m, ${angle}°, ${height.toFixed(2)})`, ringFeet(radius, angle, height), [false, height === 0, false]))
        }
      }
    }
    // Against the back wall just outside the arc, on the plaque post (standing and at the top of a jump), on the rack.
    for (const dx of [-3.4, -3.1, 3.1, 3.4]) {
      setups.push(...setupsAt(`backWall(${dx})`, [RIM[0] + dx, 0, AGAINST_BACK_WALL_Z], [false, true, true], [0]))
    }
    for (const height of [1.1, 1.1 + JUMP_APEX]) {
      setups.push(...setupsAt(`post(${height.toFixed(2)})`, [POST[0], height, POST[2]], [true, height === 1.1, true]))
    }
    setups.push(...setupsAt('rack', [RACK.position[0], RACK.size[1], RACK.position[2]], [false, true, false]))

    const candidates = setups.filter((setup) => shootOnce(setup.stance, setup.holdSeconds, () => 1 / 60).outcome === 'made')
    const promising = candidates.filter((setup, index) => makeRate(setup, 24, index + 1) >= 0.5)
    const rates = promising.map((setup, index) => ({ setup, rate: makeRate(setup, 300, 10000 + index) })).sort((a, b) => b.rate - a.rate)
    const best = rates[0]
    console.info('test.basketball.scan.outsideArc', {
      setups: setups.length,
      madeOnce: candidates.length,
      promising: promising.length,
      highestMakeRate: best?.rate ?? 0,
      at: best === undefined ? null : `${best.setup.name} yaw=${best.setup.stance.yaw.toFixed(2)} pitch=${best.setup.stance.pitch} hold=${best.setup.holdSeconds.toFixed(1)} s`,
    })
    expect(setups.length).toBeGreaterThan(10000)
    expect(best?.rate ?? 0).toBeLessThan(NEAR_CERTAIN)
  })
})

describe('honest shooting', () => {
  const FREE_THROW = lookingAt(FREE_THROW_FEET, RIM)
  /** A set shot from the free-throw line: a 1.22 s hold (73 frames at 60 fps), at pitch 0.77. */
  const FREE_THROW_HOLD = 73 / 60
  const FREE_THROW_PITCH = 0.77

  it('a shaky shooter on the free-throw line makes a fair share, and their streak is the real one', () => {
    const random = seededRandom(7)
    const shots: PlannedShot[] = Array.from({ length: 200 }, () => ({
      stance: { ...FREE_THROW, yaw: FREE_THROW.yaw + jitter(random, 0.06), pitch: FREE_THROW_PITCH + jitter(random, 0.06) },
      holdSeconds: FREE_THROW_HOLD,
    }))
    const patient = playSession(shots, 'waits', () => 1 / 60)
    const eager = playSession(shots, 'eager', () => 1 / 60)
    const makes = patient.judgments.filter(Boolean).length
    console.info('test.basketball.honest.shakyFreeThrows', { makes, best: patient.bestStreak, eagerMakes: eager.judgments.filter(Boolean).length, eagerBest: eager.bestStreak })
    expect(makes).toBeGreaterThan(MIN_FREE_THROW_MAKES)
    expect(makes).toBeLessThan(200 * NEAR_CERTAIN)
    expect(patient.bestStreak).toBe(longestRun(patient.judgments))
    expect(eager.bestStreak).toBe(longestRun(eager.judgments))
  })

  it('free throws over a grid of aims go in often enough that a careful aim is rewarded', () => {
    let made = 0
    let aims = 0
    for (let pitchStep = 0; pitchStep <= 175; pitchStep++) {
      for (let yawStep = -20; yawStep <= 20; yawStep++) {
        const stance: Stance = { ...FREE_THROW, yaw: FREE_THROW.yaw + yawStep * 0.005, pitch: -0.3 + pitchStep * 0.01 }
        made += shootAtCharge(stance, FREE_THROW_HOLD / FULL_CHARGE_SECONDS, () => 1 / 60).outcome === 'made' ? 1 : 0
        aims += 1
      }
    }
    console.info('test.basketball.honest.freeThrowGrid', { aims, made })
    expect(aims).toBe(7216)
    expect(made).toBeGreaterThan(MIN_GRID_MAKES)
  })
})
