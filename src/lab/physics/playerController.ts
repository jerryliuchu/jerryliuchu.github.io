import { capsuleBoxContact, footprintDistanceSquared, footprintOverlapsTop, type Contact } from './capsule'
import type { BoxCollider, ColliderWorld } from './colliders'
import { DEFAULT_TUNING, RUNNING_SHOES_MULTIPLIER, type PlayerTuning } from './tuning'

export { DEFAULT_TUNING, RUNNING_SHOES_MULTIPLIER, type PlayerTuning } from './tuning'

/** What the player wants to do this frame, from the keyboard or the touch joystick. */
export interface MoveIntent {
  /** −1 (left) … 1 (right). */
  strafe: number
  /** −1 (back) … 1 (forward). */
  forward: number
  sprint: boolean
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

/** Called after every fixed step, with the player as it stands at the end of that step. */
export type StepListener = (player: PlayerController) => void

const GROUND_NORMAL_Y = 0.6
const COLLISION_ITERATIONS = 4
/** The longest frame update() turns into steps; a longer stall (a hidden tab, a debugger pause) just slows the game. */
const LONGEST_FRAME_SECONDS = 0.25
/**
 * Tops within this of the feet count as level with them: stepUp only climbs tops higher than this, and snapDown holds
 * the feet on tops up to this far above them. It is several times the gravity·fixedStep² (1.4 mm) a standing player
 * sinks each step, so a player standing on a top without touching it (their axis just past its edge) stays on it.
 */
const LEVEL_TOLERANCE = 0.01
/**
 * The share of the radius around the axis that must be over a top to stand on it. Less than the whole radius, so
 * walking off a ledge drops the player before they would visibly stand on air.
 */
const SUPPORT_FOOTPRINT = 0.6
/** How often a repeated non-finite state is logged, in occurrences, so a console loop can't flood the log. */
const NON_FINITE_LOG_EVERY = 600

/**
 * A kinematic first-person character: an upright capsule that walks, sprints, jumps and climbs small steps through
 * a world of boxes. It steps at a fixed rate (120 Hz), whatever the frame rate, so jumps feel the same on a phone at
 * 30 fps and a laptop at 120 fps, and fast movement cannot pass through thin walls.
 */
export class PlayerController {
  /** Feet position after the latest fixed step. */
  readonly position: Vec3 = { x: 0, y: 0, z: 0 }
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 }
  /** Feet position blended between the last two fixed steps, for smooth rendering at any frame rate. */
  readonly renderPosition: Vec3 = { x: 0, y: 0, z: 0 }
  grounded = false
  /** The tag of the box the player stands on ("foam", a course pad), or null. */
  groundTag: string | null = null
  onJump: (() => void) | null = null
  /** Called on touching down, with the downward speed at impact (m/s). */
  onLand: ((impactSpeed: number) => void) | null = null

  private readonly frozenTuning: Readonly<PlayerTuning>
  private speedMultiplier = 1
  private readonly previousPosition: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly lastFinitePosition: Vec3 = { x: 0, y: 0, z: 0 }
  private timeSinceGrounded = Number.POSITIVE_INFINITY
  private timeSinceJumpRequest = Number.POSITIVE_INFINITY
  private accumulator = 0
  private readonly nearby: BoxCollider[] = []
  private readonly contact: Contact = { nx: 0, ny: 0, nz: 0, depth: 0 }
  /** The box the player stands on, or null. */
  private groundBox: BoxCollider | null = null
  /**
   * The ledge stepUp last lifted a walking player onto from beside it. stepUp lifts as soon as the capsule's rim is
   * over a ledge, before the axis is over enough of it to stand there, so snapDown holds the player on this one box
   * with the whole radius until they have walked onto it (or off it).
   */
  private climbedLedge: BoxCollider | null = null
  private stepCount = 0
  /** The step on which the player last jumped, while they are still in the air from it. */
  private jumpStep: number | null = null
  private teleportCount = 0
  private nonFiniteCount = 0
  private readonly stepListeners = new Set<StepListener>()

