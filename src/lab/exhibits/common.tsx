import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import { MeshBasicMaterial, MeshLambertMaterial, type Mesh } from 'three'
import type { WingId, ZoneId } from '../../state/ids'
import { toWorld, wingFrame, type Frame, type Vec3Tuple } from '../layout'
import { useInteractable, type InteractableBox } from '../systems/interaction'
import { ZoneGroup } from '../world/StaticWorld'

/** Children are placed in the wing's own frame and drawn only while the wing is visible. */
export function WingSpace({ wing, children }: { wing: WingId; children: ReactNode }) {
  return (
    <ZoneGroup zone={`wing:${wing}`}>
      <group rotation-y={wingFrame(wing).yaw}>{children}</group>
    </ZoneGroup>
  )
}

/** An interaction box given in a frame's coordinates, converted to world space. */
export function frameBox(frame: Frame, center: Vec3Tuple, size: Vec3Tuple, yaw = 0): InteractableBox {
  return { center: toWorld(frame, center), size, yaw: frame.yaw + yaw }
}

export function wingBox(wing: WingId, center: Vec3Tuple, size: Vec3Tuple, yaw = 0): InteractableBox {
  return frameBox(wingFrame(wing), center, size, yaw)
}

const materialCache = new Map<string, MeshLambertMaterial | MeshBasicMaterial>()

/** Shared materials by color, so the many small props reuse a handful of materials. */
export function solidMaterial(color: string): MeshLambertMaterial {
  const key = `solid:${color}`
  let material = materialCache.get(key)
  if (material === undefined) {
    material = new MeshLambertMaterial({ color })
    materialCache.set(key, material)
  }
  return material as MeshLambertMaterial
}

export function glowMaterial(color: string): MeshBasicMaterial {
  const key = `glow:${color}`
  let material = materialCache.get(key)
  if (material === undefined) {
    material = new MeshBasicMaterial({ color, toneMapped: false })
    materialCache.set(key, material)
  }
  return material as MeshBasicMaterial
}

export interface PushButtonProps {
  id: string
  zone: ZoneId
  /** Position in the parent frame (a wing's frame, usually). */
  position: Vec3Tuple
  /** The same position in world space, for aiming. */
  box: InteractableBox
  label: string
  color: string
  onPress: () => void
  size?: Vec3Tuple
}

/** A physical button that sinks when pressed. */
export function PushButton({ id, zone, position, box, label, color, onPress, size = [0.34, 0.1, 0.26] }: PushButtonProps) {
  const cap = useRef<Mesh>(null)
  const pressedAt = useRef(-10)
  const clock = useRef(0)
  useInteractable({
    id,
    zone,
    box,
    label: () => label,
    onUse: () => {
      pressedAt.current = clock.current
      onPress()
    },
  })
  useFrame((_, delta) => {
    clock.current += delta
    if (cap.current !== null) {
      const sincePress = clock.current - pressedAt.current
      const depth = sincePress < 0.18 ? Math.sin((sincePress / 0.18) * Math.PI) * 0.05 : 0
      cap.current.position.y = size[1] / 2 - depth
    }
  })
  const base = useMemo(() => solidMaterial('#252e38'), [])
  return (
    <group position={position}>
      <mesh position-y={0.02} material={base}>
        <boxGeometry args={[size[0] + 0.08, 0.04, size[2] + 0.08]} />
      </mesh>
      <mesh ref={cap} position-y={size[1] / 2} material={glowMaterial(color)}>
        <boxGeometry args={size} />
      </mesh>
    </group>
  )
}

export interface InteractableOnlyProps {
  id: string
  zone: ZoneId
  box: InteractableBox
  label: string
  range?: number
  enabled?: () => boolean
  onUse: () => void
}

/** An interactable with no visuals of its own: the thing you aim at is a screen or static furniture. */
export function InteractableOnly({ id, zone, box, label, range, enabled, onUse }: InteractableOnlyProps) {
  useInteractable({ id, zone, box, label: () => label, range, enabled, onUse })
  return null
}
