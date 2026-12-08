import { describe, expect, it } from 'vitest'
import { ColliderWorld, makeBoxCollider, type BoxCollider } from '../../src/lab/physics/colliders'
import { DEFAULT_TUNING, PlayerController, type MoveIntent } from '../../src/lab/physics/playerController'
import { clampFrameDelta, runtime } from '../../src/lab/runtime'
import { CourseTimer, SETTLE_STEPS, standsOn, type CourseEvent, type RunConditions, type TimedCourse, type TimedPlayer } from '../../src/lab/systems/courseTiming'
import { coursePadBox, FOAM_TAG, PAD_TAG } from '../../src/lab/world/courses'

const STEP = DEFAULT_TUNING.fixedStep
const FAIR: RunConditions = { shoesOn: false, tampered: false }
const SPRINT: MoveIntent = { strafe: 0, forward: 1, sprint: true }

/**
 * A test course: a start pad at the origin and a finish pad 15 m to the north (−z), both 6 cm high, on a walkway 1 m
 * above the floor (touching the floor ends a run).
 */
const WALKWAY_TOP = 1
const START_PAD = makeBoxCollider({ center: [0, WALKWAY_TOP + 0.03, 0], size: [1.4, 0.06, 1.4], tag: PAD_TAG.start('catwalks') })
const FINISH_PAD = makeBoxCollider({ center: [0, WALKWAY_TOP + 0.03, -15], size: [1.4, 0.06, 1.4], tag: PAD_TAG.finish('catwalks') })
const FLAT_COURSE: TimedCourse = { id: 'catwalks', startPad: START_PAD, finishPad: FINISH_PAD }
const FLAT_WORLD = new ColliderWorld([
  makeBoxCollider({ center: [0, -0.5, 0], size: [200, 1, 200] }),
  makeBoxCollider({ center: [0, WALKWAY_TOP / 2, -7.5], size: [2, WALKWAY_TOP, 20] }),
  START_PAD,
  FINISH_PAD,
])

/** A player whose footing a test sets step by step, to reproduce what the physics can report at a pad's edge. */
class ScriptedPlayer implements TimedPlayer {
  readonly position = { x: 0, y: 0, z: 0 }
  grounded = true
  groundTag: string | null = null
  steps = 0
  teleports = 0
  readonly tuning = DEFAULT_TUNING

  /** One more fixed step, ending with the feet at (x, y, z) on a box tagged `tag` (or in the air). */
  step(at: readonly [number, number, number], tag: string | null, grounded = true): void {
    ;[this.position.x, this.position.y, this.position.z] = at
    this.groundTag = grounded ? tag : null
    this.grounded = grounded
    this.steps += 1
  }
}

const PAD_TOP = WALKWAY_TOP + 0.06
const ON_START: [number, number, number] = [0, PAD_TOP, 0]
/** Just past the start pad's +x edge: the physics flips such a player between the pad top and the walkway. */
const AT_START_EDGE_ON: [number, number, number] = [0.85, PAD_TOP, 0]
const AT_START_EDGE_OFF: [number, number, number] = [0.85, WALKWAY_TOP, 0]
const ON_WALKWAY: [number, number, number] = [0.5, WALKWAY_TOP, -3]
const ON_FLOOR: [number, number, number] = [3, 0, -3]
const ON_FINISH: [number, number, number] = [0, PAD_TOP, -15]

function collect(timer: CourseTimer, player: ScriptedPlayer, at: readonly [number, number, number], tag: string | null, conditions = FAIR): CourseEvent[] {
  player.step(at, tag)
  const event = timer.step(conditions)
  return event === null ? [] : [event]
}

