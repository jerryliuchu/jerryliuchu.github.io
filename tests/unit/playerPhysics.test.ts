/**
 * The player's physics on the real lab: no honest input, at any frame rate, flies (rises above a jump's reach), jumps
 * twice before landing, gets launched by a ledge's edge, or flickers between a low top and the floor beside it.
 */
import { describe, expect, it } from 'vitest'
import { capsuleBoxContact, footprintOverlapsTop } from '../../src/lab/physics/capsule'
import { ColliderWorld, makeBoxCollider, type BoxCollider, type BoxColliderSpec } from '../../src/lab/physics/colliders'
import { DEFAULT_TUNING, PlayerController, type MoveIntent } from '../../src/lab/physics/playerController'
import { HOBBY_PLACES, inWing } from '../../src/lab/placements'
import { COURSE_IDS, coursePadBox } from '../../src/lab/world/courses'
import { labColliders, labWorld } from './support/courses-lab'
import { FRAME_PATTERNS, frameSeconds, MAX_LEGIT_RISE, runFuzzCase, seededRandom, SINGLE_JUMP_APEX, watchFlight, type FuzzCase } from './support/physics-fuzz'

const { fixedStep, gravity, jumpSpeed, radius } = DEFAULT_TUNING
const FLOOR: BoxColliderSpec = { center: [0, -0.5, 0], size: [200, 1, 200] }
const SPRINT: MoveIntent = { strafe: 0, forward: 1, sprint: true }
const WALK: MoveIntent = { strafe: 0, forward: 1, sprint: false }
const STILL: MoveIntent = { strafe: 0, forward: 0, sprint: false }
/** Seeds 1…N; `PHYSICS_FUZZ_SEEDS=20000 npx vitest run tests/unit/playerPhysics.test.ts` runs a larger sweep. */
const FUZZ_SEEDS = Number(process.env.PHYSICS_FUZZ_SEEDS ?? 1400)

function playerOn(world: ColliderWorld, at: readonly [number, number, number], shoes = false): PlayerController {
  const player = new PlayerController(world)
  player.setRunningShoes(shoes)
  player.teleport(at[0], at[1], at[2])
  for (let step = 0; step < 30; step++) {
    player.update(fixedStep, STILL, 0)
  }
  return player
}

function yawToward(from: readonly number[], to: readonly number[]): number {
  return Math.atan2(-(to[0]! - from[0]!), -(to[2]! - from[2]!))
}

describe('seeded fuzz on the real lab', () => {
  it(`no run flies, air-jumps, gets kicked upward or pops through geometry (seeds 1–${FUZZ_SEEDS})`, { timeout: 600_000 }, () => {
    const cases: FuzzCase[] = []
    for (let seed = 1; seed <= FUZZ_SEEDS; seed++) {
      const run = runFuzzCase(seed)
      if (run !== null) {
        cases.push(run)
      }
    }
    const worst = (pick: (run: FuzzCase) => number) => cases.reduce((best, run) => (pick(run) > pick(best) ? run : best))
    const highest = worst((run) => run.report.maxRise)
    const kicked = worst((run) => run.report.biggestKick)
    console.info('physics fuzz', {
      runs: cases.length,
      steps: cases.reduce((total, run) => total + run.report.steps, 0),
      worstRise: { seed: highest.seed, rise: highest.report.maxRise, limit: MAX_LEGIT_RISE },
      biggestKick: { seed: kicked.seed, kick: kicked.report.biggestKick },
    })
    expect(cases.length).toBeGreaterThan(FUZZ_SEEDS / 2)
    expect(new Set(cases.map((run) => run.pattern))).toEqual(new Set(FRAME_PATTERNS))
    expect(new Set(cases.map((run) => run.shoes))).toEqual(new Set([false, true]))
    expect(cases.filter((run) => run.report.maxRise > MAX_LEGIT_RISE).map((run) => run.seed)).toEqual([])
    expect(cases.filter((run) => run.report.airJumps > 0).map((run) => run.seed)).toEqual([])
    expect(cases.filter((run) => run.report.biggestKick > 0.05).map((run) => run.seed)).toEqual([])
    expect(cases.filter((run) => run.report.bigUpwardPushes > 0).map((run) => run.seed)).toEqual([])
    expect(cases.filter((run) => run.report.axisInsideBox > 0).map((run) => run.seed)).toEqual([])
    // Honest jumps still reach their full designed height somewhere in the lab.
    expect(highest.report.maxRise).toBeGreaterThan(SINGLE_JUMP_APEX)
  })
})

