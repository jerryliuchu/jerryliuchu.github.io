import { capsuleBoxContact, footprintOverlapsTop, type CapsuleShape, type Contact } from './capsule'
import type { BoxCollider, ColliderWorld } from './colliders'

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

export const DEFAULT_TUNING: PlayerTuning = {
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
}

/** How much faster the running shoes make walking and sprinting. */
export const RUNNING_SHOES_MULTIPLIER = 1.6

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
  /** Multiplies walk and sprint speed (the running shoes set it to 1.6). */
  speedMultiplier = 1
  onJump: (() => void) | null = null
  /** Called on touching down, with the downward speed at impact (m/s). */
  onLand: ((impactSpeed: number) => void) | null = null

  private readonly previousPosition: Vec3 = { x: 0, y: 0, z: 0 }
  private timeSinceGrounded = Number.POSITIVE_INFINITY
  private timeSinceJumpRequest = Number.POSITIVE_INFINITY
  private accumulator = 0
  private readonly nearby: BoxCollider[] = []
  private readonly contact: Contact = { nx: 0, ny: 0, nz: 0, depth: 0 }
  private stepCount = 0
  private teleportCount = 0
  private readonly stepListeners = new Set<StepListener>()

  constructor(
    private readonly world: ColliderWorld,
    readonly tuning: PlayerTuning = DEFAULT_TUNING,
  ) {}

  /**
   * Fixed steps simulated so far. Timed runs count these instead of reading a clock, so a frame's timing (a stall, a
   * clock set back) can neither stretch nor shrink a recorded time.
   */
  get steps(): number {
    return this.stepCount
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
    this.teleportCount += 1
    for (const point of [this.position, this.previousPosition, this.renderPosition]) {
      point.x = x
      point.y = y
      point.z = z
    }
    this.velocity.x = 0
    this.velocity.y = 0
    this.velocity.z = 0
    this.accumulator = 0
    this.grounded = false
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
    // A long stall (a hidden tab, a debugger pause) must not turn into a huge burst of steps.
    this.accumulator += Math.min(Math.max(frameSeconds, 0), 0.25)
    let steps = 0
    while (this.accumulator >= fixedStep && steps < maxStepsPerFrame) {
      this.previousPosition.x = this.position.x
      this.previousPosition.y = this.position.y
      this.previousPosition.z = this.position.z
      this.step(fixedStep, intent, yaw)
      this.accumulator -= fixedStep
      steps += 1
      this.stepCount += 1
      for (const listener of this.stepListeners) {
        listener(this)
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

  private step(dt: number, intent: MoveIntent, yaw: number): void {
    const tuning = this.tuning
    const velocity = this.velocity
    const position = this.position

    // Horizontal velocity eases toward the wanted velocity; in the air, only while there is input.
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

    let jumped = false
    if (this.timeSinceJumpRequest <= tuning.jumpBufferTime && this.timeSinceGrounded <= tuning.coyoteTime) {
      velocity.y = tuning.jumpSpeed
      jumped = true
      this.grounded = false
      this.timeSinceGrounded = Number.POSITIVE_INFINITY
      this.timeSinceJumpRequest = Number.POSITIVE_INFINITY
      this.onJump?.()
    }

    velocity.y = Math.max(velocity.y - tuning.gravity * dt, -tuning.maxFallSpeed)
    const wasGrounded = this.grounded
    const fallSpeedBeforeContact = -velocity.y

    position.x += velocity.x * dt
    position.y += velocity.y * dt
    position.z += velocity.z * dt

    this.queryNearby()
    if (wasGrounded && !jumped) {
      this.stepUp(tuning.stepHeight)
    } else if (!wasGrounded && velocity.y <= 2) {
      this.stepUp(tuning.ledgeAssistHeight)
    }
    this.resolveCollisions(wasGrounded)
    if (wasGrounded && !this.grounded && !jumped && velocity.y <= 0) {
      this.snapDown()
    }

    if (this.grounded) {
      if (!wasGrounded && fallSpeedBeforeContact > 0) {
        this.onLand?.(fallSpeedBeforeContact)
      }
      this.timeSinceGrounded = 0
    } else {
      this.timeSinceGrounded += dt
    }
    this.timeSinceJumpRequest += dt
  }

  private queryNearby(): void {
    const reach = this.tuning.radius + 0.6
    const { x, z } = this.position
    this.world.query(x - reach, z - reach, x + reach, z + reach, this.nearby)
  }

  /**
   * Lifts the feet onto a ledge the capsule is pushing into, if it is low enough and there is headroom above it.
   * Only ledges the feet were already below count: a surface the player is landing on from above is a normal
   * landing, which collision resolution handles.
   */
  private stepUp(maxRise: number): void {
    const { radius } = this.tuning
    const position = this.position
    const feetBeforeStep = this.previousPosition.y
    let stepTop = Number.NEGATIVE_INFINITY
    for (const box of this.nearby) {
      const rise = box.top - position.y
      if (
        rise > 0.01 &&
        rise <= maxRise &&
        feetBeforeStep < box.top - 0.001 &&
        box.top > stepTop &&
        footprintOverlapsTop(position.x, position.z, radius, box)
      ) {
        stepTop = box.top
      }
    }
    if (stepTop === Number.NEGATIVE_INFINITY) {
      return
    }
    const liftedY = stepTop + 0.001
    for (const box of this.nearby) {
      if (box.top <= stepTop + 0.001) {
        continue
      }
      const contact = capsuleBoxContact(position.x, liftedY, position.z, this.tuning, box, this.contact)
      if (contact !== null && contact.depth > 0.01) {
        return
      }
    }
    position.y = liftedY
    if (this.velocity.y < 0) {
      this.velocity.y = 0
    }
  }

  private resolveCollisions(wasGrounded: boolean): void {
    const position = this.position
    const velocity = this.velocity
    this.grounded = false
    this.groundTag = null
    for (let iteration = 0; iteration < COLLISION_ITERATIONS; iteration++) {
      let touched = false
      for (const box of this.nearby) {
        const contact = capsuleBoxContact(position.x, position.y, position.z, this.tuning, box, this.contact)
        if (contact === null) {
          continue
        }
        touched = true
        if (wasGrounded && contact.ny > 0 && contact.ny <= GROUND_NORMAL_Y) {
          // A walking player touching a ledge's edge with the rounded bottom of the capsule would otherwise be
          // pushed upward and lose their footing; treat the edge as a wall, and leave climbing to stepUp.
          this.flattenEdgeContact(contact)
        }
        position.x += contact.nx * contact.depth
        position.y += contact.ny * contact.depth
        position.z += contact.nz * contact.depth
        if (contact.ny > GROUND_NORMAL_Y) {
          this.grounded = true
          this.groundTag = box.tag
          if (velocity.y < 0) {
            velocity.y = 0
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
            velocity.y -= contact.ny * into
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
    const { stepHeight, radius } = this.tuning
    const position = this.position
    let groundTop = Number.NEGATIVE_INFINITY
    let groundTag: string | null = null
    for (const box of this.nearby) {
      if (
        box.top <= position.y + 0.001 &&
        box.top >= position.y - stepHeight &&
        box.top > groundTop &&
        footprintOverlapsTop(position.x, position.z, radius * 0.6, box)
      ) {
        groundTop = box.top
        groundTag = box.tag
      }
    }
    if (groundTop === Number.NEGATIVE_INFINITY) {
      return
    }
    position.y = groundTop
    this.velocity.y = 0
    this.grounded = true
    this.groundTag = groundTag
  }
}