describe('CourseTimer on a flickering footing', () => {
  it('arms once and never starts a run while the footing at the pad edge flips between the pad and the floor', () => {
    // Flip every step (the physics' 1 mm tolerance bug), then in bursts shorter than the settling time.
    const patterns: ((step: number) => boolean)[] = [
      (step) => step % 2 === 0,
      (step) => step % 3 !== 0,
      (step) => step % SETTLE_STEPS !== SETTLE_STEPS - 1,
      (step) => Math.sin(step * 12.9898) * 43758.5453 % 1 > -0.6 || step % (SETTLE_STEPS - 1) === 0,
    ]
    for (const onPad of patterns) {
      const player = new ScriptedPlayer()
      const timer = new CourseTimer(player, [FLAT_COURSE])
      const events: CourseEvent[] = []
      for (let step = 0; step < 10 * 120; step++) {
        const footing = onPad(step) || step === 0
        events.push(...collect(timer, player, footing ? AT_START_EDGE_ON : AT_START_EDGE_OFF, footing ? START_PAD.tag : null))
      }
      expect(events).toEqual([{ kind: 'armed', course: 'catwalks' }])
    }
  })

  it('dates a run back to its first step off the pad, so settling never shortens the time', () => {
    const player = new ScriptedPlayer()
    const timer = new CourseTimer(player, [FLAT_COURSE])
    const events: CourseEvent[] = []
    for (let step = 0; step < 40; step++) {
      events.push(...collect(timer, player, step % 2 === 0 ? AT_START_EDGE_ON : AT_START_EDGE_OFF, step % 2 === 0 ? START_PAD.tag : null))
    }
    // The last step on the pad was step 38; from step 39 on, the player is gone for good.
    const stepsToFinish = 250
    for (let step = 0; step < stepsToFinish - 1; step++) {
      events.push(...collect(timer, player, ON_WALKWAY, null))
    }
    events.push(...collect(timer, player, ON_FINISH, FINISH_PAD.tag))
    expect(events.map((event) => event.kind)).toEqual(['armed', 'started', 'finished'])
    expect(events[1]).toEqual({ kind: 'started', course: 'catwalks', seconds: expect.closeTo((SETTLE_STEPS - 1) * STEP, 9) })
    // Off the pad at step 39 (the clock starts at its end) and on the finish pad 250 steps later.
    expect(events[2]).toEqual({ kind: 'finished', course: 'catwalks', seconds: expect.closeTo(stepsToFinish * STEP, 9) })
  })

  it('re-arms on coming back to the start pad only once the player has settled there', () => {
    const player = new ScriptedPlayer()
    const timer = new CourseTimer(player, [FLAT_COURSE])
    const kinds: string[] = []
    const record = (at: readonly [number, number, number], tag: string | null) => kinds.push(...collect(timer, player, at, tag).map((event) => event.kind))
    record(ON_START, START_PAD.tag)
    for (let step = 0; step < 60; step++) {
      record(ON_WALKWAY, null)
    }
    // Brushing the pad for less than the settling time keeps the run going...
    for (let touch = 0; touch < 5; touch++) {
      for (let step = 0; step < SETTLE_STEPS - 1; step++) {
        record(ON_START, START_PAD.tag)
      }
      record(ON_WALKWAY, null)
    }
    expect(kinds).toEqual(['armed', 'started'])
    // ...standing on it again re-arms it, once.
    for (let step = 0; step < 120; step++) {
      record(ON_START, START_PAD.tag)
    }
    expect(kinds).toEqual(['armed', 'started', 'armed'])
  })

  it('ends a run on the foam only after the player has settled on it', () => {
    const foamAt: [number, number, number] = [5, 0.35, -5]
    const player = new ScriptedPlayer()
    const timer = new CourseTimer(player, [FLAT_COURSE])
    const kinds: string[] = []
    const record = (at: readonly [number, number, number], tag: string | null) => kinds.push(...collect(timer, player, at, tag).map((event) => event.kind))
    record(ON_START, START_PAD.tag)
    for (let step = 0; step < 30; step++) {
      record([5, 0.6, -5], null)
    }
    // A foot flickering onto the foam beside the pit's border is not a fall...
    for (let step = 0; step < 200; step++) {
      record(step % 2 === 0 ? foamAt : [5, 0.6, -5], step % 2 === 0 ? FOAM_TAG : null)
    }
    expect(kinds).toEqual(['armed', 'started'])
    // ...landing in it is.
    for (let step = 0; step < SETTLE_STEPS; step++) {
      record(foamAt, FOAM_TAG)
    }
    expect(kinds).toEqual(['armed', 'started', 'failed'])
  })

  it('ends a run on the floor only after the grace time', () => {
    const player = new ScriptedPlayer()
    const timer = new CourseTimer(player, [FLAT_COURSE])
    const events: CourseEvent[] = []
    events.push(...collect(timer, player, ON_START, START_PAD.tag))
    for (let step = 0; step < 1.6 * 120; step++) {
      events.push(...collect(timer, player, ON_FLOOR, null))
    }
    expect(events.map((event) => event.kind)).toEqual(['armed', 'started'])
    for (let step = 0; step < 3; step++) {
      events.push(...collect(timer, player, ON_FLOOR, null))
    }
    expect(events.at(-1)).toEqual({ kind: 'failed', course: 'catwalks', reason: 'floor' })
  })
})