  constructor(
    private readonly world: ColliderWorld,
    tuning: Readonly<PlayerTuning> = DEFAULT_TUNING,
  ) {
    // A private frozen copy: a console snippet that reaches the player can neither edit nor swap the jump or gravity.
    this.frozenTuning = Object.freeze({ ...tuning })
  }

  get tuning(): Readonly<PlayerTuning> {
    return this.frozenTuning
  }

  /** Whether walking and sprinting get the running shoes' boost. */
  get runningShoes(): boolean {
    return this.speedMultiplier === RUNNING_SHOES_MULTIPLIER
  }

  setRunningShoes(on: boolean): void {
    this.speedMultiplier = on ? RUNNING_SHOES_MULTIPLIER : 1
  }

  /**
   * Fixed steps simulated so far. Timed runs count these instead of reading a clock, so a frame's timing (a stall, a
   * clock set back) can neither stretch nor shrink a recorded time.
   */
  get steps(): number {
    return this.stepCount
  }

  /**
   * Simulated seconds since the feet left the floor in a jump, while still airborne from it; null otherwise. The
   * basketball game times jump shots by it.
   */
  get secondsSinceJump(): number | null {
    return this.jumpStep === null ? null : (this.stepCount - this.jumpStep) * this.tuning.fixedStep
  }

  /** How many times the player has been teleported; a run that sees this change was not run on foot. */
  get teleports(): number {
    return this.teleportCount
  }

  /** Calls `listener` after every fixed step, for systems that must notice the exact step something happened on. */
  addStepListener(listener: StepListener): () => void {
    this.stepListeners.add(listener)
    return () => this.stepListeners.delete(listener)
  }

