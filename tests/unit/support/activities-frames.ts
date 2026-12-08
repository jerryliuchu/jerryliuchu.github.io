/**
 * Frame timing for the activities tests: steady and jittery frame-rate schedules, run through the game's own frame
 * clamp, and a small seeded random source so every run is the same.
 */
import { clampFrameDelta } from '../../../src/lab/runtime'

/** The refresh rates honest visitors have, from a slow laptop to a gaming monitor. */
export const REFRESH_RATES = [30, 60, 120, 144, 240] as const

/** Mulberry32: tiny, fast and good enough to vary frame times and press timing reproducibly. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Frame durations at `fps`, each as GameLoop would use it. */
export function steadyFrames(fps: number): () => number {
  return () => clampFrameDelta(1 / fps)
}

/** Frames around `fps` that vary by up to ±`spread` of a frame, with an occasional hitch of up to three frames. */
export function jitteryFrames(fps: number, seed: number, spread = 0.5): () => number {
  const random = seededRandom(seed)
  return () => {
    const hitch = random() < 0.02 ? 1 + Math.floor(random() * 3) : 1
    return clampFrameDelta((hitch * (1 + (random() * 2 - 1) * spread)) / fps)
  }
}
