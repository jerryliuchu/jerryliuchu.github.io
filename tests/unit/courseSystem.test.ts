/**
 * The real CourseSystem in the real lab: rendered once with react-dom/server, its useFrame driven by hand in the
 * lab's frame order (CourseSystem, then GameLoop's player update), and the store's announcements recorded.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const frames = vi.hoisted((): ((state: unknown, delta: number) => void)[] => [])
vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    frames.push(callback)
  },
  useThree: () => ({}),
}))
vi.mock('../../src/lab/audio/sound', () => ({ sound: { play: () => {}, unlock: () => {}, setMuted: () => {}, setPaused: () => {} } }))

import { ColliderWorld, type BoxCollider } from '../../src/lab/physics/colliders'
import { DEFAULT_TUNING, RUNNING_SHOES_MULTIPLIER, type MoveIntent, type PlayerController } from '../../src/lab/physics/playerController'
import { toWorld, wingFrame } from '../../src/lab/layout'
import { CATWALK_COURSE } from '../../src/lab/placements'
import { clampFrameDelta, placePlayer, runtime } from '../../src/lab/runtime'
import { CourseSystem } from '../../src/lab/systems/Challenges'
import { SETTLE_STEPS, standsOn } from '../../src/lab/systems/courseTiming'
import { COURSE_IDS, coursePadBox, type CourseId } from '../../src/lab/world/courses'
import { useGameStore } from '../../src/state/gameStore'
import { markTampered, resetIntegrityForTests } from '../../src/state/integrity'
import {
  driveCourseBot,
  FAST_PLANS,
  fullRoutePlan,
  jitteryFrames,
  labColliders,
  labCourse,
  labWorld,
  playerAt,
  STILL,
  WALK,
  SPRINT,
  watchRunSteps,
  type CoursePlan,
  type LabCourse,
} from './support/courses-lab'
import { countMatching, mountFrameSystem, startRecordedVisit, type StoreLog } from './support/courses-store'

/**
 * Slowest legit times the tests accept as plausible floors: well below the fastest unshod bot runs found under step
 * timing (catwalks 2.24 s, maintenance 2.67 s, training 2.40 s), since a skilled visitor can beat a bot.
 */
const COURSE_FLOORS: Record<CourseId, number> = { catwalks: 1.7, maintenance: 2.0, training: 1.9 }

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {})
  resetIntegrityForTests()
})

afterEach(() => {
  runtime.player = null
  vi.restoreAllMocks()
})

interface Visit {
  log: StoreLog
  player: PlayerController
  /** One lab frame: CourseSystem's useFrame, then the player moved by `delta` (before GameLoop's clamp). */
  frame: (delta: number, intent?: MoveIntent, yaw?: number) => void
  courseFrame: () => void
}

function visit(world: ColliderWorld, at: readonly [number, number, number], speedMultiplier = 1): Visit {
  const log = startRecordedVisit()
  const courseFrame = mountFrameSystem(CourseSystem, frames)
  const player = playerAt(world, at, speedMultiplier)
  runtime.player = player
  runtime.time = 0
  return {
    log,
    player,
    courseFrame: () => {
      courseFrame({}, 0)
      followShoes(player)
    },
    frame: (rawDelta, intent = STILL, yaw = 0) => {
      courseFrame({}, rawDelta)
      followShoes(player)
      const delta = clampFrameDelta(rawDelta)
      runtime.time += delta
      player.update(delta, intent, yaw)
    },
  }
}

/** What GameLoop does every frame before moving the player. */
function followShoes(player: PlayerController): void {
  player.setRunningShoes(useGameStore.getState().shoesOn)
}

const ARMED = /leave the pad to start the clock/
const runsStarted = (log: StoreLog) => log.courseRuns.filter((run) => run !== null).length

describe('course pads', () => {
  it('are the same boxes the lab builds for them (one source for the layout and the referee)', () => {
    const colliders = labColliders()
    for (const id of COURSE_IDS) {
      for (const end of ['start', 'finish'] as const) {
        const pad = coursePadBox(id, end)
        const built = colliders.filter((collider) => collider.tag === pad.tag)
        expect(built).toHaveLength(1)
        for (const key of ['cx', 'cy', 'cz', 'hx', 'hy', 'hz', 'cos', 'sin', 'top'] as const) {
          expect(pad[key]).toBeCloseTo(built[0]![key], 9)
        }
      }
    }
  })
})

