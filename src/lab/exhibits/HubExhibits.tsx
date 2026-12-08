import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, LineBasicMaterial, MeshBasicMaterial, type Group } from 'three'
import { PROFILE } from '../../content'
import { useGameStore } from '../../state/gameStore'
import { allCoresFound, countFoundCores, DATA_CORE_IDS, WING_IDS, WING_NAMES, WING_SUBTITLES } from '../../state/ids'
import { sound } from '../audio/sound'
import { openMap, openPanel } from '../input/pointerLock'
import { CORRIDOR, DEG, HUB, LOBBY_FRAME, polar, toWorld, VAULT, WINGS } from '../layout'
import { FACE_LEFT, FACE_RIGHT, LOBBY_PLACES } from '../placements'
import { CanvasPanel } from '../textures/CanvasPanel'
import { drawSign, drawTerminal } from '../textures/signs'
import { SHARED_COLORS } from '../world/palette'
import { usePalette } from '../world/usePalette'
import { ZoneGroup } from '../world/StaticWorld'
import { frameBox, glowMaterial, InteractableOnly, solidMaterial } from './common'

/** Everything interactive in the atrium and the lobby, plus the vault's contents. */
export function HubExhibits() {
  return (
    <>
      <ZoneGroup zone="hub">
        <DoorSigns />
        <HoloMap />
        <WelcomeKiosk />
        <VaultPanel />
      </ZoneGroup>
      <ZoneGroup zone="vault">
        <VaultPrize />
      </ZoneGroup>
    </>
  )
}

function DoorSigns() {
  const palette = usePalette()
  const signY = HUB.catwalkTop - HUB.catwalkThickness - 0.75
  return (
    <>
      {WING_IDS.map((wing, index) => {
        const angle = WINGS[wing].angle
        return (
          <group key={wing} position={polar(angle, HUB.catwalkInnerRadius + 0.25, signY)} rotation-y={-angle * DEG}>
            <CanvasPanel
              pixels={[1024, 256]}
              size={[3.6, 0.9]}
              version={wing}
              draw={(context, width, height) =>
                drawSign(context, width, height, { number: String(index + 1).padStart(2, '0'), title: WING_NAMES[wing], subtitle: WING_SUBTITLES[wing], accent: WINGS[wing].color })
              }
            />
            {[-1.5, 1.5].map((x) => (
              <mesh key={x} position={[x, 0.6, 0]} material={solidMaterial(palette.trimDark)}>
                <boxGeometry args={[0.04, 0.4, 0.04]} />
              </mesh>
            ))}
          </group>
        )
      })}
      <group position={toWorld(LOBBY_FRAME, [0, 3.3, -HUB.radius + 0.45])} rotation-y={LOBBY_FRAME.yaw}>
        <CanvasPanel
          pixels={[1024, 256]}
          size={[3.2, 0.8]}
          version="arrivals"
          draw={(context, width, height) => drawSign(context, width, height, { number: '00', title: 'Arrivals', subtitle: 'Elevator · Welcome desk', accent: SHARED_COLORS.glowGold })}
        />
      </group>
    </>
  )
}

