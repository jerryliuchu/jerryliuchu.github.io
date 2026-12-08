import { describe, expect, it } from 'vitest'
import { greenZone, markerPosition, markerSpeed, mostRepsPerSet, passCanScore, SET_SECONDS, startCurl, stepCurl, type CurlState } from '../../src/lab/hobbies/curl'
import { jitteryFrames, REFRESH_RATES, seededRandom, steadyFrames } from './support/activities-frames'

/** Decides whether the visitor presses in the coming frame, from the set as it stands and that frame's duration. */
type Presser = (state: CurlState, delta: number) => boolean

function playSet(nextFrame: () => number, presser: Presser): CurlState {
  const state = startCurl()
  for (;;) {
    const delta = nextFrame()
    if (stepCurl(state, delta, presser(state, delta)) === 'done') {
      return state
    }
  }
}

function isInGreen(state: CurlState): boolean {
  const [low, high] = greenZone(state.reps)
  const marker = markerPosition(state)
  return marker >= low && marker <= high
}

/** The set as stepCurl will see it at the end of the coming frame, when it judges a press. */
function afterFrame(state: CurlState, delta: number): CurlState {
  return { ...state, elapsed: state.elapsed + delta, travel: state.travel + markerSpeed(state.reps) * delta }
}

/** Perfect intended play: one press per pass, in the first frame that ends with the marker in the green. */
const perfectTiming: Presser = (state, delta) => {
  const judged = afterFrame(state, delta)
  return isInGreen(judged) && passCanScore(judged)
}

/** Presses `hz` times a second regardless of the marker, like mashing a key or an autoclicker. */
function blindMash(hz: number): Presser {
  let presses = 0
  return (state, delta) => {
    const time = state.elapsed + delta
    if (time * hz < presses + 1) {
      return false
    }
    presses = Math.floor(time * hz)
    return true
  }
}

