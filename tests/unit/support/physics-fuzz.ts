/**
 * Seeded fuzzing of the player controller on the real lab (ported from the fly-lens probes). A watcher checks the
 * "no flying" invariants after every fixed step, through the controller's public API only, so it sees exactly what the
 * game sees at any frame rate:
 *   (a) airborne feet never rise more than a jump's peak plus the ledge assist above where they left the ground;
 *   (b) a contact never raises the vertical speed above what gravity alone leaves (no edge kicks);
 *   (c) no jump fires before the player has landed (grounded, not rising) since the last one;
 *   (d) no step lifts the feet further than a step-up or the ledge assist, and the capsule's axis never ends inside a box.
 */
import { capsuleBoxContact } from '../../../src/lab/physics/capsule'
import { toLocalXZ, type BoxCollider, type ColliderWorld } from '../../../src/lab/physics/colliders'
import { DEFAULT_TUNING, PlayerController, type MoveIntent } from '../../../src/lab/physics/playerController'
import { clampFrameDelta } from '../../../src/lab/runtime'
import { labColliders, labWorld } from './courses-lab'

const { gravity, jumpSpeed, ledgeAssistHeight, stepHeight, fixedStep, maxFallSpeed, radius, height } = DEFAULT_TUNING

export const SINGLE_JUMP_APEX = jumpSpeed ** 2 / (2 * gravity)
/** The highest the feet may get above their take-off height: a jump's peak, the in-air ledge assist, and 2 cm slack. */
export const MAX_LEGIT_RISE = SINGLE_JUMP_APEX + ledgeAssistHeight + 0.02

export interface FlightReport {
  steps: number
  /** Largest (feet y − y where the feet last left the ground) seen while airborne. */
  maxRise: number
  /** Largest vertical speed above what gravity alone leaves, on a step without a jump (m/s; ≤ 0 when nothing kicks). */
  biggestKick: number
  /** Jumps that fired before the player had landed since the previous jump. */
  airJumps: number
  /** Steps whose feet moved up by more than velocity explains plus a legitimate step-up or ledge assist. */
  bigUpwardPushes: number
  /** Steps that ended with the capsule's axis inside a box. */
  axisInsideBox: number
}

/** Watches `player` after every fixed step from now on; the returned report fills in as the player moves. */
export function watchFlight(player: PlayerController, world: ColliderWorld): FlightReport {
  const report: FlightReport = { steps: 0, maxRise: 0, biggestKick: Number.NEGATIVE_INFINITY, airJumps: 0, bigUpwardPushes: 0, axisInsideBox: 0 }
  let before = snapshot(player)
  let takeoffY = player.position.y
  let landedSinceJump = true
  let jumpedThisStep = false
  const previousOnJump = player.onJump
  player.onJump = () => {
    jumpedThisStep = true
    previousOnJump?.()
  }
  const nearby: BoxCollider[] = []
  player.addStepListener(() => {
    if (player.teleports !== before.teleports) {
      before = snapshot(player)
      takeoffY = player.position.y
      landedSinceJump = true
      jumpedThisStep = false
      return
    }
    report.steps += 1
    const { y } = player.position
    const vy = player.velocity.y
    if (jumpedThisStep) {
      report.airJumps += landedSinceJump ? 0 : 1
      landedSinceJump = false
      takeoffY = before.y
    } else {
      const gravityOnly = Math.max(before.vy - gravity * fixedStep, -maxFallSpeed)
      report.biggestKick = Math.max(report.biggestKick, vy - Math.max(gravityOnly, 0))
      const push = y - before.y - Math.max(0, gravityOnly) * fixedStep
      const legitimateLift = before.grounded ? stepHeight : ledgeAssistHeight
      report.bigUpwardPushes += push > legitimateLift + 0.01 ? 1 : 0
    }
    if (player.grounded) {
      landedSinceJump ||= vy <= 0
      if (!jumpedThisStep) {
        takeoffY = y
      }
    } else {
      if (before.grounded && !jumpedThisStep) {
        // Walked (or was lifted) off a ledge: the take-off height is where the feet last stood.
        takeoffY = Math.min(takeoffY, before.y)
      }
      report.maxRise = Math.max(report.maxRise, y - takeoffY)
    }
    report.axisInsideBox += axisInsideAnyBox(player, world, nearby) ? 1 : 0
    jumpedThisStep = false
    before = snapshot(player)
  })
  return report
}

function snapshot(player: PlayerController): { y: number; vy: number; grounded: boolean; teleports: number } {
  return { y: player.position.y, vy: player.velocity.y, grounded: player.grounded, teleports: player.teleports }
}

function axisInsideAnyBox(player: PlayerController, world: ColliderWorld, nearby: BoxCollider[]): boolean {
  const { x, y, z } = player.position
  world.query(x - 0.5, z - 0.5, x + 0.5, z + 0.5, nearby)
  return nearby.some((box) => {
    const [localX, localZ] = toLocalXZ(box, x, z)
    return (
      Math.abs(localX) < box.hx - 1e-6 &&
      Math.abs(localZ) < box.hz - 1e-6 &&
      y + radius < box.top - 1e-6 &&
      y + height - radius > box.bottom + 1e-6
    )
  })
}

/** Steady refresh rates, uneven frames around 60 Hz, and a slow device whose frames GameLoop clamps to 0.1 s. */
export type FramePattern = 30 | 60 | 120 | 144 | 240 | 'jittery' | 'slow'
export const FRAME_PATTERNS: readonly FramePattern[] = [30, 60, 120, 144, 240, 'jittery', 'slow']

