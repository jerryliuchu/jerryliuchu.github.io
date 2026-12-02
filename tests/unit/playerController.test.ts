import { describe, expect, it } from 'vitest'
import { capsuleBoxContact, type Contact } from '../../src/lab/physics/capsule'
import { ColliderWorld, makeBoxCollider, type BoxColliderSpec } from '../../src/lab/physics/colliders'
import { DEFAULT_TUNING, PlayerController, type MoveIntent } from '../../src/lab/physics/playerController'

const FLOOR: BoxColliderSpec = { center: [0, -0.5, 0], size: [200, 1, 200] }
const IDLE: MoveIntent = { strafe: 0, forward: 0, sprint: false }
const WALK_FORWARD: MoveIntent = { strafe: 0, forward: 1, sprint: false }
const SPRINT_FORWARD: MoveIntent = { strafe: 0, forward: 1, sprint: true }
/** Facing −z (yaw 0), so forward movement decreases z. */
const FACING_NEGATIVE_Z = 0

function playerIn(boxes: BoxColliderSpec[], at: [number, number, number] = [0, 0, 0]): PlayerController {
  const player = new PlayerController(new ColliderWorld(boxes.map(makeBoxCollider)))
  player.teleport(...at)
  return player
}

/** Runs the player for `seconds` at a steady frame rate, calling `each` after every frame. */
function run(
  player: PlayerController,
  seconds: number,
  intent: MoveIntent,
  { fps = 60, yaw = FACING_NEGATIVE_Z, each }: { fps?: number; yaw?: number; each?: (time: number) => void } = {},
): void {
  const frames = Math.round(seconds * fps)
  for (let frame = 1; frame <= frames; frame++) {
    player.update(1 / fps, intent, yaw)
    each?.(frame / fps)
  }
}

function horizontalSpeed(player: PlayerController): number {
  return Math.hypot(player.velocity.x, player.velocity.z)
}

describe('capsuleBoxContact', () => {
  const shape = { radius: 0.35, height: 1.7 }
  const contact: Contact = { nx: 0, ny: 0, nz: 0, depth: 0 }

  it('pushes a capsule sinking into a floor straight up', () => {
    const floor = makeBoxCollider(FLOOR)
    const result = capsuleBoxContact(0, -0.05, 0, shape, floor, contact)
    expect(result?.ny).toBeCloseTo(1)
    expect(result?.depth).toBeCloseTo(0.05)
  })

  it('pushes a capsule out of a wall turned 45° along the wall normal', () => {
    const wall = makeBoxCollider({ center: [0, 1, 0], size: [4, 2, 0.4], yaw: Math.PI / 4 })
    // The wall's face normal in world space, for rotation.y = 45°: (sin 45°, 0, cos 45°).
    const normal = [Math.SQRT1_2, Math.SQRT1_2]
    const offset = 0.2 + 0.3 // half thickness + less than one radius
    const result = capsuleBoxContact(normal[0]! * offset, 0, normal[1]! * offset, shape, wall, contact)
    expect(result?.nx).toBeCloseTo(Math.SQRT1_2)
    expect(result?.nz).toBeCloseTo(Math.SQRT1_2)
    expect(result?.ny).toBeCloseTo(0)
    expect(result?.depth).toBeCloseTo(0.05)
  })

  it('reports nothing for a capsule standing clear of a box', () => {
    const crate = makeBoxCollider({ center: [3, 0.5, 0], size: [1, 1, 1] })
    expect(capsuleBoxContact(0, 0, 0, shape, crate, contact)).toBeNull()
  })
})