describe('curl sets', () => {
  it('scores one rep per pass with perfect timing, the same at every refresh rate', () => {
    const most = mostRepsPerSet()
    const scores: number[] = []
    for (const fps of REFRESH_RATES) {
      for (const frames of [steadyFrames(fps), jitteryFrames(fps, fps)]) {
        const state = playSet(frames, perfectTiming)
        expect(state.misses).toBe(0)
        scores.push(state.reps)
      }
    }
    expect(most).toBe(54)
    expect(Math.max(...scores)).toBeLessThanOrEqual(most)
    expect(Math.min(...scores)).toBeGreaterThanOrEqual(most - 2)
  })

  it('gives nothing to pressing every frame, at any refresh rate', () => {
    for (const fps of [...REFRESH_RATES, 1000]) {
      const state = playSet(steadyFrames(fps), () => true)
      expect(state.reps).toBe(0)
    }
  })

  it('gives next to nothing to blind mashing, however fast', () => {
    for (const hz of [5, 8, 10, 12, 15, 20, 30]) {
      for (const fps of [60, 144]) {
        const state = playSet(steadyFrames(fps), blindMash(hz))
        expect(state.reps, `${hz} presses/s at ${fps} Hz`).toBeLessThanOrEqual(2)
      }
    }
  })

  it('gives a burst of presses no more than one timed press, and less when a press strays out of the green', () => {
    const timed = playSet(steadyFrames(60), perfectTiming).reps
    for (const hz of [10, 15, 20]) {
      const burst = (stayInGreen: boolean): Presser => {
        let lastPressAt = Number.NEGATIVE_INFINITY
        return (state, delta) => {
          const judged = afterFrame(state, delta)
          // A visitor watching the bar decides from where the marker is now; a perfect one from where it will be.
          const inGreen = stayInGreen ? isInGreen(judged) : isInGreen(state)
          if (!inGreen || judged.elapsed - lastPressAt < 1 / hz) {
            return false
          }
          lastPressAt = judged.elapsed
          return true
        }
      }
      const exactBurst = playSet(steadyFrames(60), burst(true)).reps
      const humanBurst = playSet(steadyFrames(60), burst(false)).reps
      expect(exactBurst).toBeLessThanOrEqual(timed)
      expect(exactBurst).toBeGreaterThanOrEqual(timed - 1)
      expect(humanBurst).toBeLessThan(timed)
    }
  })

  it('rewards a visitor with human timing well, and better timing more', () => {
    const scoreWithJitter = (sigmaSeconds: number, seed: number) => {
      const random = seededRandom(seed)
      // Aims for the moment the marker crosses the bar's middle, early or late by a normally distributed error.
      const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
      let aimedPass = -1
      let pressAt = Number.POSITIVE_INFINITY
      const presser: Presser = (state, delta) => {
        const pass = Math.floor(state.travel)
        if (pass > aimedPass && state.travel < pass + 0.5) {
          aimedPass = pass
          pressAt = state.elapsed + (pass + 0.5 - state.travel) / markerSpeed(state.reps) + gaussian() * sigmaSeconds
        }
        if (state.elapsed + delta < pressAt) {
          return false
        }
        pressAt = Number.POSITIVE_INFINITY
        return true
      }
      return playSet(steadyFrames(60), presser).reps
    }
    const average = (sigma: number) => [1, 2, 3, 4, 5].reduce((total, seed) => total + scoreWithJitter(sigma, seed), 0) / 5
    const sharp = average(0.015)
    const steady = average(0.03)
    const loose = average(0.06)
    expect(sharp).toBeGreaterThan(mostRepsPerSet() * 0.85)
    expect(steady).toBeGreaterThan(mostRepsPerSet() * 0.5)
    expect(sharp).toBeGreaterThan(steady)
    expect(steady).toBeGreaterThan(loose)
  })

  it('never beats mostRepsPerSet, whatever is pressed and however frames arrive (fuzz)', () => {
    const random = seededRandom(3)
    for (let trial = 0; trial < 300; trial++) {
      const fps = 30 + random() * 970
      const pressChance = random()
      const state = playSet(jitteryFrames(fps, trial, 0.9), () => random() < pressChance)
      expect(state.reps).toBeLessThanOrEqual(mostRepsPerSet())
    }
  })

  it('spends the coming pass on a miss, so the green fades until that pass is over', () => {
    const state = startCurl()
    // Early: a press before the first pass reaches the green spends that pass.
    expect(stepCurl(state, 0.1, true)).toBe('miss')
    expect(passCanScore(state)).toBe(false)
    while (!isInGreen(state)) {
      stepCurl(state, 1 / 60, false)
    }
    expect(stepCurl(state, 0, true)).toBe('miss')
    expect(state.reps).toBe(0)
    // Once the marker is past the green, the next pass is open again.
    while (isInGreen(state)) {
      stepCurl(state, 1 / 60, false)
    }
    expect(passCanScore(state)).toBe(true)
    // Late: a press after the green spends the next sweep's pass too.
    expect(stepCurl(state, 0, true)).toBe('miss')
    expect(passCanScore(state)).toBe(false)
    while (!isInGreen(state)) {
      stepCurl(state, 1 / 60, false)
    }
    expect(stepCurl(state, 0, true)).toBe('miss')
    while (isInGreen(state)) {
      stepCurl(state, 1 / 60, false)
    }
    // The pass after that scores, and a second press in the same pass doesn't.
    while (!isInGreen(state)) {
      stepCurl(state, 1 / 60, false)
    }
    expect(stepCurl(state, 0, true)).toBe('rep')
    expect(passCanScore(state)).toBe(false)
    expect(stepCurl(state, 1 / 120, true)).toBe('miss')
    expect(state.reps).toBe(1)
  })

  it('sweeps the marker back and forth along the bar and ends the set on time', () => {
    const state = startCurl()
    const positions: number[] = []
    for (let frame = 0; frame < 120; frame++) {
      stepCurl(state, 1 / 60, false)
      positions.push(markerPosition(state))
    }
    expect(Math.min(...positions)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...positions)).toBeLessThanOrEqual(1)
    // 0.9 bar lengths a second: 0.9 along after one second, at the far end after 1.11 s, then back.
    expect(positions[59]).toBeCloseTo(0.9, 6)
    expect(positions[119]).toBeCloseTo(0.2, 6)
    const done = playSet(steadyFrames(60), () => false)
    expect(done.elapsed).toBeGreaterThanOrEqual(SET_SECONDS)
    expect(done.elapsed).toBeLessThan(SET_SECONDS + 1 / 60 + 1e-9)
  })
})