describe('standing at the edge of a start pad (the physics flicker)', () => {
  const [padX, , padZ] = CATWALK_COURSE.start.position
  const approach: [number, number, number] = [padX + CATWALK_COURSE.start.size / 2 + 0.9, 0, padZ]
  const towardPad = Math.PI / 2

  /**
   * Walks toward the pad's +x edge for `walkSteps` steps, stops, and stands there for 2 s at `frameSeconds`. Some of
   * these stops sit where the physics flips the footing between the pad and the floor on every step; courseTiming's
   * scripted tests cover every flicker pattern whether or not the physics still makes it.
   */
  function standAtEdge(walkSteps: number, frameSeconds: (frame: number) => number): StoreLog {
    const lab = visit(labWorld(), approach)
    for (let step = 0; step < walkSteps; step++) {
      lab.frame(DEFAULT_TUNING.fixedStep, WALK, towardPad)
    }
    for (let frame = 0, time = 0; time < 2; frame++) {
      const delta = frameSeconds(frame)
      time += delta
      lab.frame(delta, STILL, towardPad)
    }
    return lab.log
  }

  it.each([
    ['60 Hz', () => 1 / 60],
    ['60 Hz ± 2 ms', jitteryFrames(60, 0.002)],
    ['120 Hz', () => 1 / 120],
    ['144 Hz', () => 1 / 144],
    ['144 Hz ± 1 ms', jitteryFrames(144, 0.001, 3)],
  ])('arms at most once and starts no run, at %s, wherever the player stops', (_, frameSeconds) => {
    for (let walkSteps = 8; walkSteps <= 32; walkSteps++) {
      const log = standAtEdge(walkSteps, frameSeconds)
      expect(countMatching(log.toasts, ARMED)).toBeLessThanOrEqual(1)
      expect(log.toasts.filter((text) => !ARMED.test(text))).toEqual([])
      expect(runsStarted(log)).toBe(0)
    }
  })

  it.each([
    ['walking at 60 Hz', WALK, () => 1 / 60],
    ['walking at 120 Hz', WALK, () => 1 / 120],
    ['walking at 144 Hz', WALK, () => 1 / 144],
    ['walking at 60 Hz ± 2 ms', WALK, jitteryFrames(60, 0.002)],
    ['sprinting at 120 Hz', SPRINT, () => 1 / 120],
    ['sprinting at 144 Hz', SPRINT, () => 1 / 144],
  ])('crossing the pad arms once and starts one run, %s', (_, intent, frameSeconds) => {
    const lab = visit(labWorld(), approach)
    for (let frame = 0, time = 0; time < 1.4; frame++) {
      const delta = frameSeconds(frame)
      time += delta
      lab.frame(delta, intent, towardPad)
    }
    expect(lab.player.position.x).toBeLessThan(padX - CATWALK_COURSE.start.size / 2 - DEFAULT_TUNING.radius)
    expect(countMatching(lab.log.toasts, ARMED)).toBe(1)
    expect(runsStarted(lab.log)).toBe(1)
  })
})

/** A small deterministic PRNG (mulberry32), so a fuzz run is the same on every machine. */
function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('fuzz: visitors milling around the start pads', () => {
  it.each(COURSE_IDS)('%s: a course re-arms only after the player really left its pad and started a run', (id) => {
    const pad = coursePadBox(id, 'start')
    for (let seed = 1; seed <= 16; seed++) {
      const next = random(seed * 97 + id.length)
      const fps = [30, 60, 75, 120, 144, 165, 240][Math.floor(next() * 7)]!
      const jitter = next() * 0.003
      const lab = visit(labWorld(), [pad.cx + (next() - 0.5) * pad.hx, pad.top + 0.002, pad.cz + (next() - 0.5) * pad.hz])
      let intent: MoveIntent = STILL
      let yaw = next() * Math.PI * 2
      let armings = 0
      let startsSinceArming = 0
      // The longest stretch of steps off the pad since the last arming, counted apart from CourseSystem.
      let longestOffPad = 0
      let offPad = 0
      lab.player.addStepListener((player) => {
        offPad = standsOn(player, pad) ? 0 : offPad + 1
        longestOffPad = Math.max(longestOffPad, offPad)
      })
      for (let frame = 0, time = 0; time < 6; frame++) {
        if (next() < 0.08) {
          // Wander: walk, sprint or stop, turn, sometimes jump; mostly toward the pad so it gets crossed again and again.
          const roll = next()
          intent = roll < 0.25 ? STILL : roll < 0.7 ? WALK : SPRINT
          yaw = next() < 0.6 ? Math.atan2(-(pad.cx - lab.player.position.x), -(pad.cz - lab.player.position.z)) + (next() - 0.5) : next() * Math.PI * 2
          if (next() < 0.2) {
            lab.player.requestJump()
          }
        }
        const toastsBefore = lab.log.toasts.length
        const runsBefore = runsStarted(lab.log)
        const delta = 1 / fps + (next() - 0.5) * 2 * jitter
        time += delta
        lab.frame(delta, intent, yaw)
        startsSinceArming += runsStarted(lab.log) - runsBefore
        const newArmings = countMatching(lab.log.toasts.slice(toastsBefore), ARMED)
        if (newArmings > 0) {
          // The first arming is free; every later one needs a real departure since the last: a run started, after
          // the player was off the pad for longer than a flicker lasts.
          if (armings > 0) {
            expect(startsSinceArming).toBeGreaterThan(0)
            expect(longestOffPad).toBeGreaterThanOrEqual(SETTLE_STEPS)
          }
          expect(newArmings).toBe(1)
          armings += 1
          startsSinceArming = 0
          longestOffPad = 0
        }
      }
      expect(armings).toBeGreaterThan(0)
    }
  })
})

