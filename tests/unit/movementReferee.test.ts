import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MovementReferee } from '../../src/lab/anticheat/movementReferee'
import { DEFAULT_TUNING, PlayerController, type MoveIntent } from '../../src/lab/physics/playerController'
import { isTampered, resetIntegrityForTests, tamperReason } from '../../src/state/integrity'
import { labWorld } from './support/courses-lab'
import { FRAME_PATTERNS, runFuzzCase } from './support/physics-fuzz'

const { fixedStep } = DEFAULT_TUNING
const STILL: MoveIntent = { strafe: 0, forward: 0, sprint: false }
const SPRINT: MoveIntent = { strafe: 0, forward: 1, sprint: true }
/** The atrium floor beside the holo-map table, with room to run. */
const ATRIUM_FLOOR: [number, number, number] = [0, 0.02, 6]

beforeEach(() => {
  resetIntegrityForTests()
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** A settled player on the real lab with a referee judging its every step, as the game loop sets it up. */
function refereedPlayer(at: [number, number, number] = ATRIUM_FLOOR, { shoes = false } = {}) {
  const player = new PlayerController(labWorld())
  player.setRunningShoes(shoes)
  player.teleport(...at)
  for (let step = 0; step < 120; step++) {
    player.update(fixedStep, STILL, 0)
  }
  const referee = new MovementReferee(player)
  player.addStepListener(() => referee.judgeStep())
  return { player, referee }
}

/** Runs `seconds` at 60 fps, calling `cheat` before every frame and every fixed step inside it. */
function play(player: PlayerController, seconds: number, intent: MoveIntent, cheat: (player: PlayerController) => void = () => {}) {
  const stopCheating = player.addStepListener(cheat)
  let highest = Number.NEGATIVE_INFINITY
  for (let frame = 0; frame < seconds * 60; frame++) {
    cheat(player)
    player.update(1 / 60, intent, 0)
    highest = Math.max(highest, player.position.y)
  }
  stopCheating()
  return { highest }
}

describe('honest play', () => {
  it('is never judged a cheat: seeded fuzz on the real lab at every frame pattern, shoes on and off, ledges, falls and fast travel', () => {
    let runs = 0
    for (let seed = 1; seed <= 420; seed++) {
      const run = runFuzzCase(seed, 6, (player) => {
        const referee = new MovementReferee(player)
        player.addStepListener(() => referee.judgeStep())
        return { beforeTeleport: ([x, y, z]) => referee.allowTeleport({ x, y, z }) }
      })
      if (run === null) {
        continue
      }
      runs += 1
      if (isTampered()) {
        throw new Error(`seed ${seed} (${run.pattern}, shoes ${run.shoes}, ${run.anchor}) was judged a cheat: ${tamperReason()}`)
      }
    }
    expect(runs).toBeGreaterThan(250)
    expect(new Set(FRAME_PATTERNS).size).toBe(7)
  }, 120_000)

  it('lets a shoe sprint, jumps and the game’s own teleports through', () => {
    const { player, referee } = refereedPlayer(ATRIUM_FLOOR, { shoes: true })
    play(player, 1.5, SPRINT, (moving) => {
      if (moving.grounded) {
        moving.requestJump()
      }
    })
    referee.allowTeleport({ x: 0, y: 0.3, z: -20 })
    player.teleport(0, 0.3, -20)
    play(player, 0.5, STILL)
    expect(isTampered()).toBe(false)
  })
})

describe('cheats', () => {
  it('puts a player launched upward every step (a breakpoint writing velocity.y) back on the ground', () => {
    const { player } = refereedPlayer()
    const { highest } = play(player, 2, STILL, (flying) => {
      flying.velocity.y = 8
    })
    expect(highest).toBeLessThan(0.2)
    expect(tamperReason()).toBe('flight')
  })

  it('catches a slower float that stays under the jump speed once it climbs past a jump’s height', () => {
    const { player } = refereedPlayer()
    const { highest } = play(player, 3, STILL, (floating) => {
      floating.velocity.y = DEFAULT_TUNING.jumpSpeed
    })
    expect(highest).toBeLessThan(1.7)
    expect(tamperReason()).toBe('flight')
  })

  it('catches a speed hack that moves the player faster than any sprint', () => {
    const { player } = refereedPlayer()
    const start = { ...player.position }
    play(player, 1, STILL, (racing) => {
      racing.position.z -= 0.25
    })
    expect(tamperReason()).toBe('speed')
    expect(Math.hypot(player.position.x - start.x, player.position.z - start.z)).toBeLessThan(4)
  })

  it('catches a teleport the game did not make, and undoes it', () => {
    const { player } = refereedPlayer()
    player.teleport(0, 4.42, -11)
    play(player, 0.2, STILL)
    expect(tamperReason()).toBe('teleport')
    expect(player.position.z).toBeCloseTo(ATRIUM_FLOOR[2], 1)
  })

  it('catches a position made non-finite', () => {
    const { player, referee } = refereedPlayer()
    player.position.y = Number.NaN
    referee.judgeStep()
    expect(tamperReason()).toBe('state')
    expect(Number.isFinite(player.position.y)).toBe(true)
  })
})