/** The frame delta GameLoop hands the player for one frame of `pattern` (after its clamp). */
export function frameSeconds(pattern: FramePattern, random: () => number): number {
  if (pattern === 'jittery') {
    return clampFrameDelta(random() < 0.05 ? 1 / 20 : 1 / 60 + (random() - 0.5) * 0.008)
  }
  if (pattern === 'slow') {
    return clampFrameDelta(0.06 + random() * 0.24)
  }
  return 1 / pattern
}

/** mulberry32: tiny, fast and deterministic. */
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

export interface FuzzCase {
  seed: number
  anchor: string
  pattern: FramePattern
  shoes: boolean
  report: FlightReport
}

/** Every collider small enough to walk around: not the floor, the ceilings or the room shells. */
function fuzzAnchors(): BoxCollider[] {
  return labColliders().filter((box) => box.hx <= 20 && box.hz <= 20 && box.top < 11)
}

export function describeBox(box: BoxCollider): string {
  const tag = box.tag === null ? '' : ` ${box.tag}`
  return `box at (${box.cx.toFixed(2)}, ${box.cz.toFixed(2)}), half ${box.hx.toFixed(2)}×${box.hz.toFixed(2)}, top ${box.top.toFixed(2)}${tag}`
}

/**
 * One deterministic run: start beside (or on top of) a random collider, settle, then `seconds` of random walking,
 * turning, sprinting and jump presses (none, random taps, or a press every frame, the upper bound of tapping), with
 * the shoes on or off, at one frame pattern, now and then fast-travelling back to the start. Returns null when the
 * random start is inside geometry or never lands.
 */
/** Something that also watches a fuzz run, told where each of the run's own fast-travel teleports will land. */
export interface FuzzWatcher {
  beforeTeleport(target: readonly [number, number, number]): void
}

export function runFuzzCase(seed: number, seconds = 6, watch?: (player: PlayerController) => FuzzWatcher): FuzzCase | null {
  const world = labWorld()
  const random = seededRandom(seed)
  const anchors = fuzzAnchors()
  const anchor = anchors[Math.floor(random() * anchors.length)]!
  const start = startBeside(anchor, random)
  const shoes = random() < 0.5
  const pattern = FRAME_PATTERNS[seed % FRAME_PATTERNS.length]!
  if (overlapsAnything(world, start)) {
    return null
  }
  const player = new PlayerController(world)
  player.setRunningShoes(shoes)
  player.teleport(...start)
  for (let step = 0; step < 120; step++) {
    player.update(fixedStep, STILL, 0)
  }
  if (!player.grounded) {
    return null
  }
  const report = watchFlight(player, world)
  const watcher = watch?.(player)
  let intent: MoveIntent = { strafe: 0, forward: 1, sprint: true }
  let yaw = 0
  let nextChange = 0
  let jumpMode = 0
  for (let time = 0; time < seconds; ) {
    if (time >= nextChange) {
      nextChange = time + 0.05 + random() * 0.6
      const roll = random()
      intent = { forward: roll < 0.65 ? 1 : roll < 0.8 ? 0 : -1, strafe: [-1, 0, 0, 1][Math.floor(random() * 4)]!, sprint: random() < 0.7 }
      const towardAnchor = Math.atan2(-(anchor.cx - player.position.x), -(anchor.cz - player.position.z))
      yaw = random() < 0.6 ? towardAnchor + (random() - 0.5) * 1.2 : random() * Math.PI * 2
      jumpMode = Math.floor(random() * 3)
    }
    if ((jumpMode === 1 && random() < 0.08) || jumpMode === 2) {
      player.requestJump()
    }
    if (random() < 0.002) {
      watcher?.beforeTeleport(start)
      player.teleport(...start)
    }
    const delta = frameSeconds(pattern, random)
    player.update(delta, intent, yaw)
    time += delta
  }
  return { seed, anchor: describeBox(anchor), pattern, shoes, report }
}

const STILL: MoveIntent = { strafe: 0, forward: 0, sprint: false }

/** A point just outside one face of the box, in its own frame, or (three times in ten) on its top. */
function startBeside(anchor: BoxCollider, random: () => number): [number, number, number] {
  const side = Math.floor(random() * 4)
  const along = (random() * 2 - 1) * 1.1
  const out = 0.36 + random() * 1.5
  const faces: [number, number][] = [
    [anchor.hx + out, along * anchor.hz],
    [-anchor.hx - out, along * anchor.hz],
    [along * anchor.hx, anchor.hz + out],
    [along * anchor.hx, -anchor.hz - out],
  ]
  const [localX, localZ] = faces[side]!
  if (random() < 0.3) {
    return [anchor.cx, anchor.top + 0.02, anchor.cz]
  }
  return [anchor.cx + localX * anchor.cos + localZ * anchor.sin, 0.02, anchor.cz - localX * anchor.sin + localZ * anchor.cos]
}

function overlapsAnything(world: ColliderWorld, [x, y, z]: [number, number, number]): boolean {
  const nearby: BoxCollider[] = []
  world.query(x - 1, z - 1, x + 1, z + 1, nearby)
  const contact = { nx: 0, ny: 0, nz: 0, depth: 0 }
  return nearby.some((box) => (capsuleBoxContact(x, y, z, DEFAULT_TUNING, box, contact)?.depth ?? 0) > 0.002)
}
