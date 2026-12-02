import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BoxGeometry, EdgesGeometry, LineBasicMaterial, type LineSegments } from 'three'
import { runtime } from '../runtime'
import { SHARED_COLORS } from '../world/palette'
import { getCurrentTarget } from './interaction'

/** A glowing outline around whatever the crosshair is on, so it is obvious what E will use. */
export function TargetHighlight() {
  const lines = useRef<LineSegments>(null)
  const geometry = useMemo(() => new EdgesGeometry(new BoxGeometry(1, 1, 1)), [])
  const material = useMemo(() => new LineBasicMaterial({ color: SHARED_COLORS.glowCyan, transparent: true, opacity: 0.85, toneMapped: false, depthTest: false }), [])
  useFrame(() => {
    const outline = lines.current
    if (outline === null) {
      return
    }
    const target = getCurrentTarget()
    outline.visible = target !== null
    if (target === null) {
      return
    }
    const pulse = 1 + Math.sin(runtime.time * 6) * 0.015
    outline.position.set(...target.box.center)
    outline.rotation.set(0, target.box.yaw, 0)
    outline.scale.set(target.box.size[0] * pulse, target.box.size[1] * pulse, target.box.size[2] * pulse)
    material.opacity = 0.55 + Math.sin(runtime.time * 6) * 0.25
  })
  return <lineSegments ref={lines} geometry={geometry} material={material} renderOrder={10} visible={false} />
}
