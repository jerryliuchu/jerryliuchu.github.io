import { beforeEach, describe, expect, it } from 'vitest'
import { BALL_RADIUS } from '../../src/lab/hobbies/basketball'
import { BasketballGame, FULL_CHARGE_SECONDS, MAX_LOOSE_BALLS, THREE_POINT_DISTANCE, type BasketballEvent } from '../../src/lab/hobbies/basketballGame'
import type { Vec3Tuple } from '../../src/lab/layout'
import { ColliderWorld, makeBoxCollider } from '../../src/lab/physics/colliders'
import { DEFAULT_TUNING, PlayerController } from '../../src/lab/physics/playerController'
import { courtFrame, lookingAt, RIM, silenceGameLogs, type Stance } from './support/basketball-shooter'

/**
 * The court around the shots: balls that stay where they stop until cleared, 3-pointers from beyond the dashed line,
 * and jump shots timed from the player's take-off.
 */

beforeEach(() => silenceGameLogs())

const SHORT_SHOT = lookingAt([RIM[0], 0, RIM[2] + 3.3], RIM)
const SHORT_MAKE: Stance = { ...SHORT_SHOT, pitch: 0.88 }
const SHORT_MISS: Stance = { ...SHORT_SHOT, yaw: SHORT_SHOT.yaw + 0.05, pitch: 0.88 }
const SHORT_HOLD_FRAMES = 44

/** Holds for `holdFrames` at 60 fps, lets go (on take-off if `secondsSinceJump` is set), and plays `afterFrames`. */
function shoot(game: BasketballGame, stance: Stance, holdFrames: number, { secondsSinceJump = null as number | null, afterFrames = 60 * 6 } = {}): BasketballEvent[] {
  const events: BasketballEvent[] = []
  for (let frame = 0; frame < holdFrames; frame++) {
    events.push(...game.update(courtFrame(stance, { useHeld: true })))
  }
  events.push(...game.update(courtFrame(stance, { secondsSinceJump: () => secondsSinceJump })))
  for (let frame = 0; frame < afterFrames; frame++) {
    events.push(...game.update(courtFrame(stance)))
  }
  return events
}

describe('balls on the court', () => {
  it('stay where they stop, made or missed, and never count again', () => {
    const game = new BasketballGame()
    shoot(game, SHORT_MAKE, SHORT_HOLD_FRAMES)
    shoot(game, SHORT_MISS, SHORT_HOLD_FRAMES)
    expect(game.looseBallCount).toBe(2)
    expect(game.ballPosition).toBeNull()
    const settled = game.ballPositions.map((position) => [...position])
    for (const position of settled) {
      expect(position[1]).toBeCloseTo(BALL_RADIUS, 3)
    }
    const later = shoot(game, SHORT_MISS, 0, { afterFrames: 60 * 10 })
    // Ten more seconds of play move neither of them, and nothing more is judged.
    expect(game.ballPositions.slice(0, 2).map((position) => [...position])).toEqual(settled)
    expect(later.filter((event) => event.kind === 'made').length).toBe(0)
  })

  it('are cleared on request, while a shot still in the air keeps flying and is judged', () => {
    const game = new BasketballGame()
    shoot(game, SHORT_MAKE, SHORT_HOLD_FRAMES)
    shoot(game, SHORT_MAKE, SHORT_HOLD_FRAMES, { afterFrames: 20 })
    expect(game.ballPosition).not.toBeNull()
    expect(game.clearBalls()).toBe(1)
    expect(game.looseBallCount).toBe(0)
    const events = shoot(game, SHORT_MAKE, 0, { afterFrames: 60 * 4 })
    expect(events).toContainEqual({ kind: 'made', streak: 2, points: 2 })
    expect(game.looseBallCount).toBe(1)
    expect(game.clearBalls()).toBe(1)
    expect(game.ballPositions).toHaveLength(0)
  })

  it(`keep at most ${MAX_LOOSE_BALLS} on the court, taking away the oldest`, () => {
    const game = new BasketballGame()
    for (let shot = 0; shot < MAX_LOOSE_BALLS + 6; shot++) {
      shoot(game, SHORT_MISS, SHORT_HOLD_FRAMES, { afterFrames: 60 * 3 })
    }
    expect(game.looseBallCount).toBe(MAX_LOOSE_BALLS)
  })
})

describe('3-pointers', () => {
  const BEHIND_THE_LINE: Vec3Tuple = [RIM[0], 0, RIM[2] + THREE_POINT_DISTANCE + 0.5]

  /** The full-power jump shot from behind the line that goes in, by pitch. */
  function jumpShotMake(): { stance: Stance; events: BasketballEvent[] } | null {
    for (let pitch = 0.3; pitch <= 1.1; pitch += 0.01) {
      const stance: Stance = { ...lookingAt(BEHIND_THE_LINE, RIM), pitch }
      const events = shoot(new BasketballGame(), stance, FULL_CHARGE_SECONDS * 60, { secondsSinceJump: 0 })
      if (events.some((event) => event.kind === 'made')) {
        return { stance, events }
      }
    }
    return null
  }

  it('count three points for a jump shot from behind the dashed line, released on take-off', () => {
    const make = jumpShotMake()
    expect(make).not.toBeNull()
    expect(make!.events).toContainEqual({ kind: 'made', streak: 1, points: 3 })
    const release = make!.events.find((event) => event.kind === 'released')
    expect(release).toMatchObject({ kind: 'released', jump: { timing: 1 } })
    expect(release?.kind === 'released' && release.charge).toBeCloseTo(1, 6)
  })

  it('fall short as a set shot or a late release, with the same aim and power', () => {
    const { stance } = jumpShotMake()!
    for (const secondsSinceJump of [null, 0.2, 0.33]) {
      const events = shoot(new BasketballGame(), stance, FULL_CHARGE_SECONDS * 60, { secondsSinceJump })
      expect(events.some((event) => event.kind === 'made'), `released ${secondsSinceJump} s into a jump`).toBe(false)
    }
  })
})

describe("the player's jump clock", () => {
  it('counts simulated seconds from take-off, and stops on landing or a teleport', () => {
    const floor = makeBoxCollider({ center: [0, -0.5, 0], size: [40, 1, 40] })
    const player = new PlayerController(new ColliderWorld([floor]))
    player.teleport(0, 0, 0)
    const still = { strafe: 0, forward: 0, sprint: false }
    for (let step = 0; step < 30; step++) {
      player.update(DEFAULT_TUNING.fixedStep, still, 0)
    }
    expect(player.secondsSinceJump).toBeNull()
    player.requestJump()
    player.update(DEFAULT_TUNING.fixedStep, still, 0)
    expect(player.secondsSinceJump).toBeCloseTo(DEFAULT_TUNING.fixedStep, 9)
    player.update(0.1, still, 0)
    expect(player.secondsSinceJump).toBeCloseTo(DEFAULT_TUNING.fixedStep * 13, 9)
    for (let step = 0; step < 120; step++) {
      player.update(DEFAULT_TUNING.fixedStep, still, 0)
    }
    expect(player.grounded).toBe(true)
    expect(player.secondsSinceJump).toBeNull()
    player.requestJump()
    player.update(DEFAULT_TUNING.fixedStep * 3, still, 0)
    expect(player.secondsSinceJump).not.toBeNull()
    player.teleport(0, 0, 0)
    expect(player.secondsSinceJump).toBeNull()
  })
})