/** The lab's floor plan as a spinning hologram above the central table. */
function HoloMap() {
  const group = useRef<Group>(null)
  const { lines, beam } = useMemo(() => {
    const scale = 1 / 30
    const points: number[] = []
    const ring = (radius: number) => {
      for (let segment = 0; segment < 48; segment++) {
        const a = (segment / 48) * Math.PI * 2
        const b = ((segment + 1) / 48) * Math.PI * 2
        points.push(Math.sin(a) * radius * scale, 0, -Math.cos(a) * radius * scale, Math.sin(b) * radius * scale, 0, -Math.cos(b) * radius * scale)
      }
    }
    ring(HUB.radius)
    ring(HUB.catwalkInnerRadius)
    for (const wing of WING_IDS) {
      const { angle, width, depth } = WINGS[wing]
      const corners: [number, number][] = [
        [-width / 2, -CORRIDOR.end],
        [width / 2, -CORRIDOR.end],
        [width / 2, -(CORRIDOR.end + depth)],
        [-width / 2, -(CORRIDOR.end + depth)],
      ]
      const rotated = corners.map(([x, z]) => {
        const cos = Math.cos(-angle * DEG)
        const sin = Math.sin(-angle * DEG)
        return [(x * cos + z * sin) * scale, (-x * sin + z * cos) * scale] as const
      })
      rotated.forEach((corner, index) => {
        const next = rotated[(index + 1) % rotated.length]!
        points.push(corner[0], 0.02, corner[1], next[0], 0.02, next[1])
      })
      const [doorX, , doorZ] = polar(angle, HUB.radius)
      const [wingX, , wingZ] = polar(angle, CORRIDOR.end)
      points.push(doorX * scale, 0, doorZ * scale, wingX * scale, 0, wingZ * scale)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
    return {
      lines: { geometry, material: new LineBasicMaterial({ color: SHARED_COLORS.glowCyan, transparent: true, opacity: 0.9, toneMapped: false }) },
      beam: new MeshBasicMaterial({ color: SHARED_COLORS.glowCyan, transparent: true, opacity: 0.12, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    }
  }, [])
  useFrame((_, delta) => {
    if (group.current !== null) {
      group.current.rotation.y += delta * 0.25
    }
  })
  return (
    <>
      <group position={[0, 1.55, 0]}>
        <group ref={group} scale={1}>
          <lineSegments geometry={lines.geometry} material={lines.material} />
          <lineSegments geometry={lines.geometry} material={lines.material} position-y={0.04} />
        </group>
      </group>
      <mesh position={[0, 1.6, 0]} material={beam}>
        <cylinderGeometry args={[1.45, 1.6, 1.4, 24, 1, true]} />
      </mesh>
      <InteractableOnly
        id="hub:holomap"
        zone="hub"
        box={{ center: [0, 1.0, 0], size: [HUB.tableRadius * 2, 2.2, HUB.tableRadius * 2], yaw: 0 }}
        label="Open the lab map"
        onUse={() => {
          sound.play('beep')
          openMap()
        }}
      />
    </>
  )
}

function WelcomeKiosk() {
  const [x, , z] = LOBBY_PLACES.kiosk.position
  const screen = useMemo(() => toWorld(LOBBY_FRAME, [x, 1.45, z]), [x, z])
  return (
    <>
      <group position={screen} rotation-y={LOBBY_FRAME.yaw + FACE_LEFT}>
        <CanvasPanel
          pixels={[768, 512]}
          size={[1.2, 0.8]}
          position={[0, 0, 0.27]}
          rotation={[-0.15, 0, 0]}
          version="welcome"
          draw={(context, width, height) =>
            drawTerminal(context, width, height, {
              kicker: 'Welcome desk',
              title: `${PROFILE.firstName}'s Underground Lab`,
              body: 'New here? Use this screen for a quick welcome, the controls, and a guided tour of every wing.',
              accent: SHARED_COLORS.glowGold,
              footer: 'E · click · tap',
            })
          }
        />
      </group>
      <InteractableOnly
        id="lobby:kiosk"
        zone="hub"
        box={frameBox(LOBBY_FRAME, [x - 0.1, 1.2, z], [0.9, 1.4, 1.4])}
        label="Welcome & guided tour"
        onUse={() => {
          sound.play('beep')
          openPanel({ kind: 'info', topic: 'welcome' })
        }}
      />
    </>
  )
}

function VaultPanel() {
  const found = useGameStore((state) => countFoundCores(state.collected))
  const unlocked = useGameStore((state) => allCoresFound(state.collected))
  const total = DATA_CORE_IDS.length
  const position = useMemo(() => toWorld(LOBBY_FRAME, LOBBY_PLACES.vaultPanel.position), [])
  return (
    <>
      <group position={position} rotation-y={LOBBY_FRAME.yaw + FACE_RIGHT}>
        <CanvasPanel
          pixels={[512, 384]}
          size={[0.9, 0.675]}
          version={found}
          draw={(context, width, height) =>
            drawTerminal(context, width, height, {
              kicker: 'Vault',
              title: unlocked ? 'Unlocked' : 'Sealed',
              body: `${found} of ${total} data cores found.`,
              accent: unlocked ? SHARED_COLORS.glowCyan : SHARED_COLORS.glowGold,
            })
          }
        />
      </group>
      <InteractableOnly
        id="lobby:vault-door"
        zone="hub"
        box={frameBox(LOBBY_FRAME, [LOBBY_PLACES.vaultDoor.position[0] + 0.3, 1.3, LOBBY_PLACES.vaultDoor.position[2] + 0.6], [0.8, 2.6, VAULT.doorWidth + 1.6])}
        label={unlocked ? 'The vault is open' : 'Sealed vault door'}
        enabled={() => !unlocked}
        onUse={() => {
          sound.play('beep')
          openPanel({ kind: 'info', topic: 'vault-locked' })
        }}
      />
    </>
  )
}

/** The reward inside the vault: a gold trophy and the message Jerry leaves for finders. */
function VaultPrize() {
  const palette = usePalette()
  const [x, , z] = LOBBY_PLACES.vaultPedestal
  const trophy = useRef<Group>(null)
  const gold = useMemo(() => glowMaterial(SHARED_COLORS.glowGold), [])
  useFrame((_, delta) => {
    if (trophy.current !== null) {
      trophy.current.rotation.y += delta * 0.8
    }
  })
  return (
    <>
      <group ref={trophy} position={toWorld(LOBBY_FRAME, [x, 1.06, z])}>
        <mesh position-y={0.45} material={gold}>
          <torusKnotGeometry args={[0.22, 0.07, 64, 8]} />
        </mesh>
        <mesh position-y={0.08} material={solidMaterial(palette.trimDark)}>
          <cylinderGeometry args={[0.18, 0.24, 0.16, 12]} />
        </mesh>
      </group>
      <InteractableOnly
        id="vault:prize"
        zone="vault"
        box={frameBox(LOBBY_FRAME, [x, 1.2, z], [1.4, 2.4, 1.4])}
        label="Read the note"
        onUse={() => {
          sound.play('chime')
          openPanel({ kind: 'info', topic: 'vault' })
        }}
      />
    </>
  )
}
