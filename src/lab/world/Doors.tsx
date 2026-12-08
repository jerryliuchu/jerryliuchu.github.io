import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MeshBasicMaterial, MeshLambertMaterial, type Group } from 'three'
import { useGameStore } from '../../state/gameStore'
import { allCoresFound, WING_IDS } from '../../state/ids'
import { sound } from '../audio/sound'
import { CORRIDOR, DOORWAY, ELEVATOR, LOBBY_FRAME, toLocal, toWorld, VAULT, WINGS, wingFrame, type Frame, type Vec3Tuple } from '../layout'
import type { Vec3 } from '../physics/playerController'
import { makeBoxCollider, type BoxCollider } from '../physics/colliders'
import { LOBBY_PLACES } from '../placements'
import { runtime } from '../runtime'
import { doorId } from '../systems/zones'
import { SHARED_COLORS } from './palette'
import { usePalette } from './usePalette'

interface DoorSpec {
  id: string
  frame: Frame
  /** Center of the doorway's bottom edge, in the frame. */
  position: Vec3Tuple
  /** rotation.y of the door within the frame: 0 for a door across −z, π/2 for one in a wall running along z. */
  yaw: number
  width: number
  height: number
  color: string
  /** Opens when the player is this close to its center. */
  reach: number
  canOpen: (player: Vec3) => boolean
}

const OPEN_SPEED = 3.2
/** How open a door must be before the player fits through; the eased panels have slid about 94% aside by then. */
const PASSABLE_OPENNESS = 0.6
const DOOR_THICKNESS = 0.3

function doorSpecs(): DoorSpec[] {
  const wingDoors = WING_IDS.map(
    (wing): DoorSpec => ({
      id: doorId.wing(wing),
      frame: wingFrame(wing),
      position: [0, 0, -(CORRIDOR.start + 0.45)],
      yaw: 0,
      width: DOORWAY.width,
      height: DOORWAY.height,
      color: WINGS[wing].color,
      reach: 5,
      canOpen: () => useGameStore.getState().phase === 'playing',
    }),
  )
  return [
    ...wingDoors,
    {
      id: doorId.elevator,
      frame: LOBBY_FRAME,
      position: [0, 0, -ELEVATOR.start + 0.08],
      yaw: 0,
      width: ELEVATOR.width,
      height: ELEVATOR.height,
      color: SHARED_COLORS.glowGold,
      reach: 3.4,
      canOpen: () => useGameStore.getState().phase === 'playing',
    },
    {
      id: doorId.vault,
      frame: LOBBY_FRAME,
      position: LOBBY_PLACES.vaultDoor.position,
      yaw: Math.PI / 2,
      width: VAULT.doorWidth,
      height: LOBBY_PLACES.vaultDoor.height,
      color: SHARED_COLORS.glowGold,
      reach: 2.8,
      canOpen: (player) => allCoresFound(useGameStore.getState().collected) || isOnVaultSide(player),
    },
  ]
}

/**
 * Whether a point is past the vault door's plane, on the vault's side (toward −x in the lobby frame). The vault always
 * lets a visitor out, even after "Reset progress" inside it. The rule follows the door itself, not the vault zone,
 * which ends short of the door: someone between the two must still get out, and a door shutting on a visitor who has
 * crossed the plane pushes them out on the lobby side.
 */
export function isOnVaultSide(point: Vec3): boolean {
  const [lobbyX] = toLocal(LOBBY_FRAME, [point.x, point.y, point.z])
  return lobbyX < LOBBY_PLACES.vaultDoor.position[0]
}

/**
 * One collider per doorway that blocks while its door is shut. Wing doors open well before anyone reaches them; the
 * one that matters is the vault's, which stays shut to the lobby until all the data cores are found.
 */
export function doorColliders(): BoxCollider[] {
  return doorSpecs().map((spec) => {
    const [x, y, z] = spec.position
    return makeBoxCollider({
      center: toWorld(spec.frame, [x, y + spec.height / 2, z]),
      size: [spec.width, spec.height, DOOR_THICKNESS],
      yaw: spec.frame.yaw + spec.yaw,
      isSolid: () => (runtime.doorOpenness.get(spec.id) ?? 0) < PASSABLE_OPENNESS,
    })
  })
}

/** Every sliding door in the lab. Doors open as the player approaches, and report how open they are to the zone system. */
export function Doors() {
  const palette = usePalette()
  const specs = useMemo(() => doorSpecs(), [])
  const materials = useMemo(
    () => ({ panel: new MeshLambertMaterial({ color: palette.panelAlt }), trim: new MeshLambertMaterial({ color: palette.trim }) }),
    [palette.panelAlt, palette.trim],
  )
  // A theme change makes new door materials; the old ones are freed.
  useEffect(
    () => () => {
      materials.panel.dispose()
      materials.trim.dispose()
    },
    [materials],
  )
  return (
    <>
      {specs.map((spec) => (
        <SlidingDoor key={spec.id} spec={spec} materials={materials} />
      ))}
    </>
  )
}

function SlidingDoor({ spec, materials }: { spec: DoorSpec; materials: { panel: MeshLambertMaterial; trim: MeshLambertMaterial } }) {
  const left = useRef<Group>(null)
  const right = useRef<Group>(null)
  const openness = useRef(0)
  const world = useMemo(() => toWorld(spec.frame, spec.position), [spec])
  const glow = useMemo(() => new MeshBasicMaterial({ color: spec.color, toneMapped: false }), [spec.color])
  const halfWidth = spec.width / 2

  useFrame((_, delta) => {
    const player = runtime.player
    let target = 0
    if (player !== null && spec.canOpen(player.position)) {
      const distance = Math.hypot(player.position.x - world[0], player.position.z - world[2])
      target = distance < spec.reach ? 1 : 0
    }
    const previous = openness.current
    const step = Math.min(1, delta * OPEN_SPEED)
    openness.current = target > previous ? Math.min(target, previous + step) : Math.max(target, previous - step)
    if (previous === 0 && openness.current > 0) {
      sound.play('door')
    }
    runtime.doorOpenness.set(spec.id, openness.current)
    // Ease out so the panels slow as they finish opening.
    const eased = 1 - (1 - openness.current) ** 3
    const slide = eased * (halfWidth - 0.1)
    left.current?.position.setX(-halfWidth / 2 - slide)
    right.current?.position.setX(halfWidth / 2 + slide)
  })

  return (
    <group position={toWorld(spec.frame, spec.position)} rotation-y={spec.frame.yaw + spec.yaw}>
      {[left, right].map((ref, index) => (
        <group key={index} ref={ref} position-x={(index === 0 ? -1 : 1) * (halfWidth / 2)}>
          <mesh position-y={spec.height / 2} material={materials.panel}>
            <boxGeometry args={[halfWidth, spec.height, 0.12]} />
          </mesh>
          <mesh position={[(index === 0 ? 1 : -1) * (halfWidth / 2 - 0.04), spec.height / 2, 0]} material={glow}>
            <boxGeometry args={[0.05, spec.height - 0.2, 0.14]} />
          </mesh>
          <mesh position={[0, spec.height * 0.55, 0]} material={materials.trim}>
            <boxGeometry args={[halfWidth - 0.2, 0.08, 0.14]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
