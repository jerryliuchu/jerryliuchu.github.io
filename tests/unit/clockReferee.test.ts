import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClockReferee } from '../../src/lab/anticheat/clockReferee'
import { isTampered, resetIntegrityForTests, tamperReason } from '../../src/state/integrity'

beforeEach(() => {
  resetIntegrityForTests()
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

interface Run {
  /** Real seconds each frame takes. */
  frame: (index: number) => number
  /** What the game's clock says each frame took, given the real time. */
  reported?: (real: number) => number
  /** Times the game loop is called per frame (a wrapped useFrame subscriber calls it several times). */
  calls?: number
  seconds?: number
  /** Extra wall-clock jumps, in seconds, at given frames (sleep, a system clock change). */
  wallJumps?: Map<number, number>
  hiddenFrames?: Set<number>
}

function runClock({ frame, reported = (real) => real, calls = 1, seconds = 30, wallJumps = new Map(), hiddenFrames = new Set() }: Run): void {
  const referee = new ClockReferee()
  let wallMs = 1_700_000_000_000
  let elapsed = 0
  for (let index = 0; elapsed < seconds; index++) {
    const real = frame(index)
    elapsed += real
    wallMs += real * 1000 + (wallJumps.get(index) ?? 0) * 1000
    for (let call = 0; call < calls; call++) {
      referee.observe(reported(real), wallMs, hiddenFrames.has(index))
    }
  }
}

const steady = (fps: number) => () => 1 / fps

describe('honest clocks', () => {
  it.each([30, 60, 120, 144, 240])('never flags a steady %i fps', (fps) => {
    runClock({ frame: steady(fps) })
    expect(isTampered()).toBe(false)
  })

  it('never flags jittery frames, or a slow device at 6 fps', () => {
    runClock({ frame: (index) => (index % 3 === 0 ? 0.004 : 0.03) + (index % 7) * 0.002 })
    runClock({ frame: steady(6) })
    expect(isTampered()).toBe(false)
  })

  it('restarts judging over a hidden tab, a sleep, and a system clock set either way', () => {
    runClock({
      frame: steady(60),
      // A frame after a long hidden stretch is as long as the gap, and the wall clock agrees.
      hiddenFrames: new Set([100, 101]),
      wallJumps: new Map([
        [500, 3600], // the laptop slept for an hour while the page's clock stood still
        [900, -7200], // the system clock was set back two hours
        [1300, 45], // and forward again
      ]),
    })
    expect(isTampered()).toBe(false)
  })
})

describe('tampered clocks', () => {
  it('flags performance.now running 4x fast', () => {
    runClock({ frame: steady(60), reported: (real) => real * 4 })
    expect(tamperReason()).toBe('time')
  })

  it('flags performance.now running 100x fast, where each frame claims seconds', () => {
    runClock({ frame: steady(60), reported: (real) => real * 100 })
    expect(tamperReason()).toBe('time')
  })

  it('flags slow motion (performance.now at a quarter speed)', () => {
    runClock({ frame: steady(60), reported: (real) => real * 0.25 })
    expect(tamperReason()).toBe('time')
  })

  it('flags the game loop being called four times per frame', () => {
    runClock({ frame: steady(60), calls: 4 })
    expect(tamperReason()).toBe('time')
  })

  it('leaves a clock only slightly off alone', () => {
    runClock({ frame: steady(60), reported: (real) => real * 1.1 })
    expect(isTampered()).toBe(false)
  })
})