describe('CourseTimer: what a run needs', () => {
  function armedAndRunning(conditions: RunConditions = FAIR): { player: ScriptedPlayer; timer: CourseTimer; events: CourseEvent[] } {
    const player = new ScriptedPlayer()
    const timer = new CourseTimer(player, [FLAT_COURSE])
    const events = collect(timer, player, ON_START, START_PAD.tag, conditions)
    for (let step = 0; step < 30; step++) {
      events.push(...collect(timer, player, ON_WALKWAY, null, conditions))
    }
    return { player, timer, events }
  }

  it('is voided by a teleport, and a teleport off an armed pad starts nothing', () => {
    const running = armedAndRunning()
    running.player.teleports += 1
    running.events.push(...collect(running.timer, running.player, ON_FINISH, FINISH_PAD.tag))
    expect(running.events.map((event) => event.kind)).toEqual(['armed', 'started', 'voided'])
    expect(running.events.at(-1)).toMatchObject({ reason: 'teleport' })

    const player = new ScriptedPlayer()
    const timer = new CourseTimer(player, [FLAT_COURSE])
    const events = collect(timer, player, ON_START, START_PAD.tag)
    player.teleports += 1
    for (let step = 0; step < 60; step++) {
      events.push(...collect(timer, player, ON_WALKWAY, null))
    }
    events.push(...collect(timer, player, ON_FINISH, FINISH_PAD.tag))
    expect(events.map((event) => event.kind)).toEqual(['armed', 'disarmed'])
  })

  it('is voided if the running shoes come on at any point, or are on as the player leaves the pad', () => {
    const running = armedAndRunning()
    running.events.push(...collect(running.timer, running.player, ON_WALKWAY, null, { shoesOn: true, tampered: false }))
    expect(running.events.at(-1)).toEqual({ kind: 'voided', course: 'catwalks', reason: 'shoes' })

    const shod = armedAndRunning({ shoesOn: true, tampered: false })
    expect(shod.events.map((event) => event.kind)).toEqual(['armed', 'voided'])
    expect(shod.events.at(-1)).toMatchObject({ reason: 'shoes' })
  })

  it('is voided once the visit is marked as tampered, and never starts on a tampered visit', () => {
    const running = armedAndRunning()
    running.events.push(...collect(running.timer, running.player, ON_FINISH, FINISH_PAD.tag, { shoesOn: false, tampered: true }))
    expect(running.events.at(-1)).toEqual({ kind: 'voided', course: 'catwalks', reason: 'tampered' })

    const tampered = armedAndRunning({ shoesOn: false, tampered: true })
    expect(tampered.events.map((event) => event.kind)).toEqual(['armed', 'voided'])
  })

  it('takes a box with a pad tag as the pad only where the pad really is (a retagged floor forges nothing)', () => {
    const player = new ScriptedPlayer()
    const timer = new CourseTimer(player, [FLAT_COURSE])
    const events: CourseEvent[] = []
    // The floor, retagged from the console as the start pad, anywhere but the pad: no arming.
    for (const at of [ON_FLOOR, [0, 0, 0], [0, PAD_TOP + 0.5, 0], [1.2, PAD_TOP, 0]] as const) {
      events.push(...collect(timer, player, at, START_PAD.tag))
    }
    expect(events).toEqual([])
    // A real start, then the floor retagged as the finish pad: no finish, however long the wait.
    events.push(...collect(timer, player, ON_START, START_PAD.tag))
    for (let step = 0; step < 60; step++) {
      events.push(...collect(timer, player, [3, 0.1, -3], FINISH_PAD.tag))
      events.push(...collect(timer, player, ON_WALKWAY, FINISH_PAD.tag))
    }
    for (const at of [[0, 0.1, -15], [0, PAD_TOP + 3.4, -15], [1.1, PAD_TOP, -15]] as const) {
      events.push(...collect(timer, player, at, FINISH_PAD.tag))
    }
    expect(events.map((event) => event.kind)).toEqual(['armed', 'started'])
    events.push(...collect(timer, player, ON_FINISH, FINISH_PAD.tag))
    expect(events.at(-1)?.kind).toBe('finished')
  })

  it("reads a pad's bounds from the course layout, which nothing at run time can move", () => {
    const pad = coursePadBox('catwalks', 'start')
    expect(Object.isFrozen(pad)).toBe(true)
    expect(() => Object.assign(pad, { cx: 0 })).toThrow(TypeError)
    // Each call hands out a fresh copy.
    expect(coursePadBox('catwalks', 'start')).not.toBe(pad)
    const player = new ScriptedPlayer()
    player.step([pad.cx + pad.hx + DEFAULT_TUNING.radius - 0.01, pad.top, pad.cz], pad.tag)
    expect(standsOn(player, pad)).toBe(true)
    player.step([pad.cx + pad.hx + DEFAULT_TUNING.radius + 0.01, pad.top, pad.cz], pad.tag)
    expect(standsOn(player, pad)).toBe(false)
  })
})

