import { useEffect, useRef } from 'react'
import { useGameStore } from '../../state/gameStore'
import type { ZoneId } from '../../state/ids'
import type { Vec3Tuple } from '../layout'
import { runtime } from '../runtime'

/**
 * Things the visitor can use: each is a box in world space (the part you aim at), a prompt ("Next slide"), and what
 * using it does. The game loop aims a ray from the center of the screen several times a second and remembers the
 * nearest box in range; E, a click, the Use button or a tap then uses it.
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

const DEFAULT_RANGE = 3.6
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

/**
 * Distance along a ray (origin, unit direction) to where it enters a box, or null if it misses. A ray starting
 * inside the box hits at distance 0.
 */
export function rayBoxDistance(origin: Vec3Tuple, direction: Vec3Tuple, box: InteractableBox): number | null {
  const cos = Math.cos(box.yaw)
  const sin = Math.sin(box.yaw)
  const dx = origin[0] - box.center[0]
  const dy = origin[1] - box.center[1]
  const dz = origin[2] - box.center[2]
  // Into the box's frame: undo three.js rotation.y.
  const localOrigin = [dx * cos - dz * sin, dy, dx * sin + dz * cos]
  const localDirection = [direction[0] * cos - direction[2] * sin, direction[1], direction[0] * sin + direction[2] * cos]
  let near = Number.NEGATIVE_INFINITY
  let far = Number.POSITIVE_INFINITY
  for (let axis = 0; axis < 3; axis++) {
    const half = box.size[axis]! / 2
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
  return Math.max(near, 0)
}

/** The nearest usable thing along a ray, within its range (times `rangeScale`). */
export function findInteractable(origin: Vec3Tuple, direction: Vec3Tuple, rangeScale = 1): Interactable | null {
  let best: Interactable | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const interactable of interactables.values()) {
    if (!runtime.visibleZones.has(interactable.zone) || interactable.enabled?.() === false) {
      continue
    }
    const distance = rayBoxDistance(origin, direction, interactable.box)
    if (distance !== null && distance <= (interactable.range ?? DEFAULT_RANGE) * rangeScale && distance < bestDistance) {
      best = interactable
      bestDistance = distance
    }
  }
  return best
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
