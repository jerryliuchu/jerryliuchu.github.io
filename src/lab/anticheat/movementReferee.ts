import { markTampered, type TamperDetails, type TamperReason } from '../../state/integrity'
import type { PlayerController, Vec3 } from '../physics/playerController'
import { RUNNING_SHOES_MULTIPLIER } from '../physics/tuning'

/**
 * Watches the player after every physics step for motion the game can't produce: rising faster than a jump, climbing
 * higher than a jump reaches, covering ground faster than the running shoes allow, or appearing somewhere new without
 * the game moving them there. Honest play stays well inside every limit (tests/unit/movementReferee.test.ts fuzzes it
 * on the real lab). When a check fails, the player goes back to the last ground they really stood on, so a fly or
 * speed hack visibly doesn't work, and the visit is marked as tampered.
 *
 * It only sees the player, not how they were moved, so it catches a DevTools breakpoint, a console snippet or an
 * edited bundle alike, as long as the edit leaves this check running.
 */

/** Steps in the sliding window the horizontal speed is judged over (a quarter of a second at 120 Hz). */
const SPEED_WINDOW_STEPS = 30
/**
 * The horizontal speed honest play stays under over a window, as a multiple of the fastest sprint. Landing on an edge
 * can turn some fall speed into a brief sideways slide, so this leaves room well above a plain sprint.
 */
const SPEED_ALLOWANCE = 2
/** Metres a window may add for collision pushes (walking into a corner, a door closing beside the player). */
const PUSH_ALLOWANCE = 0.5
/** Extra height allowed above a jump's peak and the ledge assist, for rounding and edge contacts. */
const RISE_MARGIN = 0.3
/** Upward speed slack: a jump sets exactly the jump speed, and contacts can never add to it. */
const RISE_SPEED_MARGIN = 0.01
/** Violations after the first are logged this rarely, since a running hack trips a check every step. */
const LOG_EVERY = 120

export type MovementViolation = 'non-finite' | 'unexplained-teleport' | 'rising-too-fast' | 'too-high' | 'too-fast'

const TAMPER_REASONS: Record<MovementViolation, TamperReason> = {
  'non-finite': 'state',
  'unexplained-teleport': 'teleport',
  'rising-too-fast': 'flight',
  'too-high': 'flight',
  'too-fast': 'speed',
}

interface Spot {
  x: number
  y: number
  z: number
}

export class MovementReferee {
  /** Teleports the game itself made (travel, climbing exits, resets) or this referee made, not yet seen. */
  private allowedTeleports = 0
  /** Where the latest of those put the player; judging starts again from there. */
  private allowedTarget: Spot | null = null
  private seenTeleports: number
  /** Feet height where the player last stood on something; airborne height is judged from here. */
  private groundY: number
  /** Where the player last stood with every check passing: where a caught cheater is put back. */
  private readonly lastGround: Spot
  /** Recent positions, one per step, for the windowed speed check. */
  private readonly recent: Spot[] = []
  private violations = 0

  private readonly maxRiseSpeed: number
  private readonly maxRise: number
  private readonly maxWindowDistance: number

  constructor(private readonly player: PlayerController) {
    const { jumpSpeed, gravity, ledgeAssistHeight, sprintSpeed, fixedStep } = player.tuning
    this.maxRiseSpeed = jumpSpeed + RISE_SPEED_MARGIN
    this.maxRise = jumpSpeed ** 2 / (2 * gravity) + ledgeAssistHeight + RISE_MARGIN
    this.maxWindowDistance = sprintSpeed * RUNNING_SHOES_MULTIPLIER * SPEED_ALLOWANCE * SPEED_WINDOW_STEPS * fixedStep + PUSH_ALLOWANCE
    this.seenTeleports = player.teleports
    this.groundY = player.position.y
    this.lastGround = copyOf(player.position)
  }

  /** The game is about to move the player to `target` itself (placePlayer); that teleport is not a cheat. */
  allowTeleport(target: Vec3): void {
    this.allowedTeleports += 1
    this.allowedTarget = copyOf(target)
  }

  /** Judges the step the player just took; called from a step listener. */
  judgeStep(): void {
    const violation = this.findViolation()
    if (violation === null) {
      this.remember()
      return
    }
    this.violations += 1
    const details = this.detailsOf(violation)
    if (this.violations === 1 || this.violations % LOG_EVERY === 0) {
      console.warn('lab.anticheat.violation', { violation, count: this.violations, ...details })
    }
    markTampered(TAMPER_REASONS[violation], { violation, ...details })
    // Too fast: back to where the speed window began, so the hack gains no ground. Anything else: back to the ground.
    const windowStart = this.recent[0]
    this.putBack(violation === 'too-fast' && windowStart !== undefined ? windowStart : this.lastGround)
  }

  private findViolation(): MovementViolation | null {
    const { position, velocity } = this.player
    if (!isFiniteSpot(position) || !isFiniteSpot(velocity)) {
      return 'non-finite'
    }
    if (this.player.teleports !== this.seenTeleports) {
      const unexplained = this.player.teleports - this.seenTeleports - this.allowedTeleports
      this.seenTeleports = this.player.teleports
      this.allowedTeleports = 0
      if (unexplained > 0) {
        // Judged from the last real ground, which is where the player goes back to.
        return 'unexplained-teleport'
      }
      // This step started where the game put the player, so it is judged from there.
      this.startOver(this.allowedTarget ?? copyOf(position))
      this.allowedTarget = null
    }
    if (velocity.y > this.maxRiseSpeed) {
      return 'rising-too-fast'
    }
    if (!this.player.grounded && position.y - this.groundY > this.maxRise) {
      return 'too-high'
    }
    const windowStart = this.recent.length >= SPEED_WINDOW_STEPS ? this.recent[this.recent.length - SPEED_WINDOW_STEPS] : this.recent[0]
    if (windowStart !== undefined && Math.hypot(position.x - windowStart.x, position.z - windowStart.z) > this.maxWindowDistance) {
      return 'too-fast'
    }
    return null
  }

  /** After a teleport the game made, judging starts again from where it put the player. */
  private startOver(spot: Spot): void {
    this.recent.length = 0
    this.recent.push(spot)
    this.groundY = spot.y
    setSpot(this.lastGround, spot)
  }

  private remember(): void {
    const { position } = this.player
    this.recent.push(copyOf(position))
    if (this.recent.length > SPEED_WINDOW_STEPS) {
      this.recent.shift()
    }
    if (this.player.grounded) {
      this.groundY = position.y
      setSpot(this.lastGround, position)
    }
  }

  private putBack(spot: Spot): void {
    this.allowTeleport(spot)
    this.player.teleport(spot.x, spot.y, spot.z)
  }

  private detailsOf(violation: MovementViolation): TamperDetails {
    const { position, velocity } = this.player
    return {
      x: round(position.x),
      y: round(position.y),
      z: round(position.z),
      vy: round(velocity.y),
      groundY: round(this.groundY),
      ...(violation === 'too-high' ? { maxRise: round(this.maxRise) } : {}),
    }
  }
}

function isFiniteSpot(spot: Vec3): boolean {
  return Number.isFinite(spot.x) && Number.isFinite(spot.y) && Number.isFinite(spot.z)
}

function copyOf(spot: Vec3): Spot {
  return { x: spot.x, y: spot.y, z: spot.z }
}

function setSpot(target: Spot, source: Vec3): void {
  target.x = source.x
  target.y = source.y
  target.z = source.z
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000
}