/** Sprints the real player from the back of the test start pad to the finish pad, one frame per `frameSeconds` value. */
function sprintFlatCourse(frameSeconds: (frame: number) => number, { framesPerTick = 1, clockEdits = false } = {}): { seconds: number; steps: number } {
  const player = new PlayerController(FLAT_WORLD)
  player.teleport(0, WALKWAY_TOP + 0.06, 0.6)
  const timer = new CourseTimer(player, [FLAT_COURSE])
  // Filled in by the step listener; the steps also give an account of the run of their own, apart from the timer.
  const run: { finishedSeconds: number | null; lastStepOnStart: number; firstStepOnFinish: number | null } = {
    finishedSeconds: null,
    lastStepOnStart: 0,
    firstStepOnFinish: null,
  }
  player.addStepListener(() => {
    if (standsOn(player, START_PAD)) {
      run.lastStepOnStart = player.steps
    } else if (run.firstStepOnFinish === null && standsOn(player, FINISH_PAD)) {
      run.firstStepOnFinish = player.steps
    }
    const event = timer.step(FAIR)
    if (event?.kind === 'finished') {
      run.finishedSeconds = event.seconds
    }
  })
  runtime.time = 0
  for (let frame = 0; run.finishedSeconds === null && frame < 100_000; frame++) {
    if (clockEdits && frame % 37 === 0) {
      runtime.time = frame % 2 === 0 ? -1e6 : 1e6
    }
    for (let tick = 0; tick < framesPerTick; tick++) {
      const delta = clampFrameDelta(frameSeconds(frame))
      runtime.time += delta
      player.update(delta, SPRINT, 0)
    }
  }
  if (run.finishedSeconds === null || run.firstStepOnFinish === null) {
    throw new Error('the sprint never finished')
  }
  return { seconds: run.finishedSeconds, steps: run.firstStepOnFinish - (run.lastStepOnStart + 1) }
}

describe('CourseTimer with the real physics: frame timing never changes a time', () => {
  const steady = sprintFlatCourse(() => 1 / 120)

  it('records the steps between leaving the start pad and standing on the finish pad', () => {
    expect(steady.seconds).toBeCloseTo(steady.steps * STEP, 9)
    // The pads' near edges are 13.6 m apart; the body leaves one and reaches the other up to its radius early.
    expect(steady.seconds).toBeGreaterThan((15 - 1.4 - 2 * DEFAULT_TUNING.radius) / DEFAULT_TUNING.sprintSpeed)
    expect(steady.seconds).toBeLessThan(2.4)
  })

  it.each([
    ['30 Hz', () => 1 / 30],
    ['60 Hz', () => 1 / 60],
    ['144 Hz', () => 1 / 144],
    ['240 Hz', () => 1 / 240],
    ['jittery 60 Hz (±4 ms)', (frame: number) => 1 / 60 + Math.sin(frame * 1.7) * 0.004],
    ['alternating 1 ms and 99 ms', (frame: number) => (frame % 2 === 0 ? 0.001 : 0.099)],
    ['a 150 ms stall every 9th frame', (frame: number) => (frame % 9 === 4 ? 0.15 : 1 / 120)],
    ['stalls of every length up to 0.5 s', (frame: number) => (frame % 5 === 0 ? (frame % 50) / 100 : 1 / 60)],
  ])('%s', (_, frameSeconds) => {
    expect(sprintFlatCourse(frameSeconds)).toEqual(steady)
  })

  it('a stall on the frame that leaves the pad, or on the one that reaches the finish, keeps the time', () => {
    for (let stalledFrame = 0; stalledFrame < 260; stalledFrame += 3) {
      expect(sprintFlatCourse((frame) => (frame === stalledFrame ? 0.15 : 1 / 120))).toEqual(steady)
    }
  })

  it('a clock set back (negative or NaN deltas) or rewritten (runtime.time) keeps the time', () => {
    const rewinds = (frame: number) => (frame % 11 === 5 ? -30 : frame % 13 === 7 ? Number.NaN : 1 / 60)
    expect(sprintFlatCourse(rewinds)).toEqual(steady)
    expect(sprintFlatCourse(() => 1 / 60, { clockEdits: true })).toEqual(steady)
  })

  it('a sped-up page clock (every frame run three times) moves the player sooner but records the same time', () => {
    expect(sprintFlatCourse(() => 1 / 120, { framesPerTick: 3 })).toEqual(steady)
  })
})

describe('CourseTimer: the pads it is given', () => {
  it('only arms on the given pads, and arms the course whose pad the player stands on', () => {
    const otherStart: BoxCollider = makeBoxCollider({ center: [20, 0.03, 0], size: [1.4, 0.06, 1.4], tag: PAD_TAG.start('training') })
    const other: TimedCourse = { id: 'training', startPad: otherStart, finishPad: FINISH_PAD }
    const player = new ScriptedPlayer()
    const timer = new CourseTimer(player, [FLAT_COURSE, other])
    const events = collect(timer, player, [20, 0.06, 0], otherStart.tag)
    events.push(...collect(timer, player, ON_START, START_PAD.tag))
    expect(events).toEqual([
      { kind: 'armed', course: 'training' },
      { kind: 'armed', course: 'catwalks' },
    ])
  })
})
