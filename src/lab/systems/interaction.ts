import { useEffect, useRef } from 'react'
import { useGameStore } from '../../state/gameStore'
import type { ZoneId } from '../../state/ids'
import type { Vec3Tuple } from '../layout'
import type { BoxCollider } from '../physics/colliders'
import { runtime } from '../runtime'

/**
 * Things the visitor can use: each is a box in world space (the part you aim at), a prompt ("Next slide"), and what
 * using it does. The game loop aims a ray from the center of the screen several times a second and remembers the
 * nearest box in range that no wall hides; E, a click, the Use button or a tap then uses it.
 */
export interface InteractableBox {
  center: Vec3Tuple
  size: Vec3Tuple
  /** rotation.y of the box. */
  yaw: number
}

export interface Interactable {
  id: string
  zone: ZoneId
  box: InteractableBox
  /** The prompt, like "View slides". Read each time the target is refreshed, so it can change. */
  label: () => string
  /** How far away it can be used from, in meters (default 3.6). */
  range?: number
  enabled?: () => boolean
  onUse: () => void
}

export const DEFAULT_RANGE = 3.6
/** Taps can reach a little farther than the crosshair, since aiming a finger is coarser. */
const TAP_RANGE_SCALE = 1.6

const interactables = new Map<string, Interactable>()
let currentTarget: Interactable | null = null

export function registerInteractable(interactable: Interactable): () => void {
  interactables.set(interactable.id, interactable)
  return () => {
    if (interactables.get(interactable.id) === interactable) {
      interactables.delete(interactable.id)
    }
    if (currentTarget?.id === interactable.id) {
      currentTarget = null
      useGameStore.getState().setTarget(null)
    }
  }
}

/** Registers an interactable for as long as the calling component is mounted; callbacks can change between renders. */
export function useInteractable(config: Interactable | null): void {
  const latest = useRef(config)
  latest.current = config
  const id = config?.id ?? null
  const boxKey = config === null ? '' : JSON.stringify(config.box)
  useEffect(() => {
    const current = latest.current
    if (id === null || current === null) {
      return
    }
    return registerInteractable({
      id,
      zone: current.zone,
      box: current.box,
      range: current.range,
      label: () => latest.current?.label() ?? '',
      enabled: () => latest.current?.enabled?.() ?? true,
      onUse: () => latest.current?.onUse(),
    })
    // The box is compared by value (boxKey) so a re-render with an equal box does not re-register.
  }, [id, boxKey])
}

/** A box as center, half extents and the cosine and sine of its yaw (three.js rotation.y), like a BoxCollider. */
interface OrientedBox {
  readonly cx: number
  readonly cy: number
  readonly cz: number
  readonly hx: number
  readonly hy: number
  readonly hz: number
  readonly cos: number
  readonly sin: number
}

function orientedBox(box: InteractableBox): OrientedBox {
  const [cx, cy, cz] = box.center
  const [width, height, depth] = box.size
  return { cx, cy, cz, hx: width / 2, hy: height / 2, hz: depth / 2, cos: Math.cos(box.yaw), sin: Math.sin(box.yaw) }
}

/** A world-space vector from the box's center, in the box's own frame (undoing three.js rotation.y). */
function toBoxFrame(box: OrientedBox, dx: number, dy: number, dz: number): Vec3Tuple {
  return [dx * box.cos - dz * box.sin, dy, dx * box.sin + dz * box.cos]
}

/**
 * Distance along a ray (origin, unit direction) to where it enters a box, or null if it misses. Negative when the ray
 * starts inside the box.
 */
function rayEntryDistance(origin: Vec3Tuple, direction: Vec3Tuple, box: OrientedBox): number | null {
  const localOrigin = toBoxFrame(box, origin[0] - box.cx, origin[1] - box.cy, origin[2] - box.cz)
  const localDirection = toBoxFrame(box, direction[0], direction[1], direction[2])
  const halves = [box.hx, box.hy, box.hz]
  let near = Number.NEGATIVE_INFINITY
  let far = Number.POSITIVE_INFINITY
  for (let axis = 0; axis < 3; axis++) {
    const half = halves[axis]!
    const start = localOrigin[axis]!
    const step = localDirection[axis]!
    if (Math.abs(step) < 1e-9) {
      if (start < -half || start > half) {
        return null
      }
      continue
    }
    let entry = (-half - start) / step
    let exit = (half - start) / step
    if (entry > exit) {
      ;[entry, exit] = [exit, entry]
    }
    near = Math.max(near, entry)
    far = Math.min(far, exit)
    if (near > far) {
      return null
    }
  }
  if (far < 0) {
    return null
  }
  return near
}

/**
 * Distance along a ray (origin, unit direction) to where it enters a box, or null if it misses. A ray starting
 * inside the box hits at distance 0.
 */
export function rayBoxDistance(origin: Vec3Tuple, direction: Vec3Tuple, box: InteractableBox): number | null {
  const entry = rayEntryDistance(origin, direction, orientedBox(box))
  return entry === null ? null : Math.max(entry, 0)
}

/**
 * How far outside a target's box a surface the ray meets first still counts as the target's own, so a face flush with
 * the box's edge (of the stand, desk or shelf the exhibit rests on) doesn't hide it. Furniture inside the box never
 * does, since the ray reaches the box first.
 */
const FLUSH_SLACK = 0.02