/** Runs `plan` through the real CourseSystem; returns what it recorded and the run's time by the physics steps. */
function botRun(course: LabCourse, plan: CoursePlan, frameSeconds: (frame: number) => number, speedMultiplier = 1, setup?: (lab: Visit) => void) {
  const world = labWorld()
  const lab = visit(world, course.start, speedMultiplier)
  setup?.(lab)
  const reference = watchRunSteps(lab.player, course)
  const ended = () => lab.log.records.length > 0 || lab.log.toasts.some((text) => /off the course|cancelled|not timed/.test(text))
  driveCourseBot(world, lab.player, course, plan, { frameSeconds, beforeFrame: lab.courseFrame, done: ended, maxFrames: 3000 })
  return { log: lab.log, player: lab.player, recorded: lab.log.records.map((record) => record.value), reference: reference() }
}

const FRAME_RATES: [string, (frame: number) => number][] = [
  ['30 Hz', () => 1 / 30],
  ['60 Hz', () => 1 / 60],
  ['120 Hz', () => 1 / 120],
  ['144 Hz', () => 1 / 144],
  ['240 Hz', () => 1 / 240],
  ['60 Hz ± 3 ms', jitteryFrames(60, 0.003)],
  ['144 Hz ± 1.5 ms', jitteryFrames(144, 0.0015, 2)],
]

/** Checks one honest bot run: whether it finished, and if it did, that it was armed once and timed by its steps. */
function expectHonestRun(id: CourseId, run: ReturnType<typeof botRun>): boolean {
  expect(countMatching(run.log.toasts, ARMED)).toBe(1)
  if (run.recorded.length === 0) {
    // The bot missed a jump: the run ended on the floor or the foam, and nothing was recorded.
    expect(run.log.toasts.at(-1)).toMatch(/off the course/)
    return false
  }
  expect(run.recorded).toHaveLength(1)
  expect(run.log.records[0]!.id).toBe(`course:${id}`)
  expect(run.reference).not.toBeNull()
  expect(run.recorded[0]).toBeCloseTo(run.reference!, 9)
  expect(run.recorded[0]).toBeGreaterThan(COURSE_FLOORS[id])
  return true
}

describe('honest runs through the real CourseSystem', () => {
  const world = labWorld()

  // A bot is not a person: a change to the physics can make it miss a jump at one frame rate or another, so these
  // check every run that finishes, and that most do.
  it.each(COURSE_IDS)('%s, every platform, at 30 to 240 Hz and jittery frames: armed once, timed by the steps', (id) => {
    const course = labCourse(world, id)
    const finished = FRAME_RATES.filter(([, frameSeconds]) => expectHonestRun(id, botRun(course, fullRoutePlan(course), frameSeconds)))
    expect(finished.length).toBeGreaterThanOrEqual(FRAME_RATES.length - 2)
  })

  it.each(COURSE_IDS)('%s: the fastest bot plan found stays above the course floor at 120, 144 and 240 Hz', (id) => {
    const course = labCourse(world, id)
    const finished = [120, 144, 240].filter((fps) => expectHonestRun(id, botRun(course, FAST_PLANS[id], () => 1 / fps)))
    expect(finished.length).toBeGreaterThan(0)
  })

  it('a stall on any frame of a run (the exit frame included) never takes time off it', () => {
    const course = labCourse(world, 'catwalks')
    let finishedWithStall = 0
    for (let stalled = 0; stalled < 400; stalled += 4) {
      const run = botRun(course, fullRoutePlan(course), (frame) => (frame === stalled ? 0.15 : 1 / 120))
      finishedWithStall += expectHonestRun('catwalks', run) ? 1 : 0
    }
    expect(finishedWithStall).toBeGreaterThan(50)
  })
})