describe('jumping into a low ledge (the crash-mat curb launch)', () => {
  const mat = labColliders().find((box) => Math.abs(box.top - 0.3) < 1e-6 && box.hx === 4 && box.hz === 1.5)!
  // The aisle between the foam pit and the climbing wall, running into the mat's side.
  const start = inWing('hobbies', [1.5, 0, -43.3])
  const toward = inWing('hobbies', [-12, 0, -43.3])
  const edge = inWing('hobbies', [HOBBY_PLACES.climbingWall.right, 0, -43.3])

  /** The highest the feet get, over a sweep of how close to the mat's side the jump is pressed. */
  function highestLaunch(shoes: boolean, intent: MoveIntent, fps: number): { peak: number; takeoffSpeeds: number[] } {
    let peak = 0
    const takeoffSpeeds: number[] = []
    for (let jumpAt = 0; jumpAt <= 1.2; jumpAt += 0.01) {
      const player = playerOn(labWorld(), start, shoes)
      const yaw = yawToward(start, toward)
      let jumpedOnStep: number | null = null
      player.onJump = () => {
        jumpedOnStep = player.steps + 1
      }
      player.addStepListener(() => {
        peak = Math.max(peak, player.position.y)
        if (player.steps === jumpedOnStep) {
          takeoffSpeeds.push(player.velocity.y)
        }
      })
      let pressed = false
      for (let frame = 0; frame < fps * 2; frame++) {
        if (!pressed && player.grounded && player.position.y < 0.01 && Math.hypot(player.position.x - edge[0], player.position.z - edge[2]) < jumpAt) {
          player.requestJump()
          pressed = true
        }
        player.update(1 / fps, intent, yaw)
      }
    }
    return { peak, takeoffSpeeds }
  }

  it('peaks no higher than the mat plus a jump and the ledge assist, with or without the shoes, at any frame rate', () => {
    expect(mat).toBeDefined()
    const limit = mat.top + SINGLE_JUMP_APEX + DEFAULT_TUNING.ledgeAssistHeight + 0.02
    const peaks: Record<string, number> = {}
    for (const shoes of [false, true]) {
      for (const [name, intent] of [['sprint', SPRINT], ['walk', WALK]] as const) {
        for (const fps of [60, 120, 144]) {
          const { peak, takeoffSpeeds } = highestLaunch(shoes, intent, fps)
          peaks[`${shoes ? 'shoes' : 'no shoes'} ${name} ${fps}`] = Number(peak.toFixed(3))
          expect(peak).toBeLessThanOrEqual(limit)
          // The take-off step leaves exactly a jump's speed minus one step of gravity: the mat adds nothing to it.
          expect(Math.max(...takeoffSpeeds)).toBeLessThanOrEqual(jumpSpeed - gravity * fixedStep + 1e-9)
        }
      }
    }
    console.info('crash mat curb launch: highest feet', { limit, peaks })
  })
})

describe('grazing a thin slab’s edge on a running jump', () => {
  // A 0.28 m slab with its top 0.8 m up: a sprinter passing its corner meets the edge at a slant.
  const world = new ColliderWorld([makeBoxCollider(FLOOR), makeBoxCollider({ center: [0, 0.8 - 0.14, 0], size: [1.3, 0.28, 1.3] })])

  function peakOfJump(shoes: boolean, angle: number, lateral: number, takeoff: number): number {
    const yaw = (angle * Math.PI) / 180
    const [alongX, alongZ] = [-Math.sin(yaw), -Math.cos(yaw)]
    const start = [-alongX * 10 + alongZ * lateral, 0, -alongZ * 10 - alongX * lateral] as const
    const player = playerOn(world, start, shoes)
    let peak = 0
    let jumped = false
    for (let step = 0; step < 360 && !(jumped && player.grounded); step++) {
      if (!jumped && 10 - ((player.position.x - start[0]) * alongX + (player.position.z - start[2]) * alongZ) <= takeoff) {
        player.requestJump()
        jumped = true
      }
      player.update(fixedStep, SPRINT, yaw)
      peak = Math.max(peak, player.position.y)
    }
    return peak
  }

  it('never lifts the feet past a jump’s reach, with or without the shoes', () => {
    for (const shoes of [false, true]) {
      let highest = 0
      for (let angle = 0; angle <= 60; angle += 15) {
        for (let lateral = -1.2; lateral <= 1.2 + 1e-9; lateral += 0.15) {
          for (let takeoff = 0.5; takeoff <= 4.5 + 1e-9; takeoff += 0.25) {
            highest = Math.max(highest, peakOfJump(shoes, angle, lateral, takeoff))
          }
        }
      }
      console.info('grazing jump peak', { shoes, highest, designedPeak: SINGLE_JUMP_APEX })
      expect(highest).toBeLessThanOrEqual(MAX_LEGIT_RISE)
    }
  })
})

