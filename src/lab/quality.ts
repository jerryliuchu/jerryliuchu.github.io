import type { Quality } from '../state/gameStore'

/**
 * Render resolution (device pixel ratio) is the biggest performance lever: a phone at 3× draws nine times the pixels
 * of 1×. The lab starts conservative and adjusts in steps while running, by frame rate.
 */
export const PIXEL_RATIO_STEPS = [0.75, 1, 1.25, 1.5] as const

export function maxPixelRatio(isTouch: boolean, devicePixelRatio = window.devicePixelRatio || 1): number {
  return Math.min(devicePixelRatio, isTouch ? 1.25 : 1.5)
}

export function initialPixelRatio(isTouch: boolean, quality: Quality = 'auto', devicePixelRatio = window.devicePixelRatio || 1): number {
  const ceiling = maxPixelRatio(isTouch, devicePixelRatio)
  if (quality === 'low') {
    return Math.min(0.75, ceiling)
  }
  if (quality === 'high') {
    return ceiling
  }
  return Math.min(ceiling, isTouch ? 1 : 1.5)
}

/** Below this the lab steps resolution down; above `RAISE_FPS` for two windows in a row it steps back up. */
export const LOWER_FPS = 45
export const RAISE_FPS = 57

/** The next pixel ratio after a measurement window at `fps`, given how many good windows came before. */
export function nextPixelRatio(current: number, fps: number, goodWindowsInARow: number, ceiling: number): number {
  const steps = PIXEL_RATIO_STEPS.filter((step) => step <= ceiling + 1e-6)
  const index = Math.max(0, steps.findIndex((step) => Math.abs(step - current) < 1e-6))
  if (fps < LOWER_FPS && index > 0) {
    return steps[index - 1]!
  }
  if (fps >= RAISE_FPS && goodWindowsInARow >= 2 && index < steps.length - 1) {
    return steps[index + 1]!
  }
  return steps[index] ?? current
}
