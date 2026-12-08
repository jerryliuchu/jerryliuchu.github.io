import { markTampered } from '../../state/integrity'

/**
 * Notices a game clock running faster or slower than real time. The game measures time with performance.now (through
 * three.js's Clock); a speed hack scales that clock, or calls the frame callbacks several times per frame, and a slowed
 * clock gives slow motion that makes the timing games easy. Either way the frame times the game is handed stop adding
 * up to the time Date.now says has passed, so the two are compared over windows of several seconds.
 *
 * Honest machines keep the two in step, whatever their frame rate: a slow device has long frames, but they are real
 * time. Gaps where they legitimately part (a hidden tab, a laptop waking from sleep, the system clock being set) show
 * up as one frame where the wall clock jumps, and judging restarts after it.
 */

/** Seconds of wall time a window lasts before it is judged. */
const WINDOW_SECONDS = 4
/** Frame time over wall time must stay within these over a window. */
const SLOWEST_RATIO = 0.8
const FASTEST_RATIO = 1.25
/** A single frame whose wall time runs this much past its frame time (or backwards) restarts the window. */
const JUMP_SECONDS = 1

export class ClockReferee {
  private windowStart: number | null = null
  private lastWall = 0
  private frameSeconds = 0

  /** Takes one frame's time, as R3F handed it to the game loop, and the wall clock (ms) at that moment. */
  observe(rawDelta: number, wallMs: number, hidden: boolean): void {
    if (hidden || !Number.isFinite(rawDelta) || rawDelta < 0 || this.windowStart === null) {
      this.restart(wallMs)
      return
    }
    const wallDelta = (wallMs - this.lastWall) / 1000
    // Only the wall clock jumps honestly (forward over a sleep, either way when the system clock is set); a frame far
    // longer than the wall time it took is the game's own clock running fast, and is judged like any other.
    if (wallDelta < 0 || wallDelta - rawDelta > JUMP_SECONDS) {
      console.info('lab.anticheat.clockGap', { frameSeconds: rawDelta, wallSeconds: wallDelta })
      this.restart(wallMs)
      return
    }
    this.lastWall = wallMs
    this.frameSeconds += rawDelta
    const wallSeconds = (wallMs - this.windowStart) / 1000
    if (wallSeconds < WINDOW_SECONDS) {
      return
    }
    const ratio = this.frameSeconds / wallSeconds
    if (ratio < SLOWEST_RATIO || ratio > FASTEST_RATIO) {
      markTampered('time', { ratio: Math.round(ratio * 1000) / 1000, wallSeconds: Math.round(wallSeconds * 10) / 10 })
    }
    this.restart(wallMs)
  }

  private restart(wallMs: number): void {
    this.windowStart = wallMs
    this.lastWall = wallMs
    this.frameSeconds = 0
  }
}
