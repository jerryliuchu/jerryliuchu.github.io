import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, DoubleSide, MeshBasicMaterial, MeshLambertMaterial, type Group } from 'three'
import type { ZoneId } from '../../state/ids'
import { runtime } from '../runtime'
import type { BuiltWorld, ZoneGeometry } from './builder'

/** Materials shared by every zone's merged architecture. */
function createMaterials() {
  return {
    solid: new MeshLambertMaterial({ vertexColors: true }),
    glow: new MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    glass: new MeshLambertMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: DoubleSide,
      emissive: new Color('#bfefff'),
      emissiveIntensity: 0.15,
    }),
  }
}

/** The merged architecture of every zone, each shown only while the player can see into it. */
export function StaticWorld({ world }: { world: BuiltWorld }) {
  const materials = useMemo(() => createMaterials(), [])
  useEffect(
    () => () => {
      for (const material of Object.values(materials)) {
        material.dispose()
      }
    },
    [materials],
  )
  // A theme change rebuilds the world; the previous geometry's GPU buffers are freed once it's replaced.
  useEffect(
    () => () => {
      for (const geometry of world.zones.values()) {
        geometry.solid?.dispose()
        geometry.glow?.dispose()
        geometry.glass?.dispose()
      }
    },
    [world],
  )
  return (
    <>
      {[...world.zones.entries()].map(([zone, geometry]) => (
        <ZoneGroup key={zone} zone={zone}>
          <ZoneMeshes geometry={geometry} materials={materials} />
        </ZoneGroup>
      ))}
    </>
  )
}

function ZoneMeshes({ geometry, materials }: { geometry: ZoneGeometry; materials: ReturnType<typeof createMaterials> }) {
  return (
    <>
      {geometry.solid !== null ? <mesh geometry={geometry.solid} material={materials.solid} matrixAutoUpdate={false} /> : null}
      {geometry.glow !== null ? <mesh geometry={geometry.glow} material={materials.glow} matrixAutoUpdate={false} /> : null}
      {geometry.glass !== null ? (
        <mesh geometry={geometry.glass} material={materials.glass} matrixAutoUpdate={false} renderOrder={2} />
      ) : null}
    </>
  )
}

/** Shows its children only while `zone` is visible (the player is in it, or can see into it through a door). */
export function ZoneGroup({ zone, children }: { zone: ZoneId; children: React.ReactNode }) {
  const group = useRef<Group>(null)
  useFrame(() => {
    if (group.current !== null) {
      group.current.visible = runtime.visibleZones.has(zone)
    }
  })
  return <group ref={group}>{children}</group>
}
