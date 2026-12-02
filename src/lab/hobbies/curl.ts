/**
 * The dumbbell curl game: a marker sweeps back and forth along a bar, and each press while it is inside the green zone
 * counts as a rep. It speeds up as the reps add up. One set lasts 30 seconds.
 */
export const SET_SECONDS = 30

export interface CurlState {
  elapsed: number
  /** Marker position along the bar, 0…1. */
  marker: number
  direction: 1 | -1
  reps: number
  misses: number
  /** Seconds since the last rep, for the lift animation. */
  sinceRep: number
}

export function startCurl(): CurlState {
  return { elapsed: 0, marker: 0, direction: 1, reps: 0, misses: 0, sinceRep: 10 }
}

/** Bar sweeps per second, rising with reps. */
export function markerSpeed(reps: number): number {
  return 0.9 + Math.min(reps, 20) * 0.06
}

/** The green zone, centered on the bar, narrowing slightly as reps add up. */
export function greenZone(reps: number): [number, number] {
  const halfWidth = Math.max(0.07, 0.14 - reps * 0.004)
  return [0.5 - halfWidth, 0.5 + halfWidth]
}

export type CurlEvent = 'rep' | 'miss' | 'done' | null

export function stepCurl(state: CurlState, delta: number, pressed: boolean): CurlEvent {
  state.elapsed += delta
  state.sinceRep += delta
  if (state.elapsed >= SET_SECONDS) {
    return 'done'
  }
  state.marker += state.direction * markerSpeed(state.reps) * delta
  if (state.marker >= 1) {
    state.marker = 2 - state.marker
    state.direction = -1
  } else if (state.marker <= 0) {
    state.marker = -state.marker
    state.direction = 1
  }
  if (!pressed) {
    return null
  }
  const [low, high] = greenZone(state.reps)
  if (state.marker >= low && state.marker <= high) {
    state.reps += 1
    state.sinceRep = 0
    return 'rep'
  }
  state.misses += 1
  return 'miss'
}
