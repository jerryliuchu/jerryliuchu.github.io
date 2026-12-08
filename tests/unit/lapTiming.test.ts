import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const frames = vi.hoisted((): ((state: unknown, delta: number) => void)[] => [])
vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    frames.push(callback)
  },
  useThree: () => ({}),
}))
vi.mock('../../src/lab/audio/sound', () => ({ sound: { play: () => {}, unlock: () => {}, setMuted: () => {}, setPaused: () => {} } }))

import { DEFAULT_TUNING, RUNNING_SHOES_MULTIPLIER, type PlayerController } from '../../src/lab/physics/playerController'
import { LAP_RING_RADIUS, LAP_RINGS } from '../../src/lab/placements'
import { placePlayer, runtime } from '../../src/lab/runtime'
import { LapSystem } from '../../src/lab/systems/Challenges'
import { LapTimer, shortestLapSeconds, type LapEvent, type TimedPlayer } from '../../src/lab/systems/courseTiming'
import { useGameStore } from '../../src/state/gameStore'
import { markTampered, resetIntegrityForTests } from '../../src/state/integrity'
import { jitteryFrames, labWorld, lapBot, lapRoute, playerAt, ringPoint, SPRINT, yawToward, type Point } from './support/courses-lab'
import { mountFrameSystem, startRecordedVisit } from './support/courses-store'

const STEP = DEFAULT_TUNING.fixedStep
/** How far from a ring's center the body's center may cross its plane and still go through: its side within the rim. */
const OPENING = LAP_RING_RADIUS - DEFAULT_TUNING.radius

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {})
  resetIntegrityForTests()
})

afterEach(() => {
  runtime.player = null
  vi.restoreAllMocks()
})

/** A player a test moves step by step along straight lines. */
class WalkedPlayer implements TimedPlayer {
  readonly position = { x: 0, y: 0, z: 0 }
  grounded = true
  groundTag: string | null = null
  steps = 0
  teleports = 0
  readonly tuning = DEFAULT_TUNING

  constructor(at: Point, readonly timer: { current: LapTimer | null } = { current: null }) {
    this.position.x = at[0]
    this.position.z = at[1]
  }

  /** Walks to `to` in 0.1 m steps (a shoe sprint's step), feet at `feetY`, and returns what the timer reported. */
  walkTo(to: Point, feetY = 0, tampered = false): LapEvent[] {
    const timer = this.timer.current ?? (this.timer.current = new LapTimer(this))
    const events: LapEvent[] = []
    const [fromX, fromZ] = [this.position.x, this.position.z]
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - fromX, to[1] - fromZ) / 0.1))
    for (let step = 1; step <= steps; step++) {
      this.position.x = fromX + ((to[0] - fromX) * step) / steps
      this.position.z = fromZ + ((to[1] - fromZ) * step) / steps
      this.position.y = feetY
      this.steps += 1
      const event = timer.step(tampered)
      if (event !== null) {
        events.push(event)
      }
    }
    return events
  }
}

/** A walk through ring `index`'s plane, 1 m either side of it, `out` meters out from its center. */
function through(index: number, out: number, direction: 1 | -1 = 1): [Point, Point] {
  return [ringPoint(index, -direction, out), ringPoint(index, direction, out)]
}