function isWithinBox(box: OrientedBox, point: Vec3Tuple, slack: number): boolean {
  const local = toBoxFrame(box, point[0] - box.cx, point[1] - box.cy, point[2] - box.cz)
  return Math.abs(local[0]) <= box.hx + slack && Math.abs(local[1]) <= box.hy + slack && Math.abs(local[2]) <= box.hz + slack
}

const nearbyColliders: BoxCollider[] = []

/**
 * The solid box hiding a target that the ray reaches at `distance`, if any: one the ray enters before the target's
 * box. Only what blocks the player blocks the view, so an open door doesn't.
 */
function blockerBefore(origin: Vec3Tuple, direction: Vec3Tuple, box: InteractableBox, distance: number): BoxCollider | null {
  const colliders = runtime.colliders
  if (colliders === null) {
    return null
  }
  const endX = origin[0] + direction[0] * distance
  const endZ = origin[2] + direction[2] * distance
  colliders.query(Math.min(origin[0], endX), Math.min(origin[2], endZ), Math.max(origin[0], endX), Math.max(origin[2], endZ), nearbyColliders)
  const target = orientedBox(box)
  for (const collider of nearbyColliders) {
    // Anything lower than the eye can be reached over, like the chair back in front of the office desk; walls, doors
    // and tall furniture are what hide things.
    if (collider.top < origin[1]) {
      continue
    }
    const entry = rayEntryDistance(origin, direction, collider)
    // A box the ray starts in (the camera brushing a surface) hides nothing in front of the visitor.
    if (entry === null || entry <= 0 || entry >= distance) {
      continue
    }
    const hitPoint: Vec3Tuple = [origin[0] + direction[0] * entry, origin[1] + direction[1] * entry, origin[2] + direction[2] * entry]
    if (!isWithinBox(target, hitPoint, FLUSH_SLACK)) {
      return collider
    }
  }
  return null
}

interface HiddenHit {
  id: string
  distance: number
  blocker: BoxCollider
}

/** The target the latest search found hidden, so the log notes a target as it becomes hidden, not on every refresh. */
let lastHiddenId: string | null = null

function noteHidden(hidden: HiddenHit | null): void {
  if (hidden !== null && hidden.id !== lastHiddenId) {
    const { blocker } = hidden
    console.info('lab.interaction.hidden', { id: hidden.id, distance: hidden.distance, blocker: { center: [blocker.cx, blocker.cy, blocker.cz], tag: blocker.tag } })
  }
  lastHiddenId = hidden?.id ?? null
}

/**
 * The nearest usable thing along a ray, within its range (times `rangeScale`), that no wall or other solid box hides:
 * nothing can be used through a wall.
 */
export function findInteractable(origin: Vec3Tuple, direction: Vec3Tuple, rangeScale = 1): Interactable | null {
  const hits: { interactable: Interactable; distance: number }[] = []
  for (const interactable of interactables.values()) {
    if (!runtime.visibleZones.has(interactable.zone) || interactable.enabled?.() === false) {
      continue
    }
    const distance = rayBoxDistance(origin, direction, interactable.box)
    if (distance !== null && distance <= (interactable.range ?? DEFAULT_RANGE) * rangeScale) {
      hits.push({ interactable, distance })
    }
  }
  hits.sort((a, b) => a.distance - b.distance)
  let hidden: HiddenHit | null = null
  let found: Interactable | null = null
  for (const { interactable, distance } of hits) {
    const blocker = blockerBefore(origin, direction, interactable.box, distance)
    if (blocker === null) {
      found = interactable
      break
    }
    hidden ??= { id: interactable.id, distance, blocker }
  }
  noteHidden(hidden)
  return found
}

/** Re-aims from the camera; called by the game loop a few times a second. */
export function refreshTarget(origin: Vec3Tuple, direction: Vec3Tuple): void {
  currentTarget = findInteractable(origin, direction)
  useGameStore.getState().setTarget(currentTarget === null ? null : { id: currentTarget.id, label: currentTarget.label() })
}

export function clearTarget(): void {
  currentTarget = null
  useGameStore.getState().setTarget(null)
}

export function getCurrentTarget(): Interactable | null {
  return currentTarget
}

/**
 * Uses the current target. Called straight from the input event (key, click, button), so things that open a new
 * tab or an email still count as a direct response to the visitor's action and are not blocked as pop-ups. Nothing is
 * used during a fast-travel fade: the player is about to be somewhere else.
 */
export function activateCurrentTarget(): boolean {
  if (currentTarget === null || currentTarget.enabled?.() === false) {
    return false
  }
  if (runtime.traveling) {
    console.info('lab.interaction.skippedWhileTraveling', { id: currentTarget.id, via: 'target' })
    return false
  }
  console.info('lab.interaction.used', { id: currentTarget.id })
  currentTarget.onUse()
  return true
}

/** Uses whatever is under a tap on the screen (normalized device coordinates −1…1), unless a fast travel is under way. */
export function activateAtScreen(ndcX: number, ndcY: number): boolean {
  const camera = runtime.camera
  if (camera === null) {
    return false
  }
  if (runtime.traveling) {
    console.info('lab.interaction.skippedWhileTraveling', { via: 'tap' })
    return false
  }
  const origin: Vec3Tuple = [camera.position.x, camera.position.y, camera.position.z]
  const point = camera.position.clone()
  point.set(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize()
  const target = findInteractable(origin, [point.x, point.y, point.z], TAP_RANGE_SCALE)
  if (target === null) {
    return false
  }
  console.info('lab.interaction.tapped', { id: target.id })
  target.onUse()
  return true
}

/** For tests and debugging. */
export function interactableIds(): string[] {
  return [...interactables.keys()]
}