describe('a rising player brushing a ledge’s rim', () => {
  it('cannot jump again before landing, through the jump buffer or coyote time', () => {
    const boxTop = 0.9
    const world = new ColliderWorld([makeBoxCollider(FLOOR), makeBoxCollider({ center: [0, boxTop / 2, -4], size: [3, boxTop, 2] })])
    let highest = 0
    let runs = 0
    for (let jumpAt = 0; jumpAt <= 3; jumpAt += 0.05) {
      for (let tapGapFrames = 2; tapGapFrames <= 24; tapGapFrames++) {
        const player = playerOn(world, [0, 0, 4], true)
        const report = watchFlight(player, world)
        player.addStepListener(() => {
          highest = Math.max(highest, player.position.y)
        })
        let firstTapFrame: number | null = null
        for (let frame = 0; frame < 120; frame++) {
          if (firstTapFrame === null && player.grounded && player.position.z + 3 < jumpAt) {
            player.requestJump()
            firstTapFrame = frame
          } else if (firstTapFrame !== null && frame === firstTapFrame + tapGapFrames) {
            player.requestJump()
          }
          player.update(1 / 60, SPRINT, 0)
        }
        runs += 1
        expect(report.airJumps).toBe(0)
      }
    }
    console.info('double taps at a 0.9 m box', { runs, highest, landThenJump: boxTop + SINGLE_JUMP_APEX })
    // Landing on the box and jumping again from its top is the highest honest route.
    expect(highest).toBeLessThanOrEqual(boxTop + SINGLE_JUMP_APEX + 0.01)
  })
})

describe('walking onto a low step', () => {
  const step = makeBoxCollider({ center: [0, 0.15, -13], size: [4, 0.3, 20] })
  const world = new ColliderWorld([makeBoxCollider(FLOOR), step])

  it.each(FRAME_PATTERNS)('never drops back to the floor or sinks into the edge at %s fps', (pattern) => {
    for (const intent of [WALK, SPRINT]) {
      for (const lateral of [-1, 0, 0.7]) {
        const player = playerOn(world, [lateral, 0, 0])
        const heights: number[] = []
        let deepestOnFloor = 0
        player.addStepListener(() => {
          heights.push(player.position.y)
          const hit = capsuleBoxContactAt(player, step)
          if (hit !== null && player.position.y < 0.01) {
            deepestOnFloor = Math.max(deepestOnFloor, hit)
          }
        })
        const random = seededRandom(7)
        for (let time = 0; time < 1.5; ) {
          const delta = frameSeconds(pattern, random)
          player.update(delta, intent, 0)
          time += delta
        }
        const drops = heights.filter((y, index) => index > 0 && heights[index - 1]! > 0.29 && y < 0.01).length
        expect(drops).toBe(0)
        expect(deepestOnFloor).toBeLessThan(0.002)
        expect(player.position.y).toBeCloseTo(step.top, 5)
      }
    }
  })
})

function capsuleBoxContactAt(player: PlayerController, box: BoxCollider): number | null {
  const contact = { nx: 0, ny: 0, nz: 0, depth: 0 }
  return capsuleBoxContact(player.position.x, player.position.y, player.position.z, DEFAULT_TUNING, box, contact)?.depth ?? null
}