describe('a lap ring counts', () => {
  it('when the body goes through its opening in the lap direction, and not beside, over or backward through it', () => {
    for (const out of [0, OPENING - 0.01, -(OPENING - 0.01)]) {
      const [before, after] = through(0, out)
      const player = new WalkedPlayer(before)
      expect(player.walkTo(after)).toEqual([{ kind: 'started' }])
    }
    // Beside the ring (the old detection box reached 1.3 m out, past the rim at 1.25 m), or over it.
    for (const [out, feetY] of [[OPENING + 0.02, 0], [-(OPENING + 0.02), 0], [-1.29, 0], [1.29, 0], [0, 1.8]] as const) {
      const [before, after] = through(0, out)
      expect(new WalkedPlayer(before).walkTo(after, feetY)).toEqual([])
    }
    // A jump through it still counts: feet at a jump's peak keep the body's center inside the ring.
    const [before, after] = through(0, 0)
    expect(new WalkedPlayer(before).walkTo(after, DEFAULT_TUNING.jumpSpeed ** 2 / (2 * DEFAULT_TUNING.gravity))).toEqual([{ kind: 'started' }])
    // Backward: a hint, and no lap.
    const [backBefore, backAfter] = through(0, 0, -1)
    expect(new WalkedPlayer(backBefore).walkTo(backAfter)).toEqual([{ kind: 'wrongWay', ring: 0 }])
  })

  it('in order: a ring out of turn is ignored', () => {
    const [start, afterZero] = through(0, 0)
    const player = new WalkedPlayer(start)
    const events = player.walkTo(afterZero)
    const [beforeTwo, afterTwo] = through(2, 0)
    events.push(...player.walkTo(beforeTwo), ...player.walkTo(afterTwo))
    expect(events).toEqual([{ kind: 'started' }])
  })

  it('a lap ends back through ring 0, timed by the steps between the two passes', () => {
    const [start, afterZero] = through(0, 0)
    const player = new WalkedPlayer(start)
    const events = player.walkTo(afterZero)
    const startedAt = player.steps - 10
    for (let ring = 1; ring < LAP_RINGS.length; ring++) {
      events.push(...player.walkTo(through(ring, 0)[0]), ...player.walkTo(through(ring, 0)[1]))
    }
    events.push(...player.walkTo(start), ...player.walkTo(afterZero))
    expect(events.map((event) => event.kind)).toEqual(['started', 'passed', 'passed', 'passed', 'passed', 'passed', 'passed', 'passed', 'finished'])
    // Both passes happen on the 10th step of a 20-step walk through ring 0.
    const finished = events.at(-1)
    expect(finished?.kind === 'finished' && finished.seconds).toBeCloseTo((player.steps - 10 - startedAt) * STEP, 9)
  })

  it('a teleport or a tampered visit voids the lap under way', () => {
    const [start, afterZero] = through(0, 0)
    const teleported = new WalkedPlayer(start)
    teleported.walkTo(afterZero)
    teleported.teleports += 1
    expect(teleported.walkTo(through(1, 0)[1])).toEqual([{ kind: 'voided', reason: 'teleport' }])

    const tampered = new WalkedPlayer(start)
    tampered.walkTo(afterZero)
    expect(tampered.walkTo(through(1, 0)[0], 0, true)).toEqual([{ kind: 'voided', reason: 'tampered' }])
    // A tampered visit starts no lap at all.
    expect(new WalkedPlayer(start).walkTo(afterZero, 0, true)).toEqual([{ kind: 'voided', reason: 'tampered' }])
  })
})

describe('the shortest possible lap', () => {
  it('is the loop through the innermost crossing of every ring, at the shoes’ top speed: 37.35 m, about 3.10 s', () => {
    const innermost = lapRoute(() => -OPENING)
    let length = 0
    innermost.forEach((point, index) => {
      const next = innermost[(index + 1) % innermost.length]!
      length += Math.hypot(next[0] - point[0], next[1] - point[1])
    })
    expect(length).toBeCloseTo(37.35, 2)
    const topSpeed = DEFAULT_TUNING.sprintSpeed * RUNNING_SHOES_MULTIPLIER
    expect(shortestLapSeconds()).toBeCloseTo(length / topSpeed - STEP, 9)
    expect(shortestLapSeconds()).toBeCloseTo(3.104, 3)
  })
})

/** Laps the real lab with a bot through `route`, timed by a LapTimer on the player's steps; returns each lap's time. */
function botLaps(route: Point[], frameSeconds: (frame: number) => number, laps = 1, edit?: (frame: number) => void): number[] {
  const times: number[] = []
  let frame = 0
  const bot = lapBot(labWorld(), route, {
    frameSeconds: (index) => {
      frame = index
      return frameSeconds(index)
    },
    beforeFrame: () => edit?.(frame),
    done: () => times.length >= laps,
    maxFrames: 30 * 240,
  })
  const timer = new LapTimer(bot.player)
  bot.player.addStepListener(() => {
    const event = timer.step(false)
    if (event?.kind === 'finished') {
      times.push(event.seconds)
    }
  })
  bot.run()
  return times
}

const RATES: [string, (frame: number) => number][] = [
  ['30 Hz', () => 1 / 30],
  ['60 Hz', () => 1 / 60],
  ['120 Hz', () => 1 / 120],
  ['144 Hz', () => 1 / 144],
  ['240 Hz', () => 1 / 240],
  ['60 Hz ± 3 ms', jitteryFrames(60, 0.003)],
]

