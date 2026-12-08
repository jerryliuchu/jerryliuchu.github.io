import type { CapsuleShape } from './capsule'

/**
 * How the player moves, as plain frozen data. It lives apart from the controller so the record rules, which load
 * with the boot code, can derive their limits from it without pulling the physics classes into the boot chunk.
 */

/** How the player moves. Units are meters and seconds. */
export interface PlayerTuning extends CapsuleShape {
  eyeHeight: number
  walkSpeed: number
  sprintSpeed: number
  /** Upward speed at take-off: 6.6 m/s with 20 m/s² gravity peaks about 1.09 m up. */
  jumpSpeed: number
  gravity: number
  maxFallSpeed: number
  /** A jump still works this long after walking off a ledge. */
  coyoteTime: number
  /** A jump pressed this long before landing still happens on landing. */
  jumpBufferTime: number
  /** How quickly horizontal speed reaches its target on the ground (per second; higher is snappier). */
  groundResponse: number
  /** Fraction of the ground response available in the air. */
  airControl: number
  /** Ledges up to this high are walked up without jumping. */
  stepHeight: number
  /** A jump that comes up this short of a ledge still lands on it, to keep parkour forgiving. */
  ledgeAssistHeight: number
  fixedStep: number
  maxStepsPerFrame: number
}

/** Frozen, so a console snippet that reaches it can't give every player a higher jump or a slower fall. */
export const DEFAULT_TUNING: Readonly<PlayerTuning> = Object.freeze({
  radius: 0.35,
  height: 1.7,
  eyeHeight: 1.6,
  walkSpeed: 4.5,
  sprintSpeed: 7.5,
  jumpSpeed: 6.6,
  gravity: 20,
  maxFallSpeed: 30,
  coyoteTime: 0.12,
  jumpBufferTime: 0.12,
  groundResponse: 14,
  airControl: 0.35,
  stepHeight: 0.42,
  ledgeAssistHeight: 0.22,
  fixedStep: 1 / 120,
  maxStepsPerFrame: 12,
})

/** How much faster the running shoes make walking and sprinting. */
export const RUNNING_SHOES_MULTIPLIER = 1.6