describe('standing at a low pad’s edge', () => {
  // A 6 cm pad like the course pads, its +x edge at x = 1.
  const pad = makeBoxCollider({ center: [0, 0.03, 0], size: [2, 0.06, 2], tag: 'pad' })
  const world = new ColliderWorld([makeBoxCollider(FLOOR), pad])

  it('stays put, on the pad or on the floor, wherever along the edge the player stops', () => {
    const stops: number[] = []
    for (let walkSeconds = 0.5; walkSeconds <= 9; walkSeconds += 0.25) {
      const player = playerOn(world, [0, pad.top + 0.01, 0])
      // A slow creep toward +x (yaw −π/2 faces +x), so the player stops within a few millimeters of where they let go.
      for (let step = 0; step < walkSeconds * 120; step++) {
        player.update(fixedStep, { strafe: 0, forward: 0.05, sprint: false }, -Math.PI / 2)
      }
      for (let step = 0; step < 30; step++) {
        player.update(fixedStep, STILL, 0)
      }
      const restingTag = player.groundTag
      const restingY = player.position.y
      let changes = 0
      player.addStepListener(() => {
        changes += player.groundTag === restingTag && Math.abs(player.position.y - restingY) < 1e-9 && player.grounded ? 0 : 1
      })
      for (let step = 0; step < 240; step++) {
        player.update(fixedStep, STILL, 0)
      }
      stops.push(player.position.x - 1)
      expect(changes).toBe(0)
    }
    expect(Math.min(...stops)).toBeLessThan(0)
    expect(Math.max(...stops)).toBeGreaterThan(radius)
  })

  it('lands on the pad when placed over its rim, so a jump works right away', () => {
    for (let pastEdge = 0; pastEdge <= 0.2; pastEdge += 0.005) {
      const player = new PlayerController(world)
      let jumps = 0
      player.onJump = () => {
        jumps += 1
      }
      player.teleport(1 + pastEdge, pad.top + 0.001, 0)
      for (let step = 0; step < 12; step++) {
        player.update(fixedStep, STILL, 0)
      }
      expect(player.grounded).toBe(true)
      expect(player.groundTag).toBe('pad')
      player.requestJump()
      player.update(fixedStep, STILL, 0)
      expect(jumps).toBe(1)
    }
  })
})

describe('crossing a course pad', () => {
  it.each([60, 120, 144])('steps onto and off each course pad exactly once at %s fps', (fps) => {
    let crossings = 0
    for (const course of COURSE_IDS) {
      for (const end of ['start', 'finish'] as const) {
        const pad = coursePadBox(course, end)
        for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const along = [Math.cos(angle) * (pad.hx + 1.2), Math.sin(angle) * (pad.hx + 1.2)] as const
          const from = [pad.cx + along[0], pad.top + 0.01, pad.cz + along[1]] as const
          const to = [pad.cx - along[0], pad.top + 0.01, pad.cz - along[1]] as const
          // Only crossings with floor at the pad's level on both sides (some pads sit at a platform's edge).
          if (![from, to].every((point) => standsLevelWith(pad, point))) {
            continue
          }
          for (const intent of [WALK, SPRINT]) {
            const player = playerOn(labWorld(), from)
            let stretchesOnPad = 0
            let wasOnPad = false
            player.addStepListener(() => {
              const onPad = player.grounded && player.groundTag === pad.tag
              stretchesOnPad += onPad && !wasOnPad ? 1 : 0
              wasOnPad = onPad
            })
            const yaw = yawToward(from, to)
            for (let frame = 0; frame < fps * 1.5 && !footprintPassed(player, pad, to); frame++) {
              player.update(1 / fps, intent, yaw)
            }
            crossings += 1
            expect(`${course} ${end} ${angle.toFixed(2)}: ${stretchesOnPad}`).toBe(`${course} ${end} ${angle.toFixed(2)}: 1`)
          }
        }
      }
    }
    // Floor level with a pad on two opposite sides: all round the catwalk run's finish, and along the catwalk across
    // the maintenance run's start. The other start pads are raised, and the other finishes sit on platforms.
    expect(crossings).toBeGreaterThanOrEqual(12)
  })
})

function standsLevelWith(pad: BoxCollider, point: readonly [number, number, number]): boolean {
  const player = playerOn(labWorld(), point)
  return player.grounded && Math.abs(player.position.y - pad.bottom) < 0.01
}

/** Whether the player has walked past the pad, to within half a meter of the far point. */
function footprintPassed(player: PlayerController, pad: BoxCollider, to: readonly number[]): boolean {
  return !footprintOverlapsTop(player.position.x, player.position.z, radius, pad) && Math.hypot(player.position.x - to[0]!, player.position.z - to[2]!) < 0.5
}