describe('laps on the real lab floor', () => {
  it.each(RATES)('through the ring centers and hugging the inside of the openings both count, never under the floor, at %s', (_, frameSeconds) => {
    const centers = botLaps(lapRoute(() => 0), frameSeconds, 2)
    const inside = botLaps(lapRoute(() => -(OPENING - 0.1)), frameSeconds, 2)
    expect(centers).toHaveLength(2)
    expect(inside).toHaveLength(2)
    for (const seconds of [...centers, ...inside]) {
      expect(seconds).toBeGreaterThan(shortestLapSeconds())
      // A whole number of steps.
      expect(seconds / STEP).toBeCloseTo(Math.round(seconds / STEP), 6)
    }
    // The inside line is the fast one, within a few tenths of the bound.
    expect(Math.min(...inside)).toBeLessThan(shortestLapSeconds() + 0.35)
    expect(Math.min(...inside)).toBeLessThan(Math.min(...centers))
  })

  it('cutting beside the rings (the old 1.3 m box) or skipping one never completes a lap', () => {
    expect(botLaps(lapRoute(() => -1.25), () => 1 / 120)).toEqual([])
    const skipRing3 = lapRoute(() => 0).map((point, index): Point => (index === 3 ? ringPoint(3, 0, 3) : point))
    expect(botLaps(skipRing3, () => 1 / 120)).toEqual([])
  })

  it('negative and NaN frames, runtime.time edits and stalls leave a lap no shorter than the steps it took', () => {
    const route = lapRoute(() => -(OPENING - 0.1))
    const steady = botLaps(route, () => 1 / 60)
    const rewound = botLaps(route, (frame) => (frame % 9 === 4 ? -30 : frame % 13 === 6 ? Number.NaN : 1 / 60), 1, (frame) => {
      if (frame % 17 === 0) {
        runtime.time = -runtime.time * 1000
      }
    })
    // Frames with no time in them move nothing, so the run is the same run.
    expect(rewound).toEqual(steady)
    for (let stalled = 0; stalled < 300; stalled += 7) {
      for (const seconds of botLaps(route, (frame) => (frame === stalled ? 0.15 : 1 / 60))) {
        expect(seconds).toBeGreaterThan(shortestLapSeconds())
      }
    }
  })
})

describe('the real LapSystem', () => {
  function shodVisit(): { log: ReturnType<typeof startRecordedVisit>; frame: () => void } {
    const log = startRecordedVisit()
    useGameStore.getState().setShoesOn(true)
    const lapFrame = mountFrameSystem(LapSystem, frames)
    return { log, frame: () => lapFrame({}, 0) }
  }

  function run(route: Point[], visit: ReturnType<typeof shodVisit>, laps: number, onStep?: (player: PlayerController) => void): void {
    const bot = lapBot(labWorld(), route, {
      frameSeconds: () => 1 / 60,
      beforeFrame: visit.frame,
      done: () => visit.log.records.length >= laps || visit.log.toasts.some((text) => /cancelled|not timed/.test(text)),
      maxFrames: 20 * 60,
    })
    runtime.player = bot.player
    if (onStep !== undefined) {
      bot.player.addStepListener(onStep)
    }
    bot.run()
  }

  it('records each lap with its time, and shows the next ring', () => {
    const visit = shodVisit()
    const checkpoints: number[] = []
    const unsubscribe = useGameStore.subscribe((state, previous) => {
      if (state.lap !== null && state.lap.nextCheckpoint !== previous.lap?.nextCheckpoint) {
        checkpoints.push(state.lap.nextCheckpoint)
      }
    })
    run(lapRoute(() => 0), visit, 2)
    unsubscribe()
    expect(visit.log.records.map((record) => record.id)).toEqual(['lap', 'lap'])
    for (const { value } of visit.log.records) {
      expect(value).toBeGreaterThan(shortestLapSeconds())
    }
    expect(visit.log.toasts[0]).toMatch(/^Lap: \d\.\d s · new best!$/)
    expect(checkpoints.slice(0, 9)).toEqual([1, 2, 3, 4, 5, 6, 7, 0, 1])
  })

  it('says so when the runner goes the wrong way through the next ring', () => {
    const visit = shodVisit()
    const [from, to] = [ringPoint(0, 6, 0), ringPoint(0, -6, 0)]
    const player = playerAt(labWorld(), [from[0], 0, from[1]], RUNNING_SHOES_MULTIPLIER)
    runtime.player = player
    for (let frame = 0; frame < 90; frame++) {
      visit.frame()
      player.update(1 / 60, SPRINT, yawToward(player.position.x, player.position.z, to[0], to[1]))
    }
    expect(visit.log.records).toEqual([])
    expect(visit.log.toasts).toEqual(['Wrong way! Turn around for the next ring.'])
  })

  it('cancels a lap on a teleport, and times none once the visit is marked as tampered', () => {
    const teleported = shodVisit()
    run(lapRoute(() => 0), teleported, 1, (player) => {
      if (player.steps === 200) {
        placePlayer({ position: [...LAP_RINGS[0]!.position], yaw: 0, pitch: 0 })
      }
    })
    expect(teleported.log.records).toEqual([])
    expect(teleported.log.toasts.at(-1)).toBe('Lap cancelled: traveling stops the clock.')

    const tampered = shodVisit()
    run(lapRoute(() => 0), tampered, 1, (player) => {
      if (player.steps === 200) {
        markTampered('speed', { test: true })
      }
    })
    expect(tampered.log.records).toEqual([])
    expect(tampered.log.toasts.at(-1)).toBe('Lap not timed on this visit.')
  })
})