describe('what a course run needs', () => {
  const world = labWorld()
  const course = labCourse(world, 'catwalks')

  it('arming a start pad in running shoes takes them off and says why; the run then counts', () => {
    const run = botRun(course, fullRoutePlan(course), () => 1 / 60, RUNNING_SHOES_MULTIPLIER, () => useGameStore.setState({ shoesOn: true }))
    expect(run.log.toasts[0]).toBe("Shoes off for the course: they're for the atrium lap.")
    expect(useGameStore.getState().shoesOn).toBe(false)
    expect(run.recorded).toHaveLength(1)
  })

  it('putting the shoes back on mid-run voids it', () => {
    const run = botRun(course, fullRoutePlan(course), () => 1 / 60, 1, (lab) => {
      lab.player.addStepListener((player) => {
        if (player.steps === 200) {
          useGameStore.setState({ shoesOn: true })
        }
      })
    })
    expect(run.recorded).toEqual([])
    expect(run.log.toasts.at(-1)).toBe('Catwalk run: not timed with the running shoes on.')
  })

  it('a teleport mid-run (fast travel, the tour) voids it', () => {
    const run = botRun(course, fullRoutePlan(course), () => 1 / 60, 1, (lab) => {
      lab.player.addStepListener((player) => {
        if (player.steps === 200) {
          // Straight onto the finish pad, as a cheat would.
          const finish = coursePadBox('catwalks', 'finish')
          placePlayer({ position: [finish.cx, finish.top, finish.cz], yaw: 0, pitch: 0 })
        }
      })
    })
    expect(run.recorded).toEqual([])
    expect(run.log.toasts.at(-1)).toBe('Catwalk run cancelled: traveling stops the clock.')
  })

  it('a visit marked as tampered times nothing', () => {
    markTampered('speed', { test: true })
    const run = botRun(course, fullRoutePlan(course), () => 1 / 60)
    expect(run.recorded).toEqual([])
    expect(run.log.toasts.at(-1)).toBe('Catwalk run: not timed on this visit.')
  })

  it('falling into the foam pit ends a training run and puts the player back on its start pad', () => {
    const training = labCourse(world, 'training')
    // Off the first platform and into the pit, in the middle of the square the others stand round.
    const [pitX, , pitZ] = toWorld(wingFrame('hobbies'), [-4.6, 0, -36.2])
    const first = training.boxes[0]!
    const finish = training.boxes.length - 1
    const plan: CoursePlan = { legs: [0, finish], aims: [[first.cx, first.cz], [pitX, pitZ]], reachTimes: [0.5, 0.05] }
    const run = botRun(training, plan, () => 1 / 60)
    expect(run.recorded).toEqual([])
    expect(run.log.toasts).toContain('Training course: off the course! Back to the start pad to try again.')
    expect(standsOnAfterSettling(run.player, coursePadBox('training', 'start'))).toBe(true)
  })
})

function standsOnAfterSettling(player: PlayerController, pad: BoxCollider): boolean {
  for (let step = 0; step < 30; step++) {
    player.update(DEFAULT_TUNING.fixedStep, STILL, 0)
  }
  return standsOn(player, pad)
}

describe('a console that retags colliders forges nothing', () => {
  /** The lab, with its one shared floor box swapped for a copy this test can edit the way a page script would. */
  function labWithEditableFloor(): { world: ColliderWorld; floor: { -readonly [Key in keyof BoxCollider]: BoxCollider[Key] } } {
    const colliders = labColliders()
    const floorIndex = colliders.findIndex((collider) => collider.top === 0 && collider.hx >= 79)
    const floor = { ...colliders[floorIndex]! }
    return { world: new ColliderWorld(colliders.map((collider, index) => (index === floorIndex ? floor : collider))), floor }
  }

  it('the floor retagged as a start pad arms nothing, and retagged as the finish pad finishes nothing', () => {
    const { world, floor } = labWithEditableFloor()
    const atrium: [number, number, number] = [0, 0, 6]
    const lab = visit(world, atrium)
    floor.tag = coursePadBox('catwalks', 'start').tag
    for (let frame = 0; frame < 60; frame++) {
      lab.frame(1 / 60)
    }
    expect(lab.log.toasts).toEqual([])
    // A real start: onto the pad and off it again.
    placePlayer({ position: [...CATWALK_COURSE.start.position], yaw: 0, pitch: 0 })
    floor.tag = null
    for (let frame = 0; frame < 30; frame++) {
      lab.frame(1 / 60)
    }
    for (let frame = 0; frame < 30; frame++) {
      lab.frame(1 / 60, WALK, Math.PI / 2)
    }
    expect(countMatching(lab.log.toasts, ARMED)).toBe(1)
    expect(runsStarted(lab.log)).toBe(1)
    // The floor raised (so touching it doesn't end the run) and retagged as the finish pad, then a long wait.
    Object.assign(floor, { cy: -0.45, hy: 0.55, top: 0.1, tag: coursePadBox('catwalks', 'finish').tag })
    for (let frame = 0; frame < 600; frame++) {
      lab.frame(1 / 60)
    }
    expect(lab.player.grounded && lab.player.groundTag === floor.tag).toBe(true)
    expect(lab.log.records).toEqual([])
  })
})
