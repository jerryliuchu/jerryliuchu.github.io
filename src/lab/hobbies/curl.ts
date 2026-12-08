/**
 * The dumbbell curl game: a marker sweeps back and forth along a bar, crossing the green zone in its middle once per
 * sweep. The first press in a pass through the green counts as a rep. Any other press is a miss, and a miss outside
 * the green also spends the marker's next pass. So a set rewards timing rather than pressing fast, and never scores
 * more than one rep per pass. It speeds up as the reps add up. One set lasts 30 seconds.
 */
export const SET_SECONDS = 30

export interface CurlState {
  elapsed: number
  /** Bar lengths the marker has covered since the set began; its position folds this back and forth onto 0…1. */
  travel: number
  reps: number
  misses: number
  /** The latest pass through the green that has scored or been spent by a miss (−1 before the first). */
  spentPass: number
  /** Seconds since the last rep, for the lift animation. */
  sinceRep: number
}

export function startCurl(): CurlState {
  return { elapsed: 0, travel: 0, reps: 0, misses: 0, spentPass: -1, sinceRep: 10 }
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

/** Where the marker is along the bar, 0…1: rising on even sweeps, falling on odd ones. */
export function markerPosition(state: CurlState): number {
  const phase = state.travel % 2
  return phase <= 1 ? phase : 2 - phase
}

function isInGreen(state: CurlState): boolean {
  const [low, high] = greenZone(state.reps)
  const marker = markerPosition(state)
  return marker >= low && marker <= high
}

/**
 * The pass through the green that a press now belongs to: this sweep's until the marker is past the green, then the
 * next sweep's. The green sits in the middle of the bar, so each sweep crosses it exactly once.
 */
function currentPass(state: CurlState): number {
  const sweep = Math.floor(state.travel)
  const [low, high] = greenZone(state.reps)
  const marker = markerPosition(state)
  const rising = sweep % 2 === 0
  const pastGreen = rising ? marker > high : marker < low
  return pastGreen ? sweep + 1 : sweep
}

/** Whether a press in the green on the marker's current or next pass would score; the HUD dims the green when not. */
export function passCanScore(state: CurlState): boolean {
  return currentPass(state) > state.spentPass
}

/**
 * The most reps a set can score: a rep on every pass, each pressed the moment the marker reaches the green. Pressing
 * later in the green only delays the speed-ups, so no set beats this at any frame rate.
 */
export function mostRepsPerSet(): number {
  let elapsed = 0
  let travel = 0
  let reps = 0
  for (;;) {
    const [low, high] = greenZone(reps)
    const rising = reps % 2 === 0
    const reachesGreenAt = reps + (rising ? low : 1 - high)
    elapsed += (reachesGreenAt - travel) / markerSpeed(reps)
    if (elapsed >= SET_SECONDS) {
      return reps
    }
    travel = reachesGreenAt
    reps += 1
  }
}

export type CurlEvent = 'rep' | 'miss' | 'done' | null

export function stepCurl(state: CurlState, delta: number, pressed: boolean): CurlEvent {
  state.elapsed += delta
  state.sinceRep += delta
  if (state.elapsed >= SET_SECONDS) {
    return 'done'
  }
  state.travel += markerSpeed(state.reps) * delta
  if (!pressed) {
    return null
  }
  const pass = currentPass(state)
  if (isInGreen(state) && pass > state.spentPass) {
    state.reps += 1
    state.spentPass = pass
    state.sinceRep = 0
    return 'rep'
  }
  // A second press in the green finds its pass already spent; a press outside the green spends the coming one.
  state.misses += 1
  state.spentPass = Math.max(state.spentPass, pass)
  return 'miss'
}