describe('PlayerController', () => {
  it('stands still on the floor', () => {
    const player = playerIn([FLOOR])
    run(player, 1, IDLE)
    expect(player.grounded).toBe(true)
    expect(player.position.y).toBeCloseTo(0, 2)
    expect(horizontalSpeed(player)).toBe(0)
  })

  it('walks and sprints at their set speeds, in the facing direction', () => {
    const walker = playerIn([FLOOR])
    run(walker, 2, WALK_FORWARD)
    expect(horizontalSpeed(walker)).toBeCloseTo(DEFAULT_TUNING.walkSpeed, 2)
    expect(walker.position.z).toBeLessThan(-8)
    expect(Math.abs(walker.position.x)).toBeLessThan(1e-9)

    const sprinter = playerIn([FLOOR])
    run(sprinter, 2, SPRINT_FORWARD)
    expect(horizontalSpeed(sprinter)).toBeCloseTo(DEFAULT_TUNING.sprintSpeed, 2)

    const facingEast = playerIn([FLOOR])
    run(facingEast, 1, WALK_FORWARD, { yaw: -Math.PI / 2 })
    expect(facingEast.position.x).toBeGreaterThan(3)
  })

  it('keeps diagonal input at the same speed as straight input', () => {
    const player = playerIn([FLOOR])
    run(player, 2, { strafe: 1, forward: 1, sprint: false })
    expect(horizontalSpeed(player)).toBeCloseTo(DEFAULT_TUNING.walkSpeed, 2)
  })

  it('jumps to about 1.09 m and lands again', () => {
    const player = playerIn([FLOOR])
    run(player, 0.2, IDLE)
    let peak = 0
    player.requestJump()
    run(player, 1.2, IDLE, { each: () => (peak = Math.max(peak, player.position.y)) })
    const expectedPeak = DEFAULT_TUNING.jumpSpeed ** 2 / (2 * DEFAULT_TUNING.gravity)
    expect(peak).toBeGreaterThan(expectedPeak - 0.03)
    expect(peak).toBeLessThan(expectedPeak + 0.03)
    expect(player.grounded).toBe(true)
  })

  it('reports landings with their impact speed', () => {
    const player = playerIn([FLOOR], [0, 3, 0])
    const impacts: number[] = []
    player.onLand = (speed) => impacts.push(speed)
    run(player, 1.5, IDLE)
    expect(impacts).toHaveLength(1)
    expect(impacts[0]).toBeGreaterThan(7)
  })

  describe('coyote time', () => {
    // A ledge 2 m up whose far edge is at z = −2; the player walks off it toward −z.
    const ledge: BoxColliderSpec = { center: [0, 1, 0], size: [4, 2, 4] }
    const lowFloor: BoxColliderSpec = { center: [0, -0.5, 0], size: [200, 1, 200] }

    function jumpAfterLeavingLedge(delaySeconds: number): boolean {
      const player = playerIn([ledge, lowFloor], [0, 2, 0])
      let leftAt: number | null = null
      let jumped = false
      player.onJump = () => (jumped = true)
      for (let frame = 0; frame < 120 * 3; frame++) {
        player.update(1 / 120, WALK_FORWARD, FACING_NEGATIVE_Z)
        if (leftAt === null && !player.grounded) {
          leftAt = frame
        }
        if (leftAt !== null && frame - leftAt === Math.round(delaySeconds * 120)) {
          player.requestJump()
        }
      }
      return jumped
    }

    it('still jumps 100 ms after walking off a ledge', () => {
      expect(jumpAfterLeavingLedge(0.1)).toBe(true)
    })

    it('does not jump 200 ms after walking off a ledge', () => {
      expect(jumpAfterLeavingLedge(0.2)).toBe(false)
    })
  })

  describe('jump buffering', () => {
    function landsWithJumpPressedBefore(earlySeconds: number): boolean {
      const player = playerIn([FLOOR], [0, 2, 0])
      let jumped = false
      player.onJump = () => (jumped = true)
      // Falling from 2 m with 20 m/s² takes √(2·2/20) ≈ 0.447 s.
      const landingFrame = Math.round(Math.sqrt((2 * 2) / DEFAULT_TUNING.gravity) * 120)
      for (let frame = 0; frame < 120 * 2; frame++) {
        if (frame === landingFrame - Math.round(earlySeconds * 120)) {
          player.requestJump()
        }
        player.update(1 / 120, IDLE, FACING_NEGATIVE_Z)
      }
      return jumped
    }

    it('jumps on landing when jump was pressed 100 ms early', () => {
      expect(landsWithJumpPressedBefore(0.1)).toBe(true)
    })

    it('ignores a jump pressed 200 ms before landing', () => {
      expect(landsWithJumpPressedBefore(0.2)).toBe(false)
    })
  })

  it('stops at a wall and slides along it', () => {
    // A wall whose near face is at z = −5.
    const wall: BoxColliderSpec = { center: [0, 2, -5.15], size: [20, 4, 0.3] }
    const player = playerIn([FLOOR, wall])
    run(player, 3, { strafe: 0.5, forward: 1, sprint: true })
    expect(player.position.z).toBeGreaterThanOrEqual(-5 + DEFAULT_TUNING.radius - 0.01)
    expect(player.position.x).toBeGreaterThan(3)
  })

  it('is blocked by a closed door and walks through once it opens', () => {
    let doorOpen = false
    const door: BoxColliderSpec = { center: [0, 1.5, -5.15], size: [4, 3, 0.3], isSolid: () => !doorOpen }
    const player = playerIn([FLOOR, door])
    run(player, 2, WALK_FORWARD)
    expect(player.position.z).toBeGreaterThanOrEqual(-5 + DEFAULT_TUNING.radius - 0.01)
    doorOpen = true
    run(player, 1, WALK_FORWARD)
    expect(player.position.z).toBeLessThan(-6)
  })

  it('never passes through a thin wall or floor, even at 20 fps and full speed', () => {
    const thinWall: BoxColliderSpec = { center: [0, 2, -5], size: [20, 4, 0.3] }
    const runner = playerIn([FLOOR, thinWall])
    runner.speedMultiplier = 1.6
    run(runner, 3, SPRINT_FORWARD, { fps: 20 })
    expect(runner.position.z).toBeGreaterThan(-5)

    const slab: BoxColliderSpec = { center: [0, -0.25, 0], size: [10, 0.5, 10] }
    const faller = playerIn([slab], [0, 40, 0])
    run(faller, 3, IDLE, { fps: 20 })
    expect(faller.position.y).toBeCloseTo(0, 2)
  })

  it('walks up a 0.3 m step but not a 0.6 m one', () => {
    const lowStep: BoxColliderSpec = { center: [0, 0.15, -13], size: [4, 0.3, 20] }
    const climber = playerIn([FLOOR, lowStep])
    run(climber, 2, WALK_FORWARD)
    expect(climber.position.y).toBeCloseTo(0.3, 2)

    const highStep: BoxColliderSpec = { center: [0, 0.3, -13], size: [4, 0.6, 20] }
    const blocked = playerIn([FLOOR, highStep])
    run(blocked, 2, WALK_FORWARD)
    expect(blocked.position.y).toBeCloseTo(0, 2)
    expect(blocked.position.z).toBeGreaterThan(-3 + DEFAULT_TUNING.radius - 0.01)
  })

  it('stays on the ground walking down a short step', () => {
    const upper: BoxColliderSpec = { center: [0, 0.15, 0], size: [4, 0.3, 4] }
    const player = playerIn([FLOOR, upper], [0, 0.3, 0])
    run(player, 0.2, IDLE)
    let airborneFrames = 0
    run(player, 1.5, WALK_FORWARD, { each: () => (airborneFrames += player.grounded ? 0 : 1) })
    expect(player.position.y).toBeCloseTo(0, 2)
    expect(airborneFrames).toBe(0)
  })

  /** Walks toward −z and jumps once the feet pass `jumpAtZ`, then keeps walking for two seconds. */
  function runningJump(boxes: BoxColliderSpec[], start: [number, number, number], jumpAtZ: number, intent: MoveIntent) {
    const player = playerIn(boxes, start)
    let jumped = false
    let landedAfterJump = false
    player.onLand = () => (landedAfterJump ||= jumped)
    for (let frame = 0; frame < 120 * 3 && !landedAfterJump; frame++) {
      if (!jumped && player.grounded && player.position.z < jumpAtZ) {
        player.requestJump()
        jumped = true
      }
      player.update(1 / 120, intent, FACING_NEGATIVE_Z)
    }
    return player
  }

  it('jumps onto a 0.8 m crate from a walk, but not onto a 1.5 m one', () => {
    // The crate's near face is at z = −1.5; the player takes off about a meter before it.
    const crate: BoxColliderSpec = { center: [0, 0.4, -2.5], size: [2, 0.8, 2] }
    expect(runningJump([FLOOR, crate], [0, 0, 2], -0.4, WALK_FORWARD).position.y).toBeCloseTo(0.8, 2)

    const tall: BoxColliderSpec = { center: [0, 0.75, -2.5], size: [2, 1.5, 2] }
    expect(runningJump([FLOOR, tall], [0, 0, 2], -0.4, WALK_FORWARD).position.y).toBeCloseTo(0, 2)
  })

  it('clears a 3 m gap with a sprinting jump, and falls into a 6 m one', () => {
    const takeoff: BoxColliderSpec = { center: [0, 1, 0], size: [4, 2, 6] }
    const pit: BoxColliderSpec = { center: [0, -5, 0], size: [200, 1, 200] }
    // The takeoff edge is at z = −3; the landings start 3 m and 6 m beyond it.
    const nearLanding: BoxColliderSpec = { center: [0, 1, -8.5], size: [4, 2, 5] }
    expect(runningJump([takeoff, nearLanding, pit], [0, 2, 2], -2.6, SPRINT_FORWARD).position.y).toBeCloseTo(2, 2)

    const farLanding: BoxColliderSpec = { center: [0, 1, -11.5], size: [4, 2, 5] }
    expect(runningJump([takeoff, farLanding, pit], [0, 2, 2], -2.6, SPRINT_FORWARD).position.y).toBeLessThan(0)
  })

  it('reports the tag of the box underfoot', () => {
    const foam: BoxColliderSpec = { center: [0, 0.25, 0], size: [3, 0.5, 3], tag: 'foam' }
    const player = playerIn([FLOOR, foam], [0, 1, 0])
    run(player, 1, IDLE)
    expect(player.groundTag).toBe('foam')
  })

  it('teleports without carrying velocity', () => {
    const player = playerIn([FLOOR])
    run(player, 1, SPRINT_FORWARD)
    player.teleport(5, 0, 5)
    expect(player.velocity).toEqual({ x: 0, y: 0, z: 0 })
    expect(player.renderPosition).toEqual({ x: 5, y: 0, z: 5 })
  })
})