  /** Moves the player instantly, with no velocity and no blending from the old spot. */
  teleport(x: number, y: number, z: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      // A non-finite spot would also become the spot keepFinite falls back to, losing the player for good.
      console.warn('lab.player.teleportRejected', { x, y, z })
      return
    }
    this.teleportCount += 1
    for (const point of [this.position, this.previousPosition, this.renderPosition, this.lastFinitePosition]) {
      point.x = x
      point.y = y
      point.z = z
    }
    this.velocity.x = 0
    this.velocity.y = 0
    this.velocity.z = 0
    this.accumulator = 0
    this.grounded = false
    this.groundBox = null
    this.groundTag = null
    this.climbedLedge = null
    this.jumpStep = null
    this.timeSinceGrounded = Number.POSITIVE_INFINITY
    this.timeSinceJumpRequest = Number.POSITIVE_INFINITY
  }

  /** Asks for a jump; it happens within the jump buffer time if the player is (or soon is) on the ground. */
  requestJump(): void {
    this.timeSinceJumpRequest = 0
  }

  /**
   * Advances the simulation by one frame's worth of time.
   * @param yaw the facing direction, as the camera's three.js rotation.y (0 faces −z).
   */
  update(frameSeconds: number, intent: MoveIntent, yaw: number): void {
    const { fixedStep, maxStepsPerFrame } = this.tuning
    this.keepFinite()
    this.accumulator += Number.isFinite(frameSeconds) ? Math.min(Math.max(frameSeconds, 0), LONGEST_FRAME_SECONDS) : 0
    let steps = 0
    while (this.accumulator >= fixedStep && steps < maxStepsPerFrame) {
      this.accumulator -= fixedStep
      steps += 1
      const teleportsBefore = this.teleportCount
      this.runStep(fixedStep, intent, yaw)
      if (this.teleportCount !== teleportsBefore) {
        // The player was moved during the step (a step listener resetting a course run): the rest of this frame's
        // time belonged to the old spot.
        break
      }
    }
    if (steps === maxStepsPerFrame) {
      this.accumulator = 0
    }
    const blend = this.accumulator / fixedStep
    this.renderPosition.x = this.previousPosition.x + (this.position.x - this.previousPosition.x) * blend
    this.renderPosition.y = this.previousPosition.y + (this.position.y - this.previousPosition.y) * blend
    this.renderPosition.z = this.previousPosition.z + (this.position.z - this.previousPosition.z) * blend
  }

  private runStep(dt: number, intent: MoveIntent, yaw: number): void {
    this.previousPosition.x = this.position.x
    this.previousPosition.y = this.position.y
    this.previousPosition.z = this.position.z
    this.step(dt, intent, yaw)
    this.keepFinite()
    this.stepCount += 1
    for (const listener of this.stepListeners) {
      listener(this)
    }
  }

  private step(dt: number, intent: MoveIntent, yaw: number): void {
    const tuning = this.tuning
    const velocity = this.velocity
    const position = this.position
    const wasGrounded = this.grounded

    this.steer(dt, intent, yaw)
    const jumped = this.tryJump()
    velocity.y = Math.max(velocity.y - tuning.gravity * dt, -tuning.maxFallSpeed)
    const fallSpeedBeforeContact = -velocity.y

    position.x += velocity.x * dt
    position.y += velocity.y * dt
    position.z += velocity.z * dt

    this.queryNearby()
    const liftedOnto = this.liftOntoLedge(wasGrounded, jumped)
    this.resolveCollisions(wasGrounded)
    if (!this.grounded && !jumped && velocity.y <= 0) {
      if (wasGrounded) {
        this.snapDown()
      } else if (liftedOnto !== null && this.isSupportedBy(liftedOnto)) {
        // The ledge assist put the feet on a top with no fall speed left: that is a landing, even with no contact.
        this.standOn(liftedOnto)
      }
    }
    this.updateClimbedLedge()

    if (this.grounded) {
      if (!wasGrounded && fallSpeedBeforeContact > 0) {
        this.onLand?.(fallSpeedBeforeContact)
      }
      this.jumpStep = null
      this.timeSinceGrounded = 0
    } else {
      this.timeSinceGrounded += dt
    }
    this.timeSinceJumpRequest += dt
  }

  /** Walks the feet up a step, or lands a jump that came up just short on a ledge; returns that ledge, if any. */
  private liftOntoLedge(wasGrounded: boolean, jumped: boolean): BoxCollider | null {
    const tuning = this.tuning
    if (wasGrounded && !jumped) {
      const ledge = this.stepUp(tuning.stepHeight)
      if (ledge !== null) {
        this.climbedLedge = this.isSupportedBy(ledge) ? null : ledge
      }
      return ledge
    }
    if (!wasGrounded && this.velocity.y <= 2) {
      return this.stepUp(tuning.ledgeAssistHeight)
    }
    return null
  }

  /** Horizontal velocity eases toward the wanted velocity; in the air, only while there is input. */
  private steer(dt: number, intent: MoveIntent, yaw: number): void {
    const tuning = this.tuning
    const velocity = this.velocity
    let strafe = intent.strafe
    let forward = intent.forward
    const inputLength = Math.hypot(strafe, forward)
    if (inputLength > 1) {
      strafe /= inputLength
      forward /= inputLength
    }
    const sin = Math.sin(yaw)
    const cos = Math.cos(yaw)
    const speed = (intent.sprint ? tuning.sprintSpeed : tuning.walkSpeed) * this.speedMultiplier
    const targetX = (strafe * cos - forward * sin) * speed
    const targetZ = (-strafe * sin - forward * cos) * speed
    const hasInput = inputLength > 0.01
    if (this.grounded || hasInput) {
      const response = this.grounded ? tuning.groundResponse : tuning.groundResponse * tuning.airControl
      const blend = 1 - Math.exp(-response * dt)
      velocity.x += (targetX - velocity.x) * blend
      velocity.z += (targetZ - velocity.z) * blend
    }
  }

  /** Jumps if one was asked for within the buffer time while the player is on the ground or just left it. */
  private tryJump(): boolean {
    const tuning = this.tuning
    if (this.timeSinceJumpRequest > tuning.jumpBufferTime || this.timeSinceGrounded > tuning.coyoteTime) {
      return false
    }
    this.velocity.y = tuning.jumpSpeed
    this.grounded = false
    this.groundBox = null
    this.groundTag = null
    this.climbedLedge = null
    this.timeSinceGrounded = Number.POSITIVE_INFINITY
    this.timeSinceJumpRequest = Number.POSITIVE_INFINITY
    this.jumpStep = this.stepCount
    this.onJump?.()
    return true
  }

  private queryNearby(): void {
    const reach = this.tuning.radius + 0.6
    const { x, z } = this.position
    this.world.query(x - reach, z - reach, x + reach, z + reach, this.nearby)
  }

  /**
   * Lifts the feet onto a ledge the capsule is moving into, if it is low enough and there is headroom above it, and
   * returns that ledge. Only ledges the feet were already below count: a surface the player is landing on from above
   * is a normal landing, which collision resolution handles. A ledge the axis isn't over yet counts only while the
   * player moves toward it, so standing, falling or walking away beside a low ledge never lifts the feet onto its rim.
   */
  private stepUp(maxRise: number): BoxCollider | null {
    const { radius } = this.tuning
    const position = this.position
    const feetBeforeStep = this.previousPosition.y
    let ledge: BoxCollider | null = null
    for (const box of this.nearby) {
      const rise = box.top - position.y
      if (
        rise > LEVEL_TOLERANCE &&
        rise <= maxRise &&
        feetBeforeStep < box.top - 0.001 &&
        (ledge === null || box.top > ledge.top) &&
        footprintOverlapsTop(position.x, position.z, radius, box) &&
        (this.isSupportedBy(box) || this.isMovingToward(box))
      ) {
        ledge = box
      }
    }
    if (ledge === null) {
      return null
    }
    const liftedY = ledge.top + 0.001
    for (const box of this.nearby) {
      if (box.top <= ledge.top + 0.001) {
        continue
      }
      const contact = capsuleBoxContact(position.x, liftedY, position.z, this.tuning, box, this.contact)
      if (contact !== null && contact.depth > 0.01) {
        return null
      }
    }
    position.y = liftedY
    if (this.velocity.y < 0) {
      this.velocity.y = 0
    }
    return ledge
  }

  private resolveCollisions(wasGrounded: boolean): void {
    const position = this.position
    const velocity = this.velocity
    // Contacts can stop a rise or a fall but never start or speed up a rise: sliding along a slanted edge would
    // otherwise turn horizontal speed into lift, launching a sprinter who grazes a ledge's rim far above a jump.
    const fastestRise = Math.max(velocity.y, 0)
    this.grounded = false
    this.groundBox = null
    this.groundTag = null
    for (let iteration = 0; iteration < COLLISION_ITERATIONS; iteration++) {
      let touched = false
      for (const box of this.nearby) {
        const contact = capsuleBoxContact(position.x, position.y, position.z, this.tuning, box, this.contact)
        if (contact === null) {
          continue
        }
        touched = true
        if (contact.ny > GROUND_NORMAL_Y && velocity.y <= 0 && this.isSupportedBy(box)) {
          // Standing on a top puts the feet on it. Pushing out along a rim contact's slanted normal instead would
          // nudge the feet outward every step, slowly sliding a player who stands near the edge off it.
          position.y = box.top
        } else {
          if (wasGrounded && contact.ny > 0 && contact.ny <= GROUND_NORMAL_Y) {
            // A walking player touching a ledge's edge with the rounded bottom of the capsule would otherwise be
            // pushed upward and lose their footing; treat the edge as a wall, and leave climbing to stepUp.
            this.flattenEdgeContact(contact)
          }
          position.x += contact.nx * contact.depth
          position.y += contact.ny * contact.depth
          position.z += contact.nz * contact.depth
        }
        if (contact.ny > GROUND_NORMAL_Y) {
          // A rising player brushing a top's rim is passing it, not standing on it; grounding them there would
          // restart coyote time and allow a second jump in mid-air.
          if (velocity.y <= 0) {
            velocity.y = 0
            this.grounded = true
            this.groundBox = box
            this.groundTag = box.tag
          }
        } else if (contact.ny < -GROUND_NORMAL_Y) {
          if (velocity.y > 0) {
            velocity.y = 0
          }
        } else {
          // Slide along walls and ledge edges: remove only the part of the velocity that points into them.
          const into = velocity.x * contact.nx + velocity.y * contact.ny + velocity.z * contact.nz
          if (into < 0) {
            velocity.x -= contact.nx * into
            velocity.y = Math.min(velocity.y - contact.ny * into, fastestRise)
            velocity.z -= contact.nz * into
          }
        }
      }
      if (!touched) {
        break
      }
    }
  }

  /**
   * Turns a diagonal contact against a box's top edge into a horizontal one with the same separation: the push that
   * moves the capsule's axis far enough sideways that its bottom sphere clears the edge.
   */
  private flattenEdgeContact(contact: Contact): void {
    const { radius } = this.tuning
    const horizontal = Math.hypot(contact.nx, contact.nz)
    if (horizontal < 1e-6) {
      return
    }
    const separation = radius - contact.depth
    const verticalOffset = contact.ny * separation
    const horizontalNeeded = Math.sqrt(Math.max(0, radius * radius - verticalOffset * verticalOffset))
    contact.depth = Math.max(0, horizontalNeeded - horizontal * separation)
    contact.nx /= horizontal
    contact.nz /= horizontal
    contact.ny = 0
  }

  /** Keeps the feet on the ground when walking down a step, instead of briefly falling. */
  private snapDown(): void {
    const { stepHeight } = this.tuning
    const position = this.position
    let ground: BoxCollider | null = null
    for (const box of this.nearby) {
      if (
        box.top <= position.y + LEVEL_TOLERANCE &&
        box.top >= position.y - stepHeight &&
        (ground === null || box.top > ground.top) &&
        this.canStandOn(box)
      ) {
        ground = box
      }
    }
    if (ground !== null) {
      this.standOn(ground)
    }
  }

  private standOn(box: BoxCollider): void {
    this.position.y = box.top
    this.velocity.y = 0
    this.grounded = true
    this.groundBox = box
    this.groundTag = box.tag
  }

  /** A ledge being climbed holds the feet anywhere under the capsule; any other top only under its support footprint. */
  private canStandOn(box: BoxCollider): boolean {
    if (box === this.climbedLedge) {
      return footprintOverlapsTop(this.position.x, this.position.z, this.tuning.radius, box)
    }
    return this.isSupportedBy(box)
  }

  private isSupportedBy(box: BoxCollider): boolean {
    return footprintOverlapsTop(this.position.x, this.position.z, this.tuning.radius * SUPPORT_FOOTPRINT, box)
  }

  /** Whether this step brought the axis closer to the box's footprint. */
  private isMovingToward(box: BoxCollider): boolean {
    const before = footprintDistanceSquared(this.previousPosition.x, this.previousPosition.z, box)
    return footprintDistanceSquared(this.position.x, this.position.z, box) < before
  }

  /** A climb ends once the player stands over the ledge like any other top, or stops standing on it. */
  private updateClimbedLedge(): void {
    const ledge = this.climbedLedge
    if (ledge !== null && (!this.grounded || this.groundBox !== ledge || this.isSupportedBy(ledge))) {
      this.climbedLedge = null
    }
  }

  /** Puts the player back at their last finite position, at rest, if a console edit or a bug left NaN or ∞ behind. */
  private keepFinite(): void {
    if (isFiniteVec3(this.position) && isFiniteVec3(this.velocity)) {
      copyVec3(this.lastFinitePosition, this.position)
      return
    }
    this.nonFiniteCount += 1
    if (this.nonFiniteCount % NON_FINITE_LOG_EVERY === 1) {
      console.warn('lab.player.nonFiniteState', {
        position: { ...this.position },
        velocity: { ...this.velocity },
        restoredTo: { ...this.lastFinitePosition },
        occurrences: this.nonFiniteCount,
      })
    }
    copyVec3(this.position, this.lastFinitePosition)
    copyVec3(this.previousPosition, this.lastFinitePosition)
    this.velocity.x = 0
    this.velocity.y = 0
    this.velocity.z = 0
    this.grounded = false
    this.groundBox = null
    this.groundTag = null
    this.climbedLedge = null
  }
}

function isFiniteVec3(vector: Vec3): boolean {
  return Number.isFinite(vector.x) && Number.isFinite(vector.y) && Number.isFinite(vector.z)
}

function copyVec3(target: Vec3, source: Vec3): void {
  target.x = source.x
  target.y = source.y
  target.z = source.z
}
