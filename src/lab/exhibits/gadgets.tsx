import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { EdgesGeometry, IcosahedronGeometry, LineBasicMaterial, type Group, type Mesh } from 'three'
import type { Gadget as GadgetKind } from '../../content/schema'
import { CORRIDOR, DEG, HUB, WINGS } from '../layout'
import { WING_IDS } from '../../state/ids'
import { drawImageContained, FONT } from '../textures/canvas'
import { CanvasPanel } from '../textures/CanvasPanel'
import { SHARED_COLORS } from '../world/palette'
import { usePalette } from '../world/usePalette'
import { glowMaterial, solidMaterial } from './common'

/**
 * The props on Prototype Bay's pedestals, one per kind of project. Each is a few simple shapes, about half a meter
 * tall, built to be read at a glance: an arcade cabinet, a clock, a ball machine, a padlock, a game board, a model of
 * this lab, or a generic hologram.
 */
export function Gadget({ kind, image }: { kind: GadgetKind; image?: string }) {
  switch (kind) {
    case 'arcade':
      return <ArcadeCabinet image={image} />
    case 'clock':
      return <DeskClock />
    case 'ballMachine':
      return <BallMachine />
    case 'padlock':
      return <Padlock />
    case 'miniBoard':
      return <MiniBoard />
    case 'diorama':
      return <LabDiorama />
    case 'hologram':
      return <Hologram />
  }
}

function ArcadeCabinet({ image }: { image?: string }) {
  const palette = usePalette()
  return (
    <group>
      <mesh position={[0, 0.42, 0]} material={solidMaterial('#2b2140')}>
        <boxGeometry args={[0.5, 0.84, 0.42]} />
      </mesh>
      <mesh position={[0, 0.88, 0.02]} material={glowMaterial('#ff5ea8')}>
        <boxGeometry args={[0.5, 0.1, 0.36]} />
      </mesh>
      <CanvasPanel
        pixels={[256, 192]}
        size={[0.38, 0.285]}
        position={[0, 0.62, 0.215]}
        rotation={[-0.25, 0, 0]}
        version={image ?? 'arcade'}
        images={image === undefined ? [] : [image]}
        draw={(context, width, height, images) => {
          context.fillStyle = '#05070c'
          context.fillRect(0, 0, width, height)
          const picture = image === undefined ? undefined : images.get(image)
          if (picture !== undefined) {
            drawImageContained(context, picture, 20, 12, width - 40, height - 56, true)
          }
          context.font = `700 22px ${FONT.mono}`
          context.fillStyle = '#ffd34d'
          context.textAlign = 'center'
          context.textBaseline = 'bottom'
          context.fillText('PRESS START', width / 2, height - 12)
          context.textAlign = 'left'
        }}
      />
      <mesh position={[0, 0.4, 0.26]} rotation-x={-0.6} material={solidMaterial('#3a2d58')}>
        <boxGeometry args={[0.5, 0.06, 0.16]} />
      </mesh>
      <mesh position={[-0.1, 0.46, 0.29]} material={solidMaterial(palette.trimDark)}>
        <cylinderGeometry args={[0.012, 0.012, 0.08, 6]} />
      </mesh>
      <mesh position={[-0.1, 0.5, 0.29]} material={glowMaterial('#ff4d4d')}>
        <sphereGeometry args={[0.025, 8, 6]} />
      </mesh>
      {[0.06, 0.14].map((x, index) => (
        <mesh key={x} position={[x, 0.445, 0.285]} material={glowMaterial(index === 0 ? '#4dd2ff' : '#ffd34d')}>
          <cylinderGeometry args={[0.022, 0.022, 0.02, 10]} />
        </mesh>
      ))}
    </group>
  )
}

function DeskClock() {
  const palette = usePalette()
  const hour = useRef<Mesh>(null)
  const minute = useRef<Mesh>(null)
  useFrame(() => {
    const now = new Date()
    const minutes = now.getMinutes() + now.getSeconds() / 60
    const hours = (now.getHours() % 12) + minutes / 60
    if (minute.current !== null) {
      minute.current.rotation.z = -(minutes / 60) * Math.PI * 2
    }
    if (hour.current !== null) {
      hour.current.rotation.z = -(hours / 12) * Math.PI * 2
    }
  })
  return (
    <group position-y={0.36}>
      <mesh rotation-x={Math.PI / 2} material={solidMaterial(palette.trimDark)}>
        <cylinderGeometry args={[0.32, 0.32, 0.08, 32]} />
      </mesh>
      <mesh position-z={0.041} material={solidMaterial('#f4f7fa')}>
        <circleGeometry args={[0.28, 32]} />
      </mesh>
      <mesh position-z={0.035} rotation-x={Math.PI / 2} material={glowMaterial('#39d0a0')}>
        <torusGeometry args={[0.3, 0.012, 6, 40]} />
      </mesh>
      {Array.from({ length: 12 }, (_, tick) => (
        <mesh key={tick} position={[Math.sin((tick / 12) * Math.PI * 2) * 0.24, Math.cos((tick / 12) * Math.PI * 2) * 0.24, 0.045]} rotation-z={-(tick / 12) * Math.PI * 2} material={solidMaterial(palette.trim)}>
          <boxGeometry args={[0.012, tick % 3 === 0 ? 0.05 : 0.025, 0.005]} />
        </mesh>
      ))}
      <group position-z={0.05}>
        <mesh ref={hour} material={solidMaterial(palette.trimDark)}>
          <boxGeometry args={[0.022, 0.15, 0.006]} />
        </mesh>
        <mesh ref={minute} position-z={0.004} material={solidMaterial(palette.trim)}>
          <boxGeometry args={[0.014, 0.22, 0.006]} />
        </mesh>
      </group>
      <mesh position={[0, -0.33, 0]} material={solidMaterial(palette.trim)}>
        <boxGeometry args={[0.36, 0.06, 0.16]} />
      </mesh>
    </group>
  )
}

function BallMachine() {
  const palette = usePalette()
  const ball = useRef<Mesh>(null)
  const time = useRef(0)
  useFrame((_, delta) => {
    time.current = (time.current + delta) % 2.4
    if (ball.current !== null) {
      const t = time.current / 2.4
      // A ball launched in an arc out of the barrel, over and over.
      ball.current.position.set(0, 0.62 + Math.sin(t * Math.PI) * 0.35, 0.18 + t * 0.4)
      ball.current.visible = t < 0.92
    }
  })
  const tennis = glowMaterial('#d7f24a')
  return (
    <group>
      <mesh position={[0, 0.2, 0]} material={solidMaterial('#2c3e50')}>
        <boxGeometry args={[0.46, 0.4, 0.44]} />
      </mesh>
      <mesh position={[0, 0.48, 0]} material={solidMaterial('#34495e')}>
        <cylinderGeometry args={[0.2, 0.14, 0.16, 12, 1, true]} />
      </mesh>
      {[-0.07, 0.07, 0].map((x, index) => (
        <mesh key={index} position={[x, 0.5 + (index === 2 ? 0.08 : 0), index === 2 ? 0 : 0.02]} material={tennis}>
          <sphereGeometry args={[0.055, 10, 8]} />
        </mesh>
      ))}
      <mesh position={[0, 0.3, 0.26]} rotation-x={Math.PI / 2} material={solidMaterial(palette.trimDark)}>
        <cylinderGeometry args={[0.06, 0.06, 0.14, 12]} />
      </mesh>
      <mesh ref={ball} material={tennis}>
        <sphereGeometry args={[0.055, 10, 8]} />
      </mesh>
    </group>
  )
}

function Padlock() {
  const palette = usePalette()
  const shackle = useRef<Group>(null)
  const time = useRef(0)
  useFrame((_, delta) => {
    time.current = (time.current + delta) % 5
    if (shackle.current !== null) {
      // Unlocks and relocks every few seconds: encrypt, decrypt.
      const open = time.current > 3 && time.current < 4.4 ? Math.min(1, (time.current - 3) * 4) : 0
      shackle.current.position.y = 0.52 + open * 0.08
      shackle.current.rotation.y = open * 0.9
    }
  })
  return (
    <group>
      <mesh position={[0, 0.3, 0]} material={solidMaterial('#c9a227')}>
        <boxGeometry args={[0.42, 0.36, 0.16]} />
      </mesh>
      <mesh position={[0, 0.3, 0.082]} material={glowMaterial(SHARED_COLORS.glowCyan)}>
        <boxGeometry args={[0.32, 0.26, 0.005]} />
      </mesh>
      <mesh position={[0, 0.27, 0.088]} rotation-x={Math.PI / 2} material={solidMaterial(palette.trimDark)}>
        <cylinderGeometry args={[0.03, 0.03, 0.01, 12]} />
      </mesh>
      <group ref={shackle} position-y={0.52}>
        <group position-x={-0.12}>
          <mesh rotation-z={0} position={[0.12, 0, 0]} material={solidMaterial(palette.metal)}>
            <torusGeometry args={[0.12, 0.028, 8, 20, Math.PI]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

function MiniBoard() {
  const palette = usePalette()
  return (
    <group position-y={0.36}>
      <mesh material={solidMaterial(palette.trimDark)}>
        <boxGeometry args={[0.66, 0.5, 0.06]} />
      </mesh>
      <CanvasPanel
        pixels={[384, 288]}
        size={[0.6, 0.45]}
        position={[0, 0, 0.032]}
        version="jeopardy-board"
        draw={(context, width, height) => {
          context.fillStyle = '#000000'
          context.fillRect(0, 0, width, height)
          const columns = 6
          const rows = 6
          const cellWidth = width / columns
          const cellHeight = height / rows
          for (let column = 0; column < columns; column++) {
            for (let row = 0; row < rows; row++) {
              context.fillStyle = '#2a3698'
              context.fillRect(column * cellWidth + 2, row * cellHeight + 2, cellWidth - 4, cellHeight - 4)
              if (row > 0) {
                context.fillStyle = '#ffd34d'
                context.font = `700 18px ${FONT.sans}`
                context.textAlign = 'center'
                context.textBaseline = 'middle'
                context.fillText(String(row * 100), column * cellWidth + cellWidth / 2, row * cellHeight + cellHeight / 2)
              }
            }
          }
          context.textAlign = 'left'
        }}
      />
      <mesh position={[0, -0.32, 0]} material={solidMaterial(palette.trim)}>
        <boxGeometry args={[0.3, 0.14, 0.14]} />
      </mesh>
    </group>
  )
}

/** A tiny model of this lab, with a blinking "you are here" light. */
function LabDiorama() {
  const palette = usePalette()
  const dot = useRef<Mesh>(null)
  const time = useRef(0)
  useFrame((_, delta) => {
    time.current += delta
    if (dot.current !== null) {
      dot.current.visible = Math.sin(time.current * 5) > -0.3
    }
  })
  const scale = 1 / 110
  return (
    <group position-y={0.08}>
      <mesh material={solidMaterial(palette.trimDark)}>
        <cylinderGeometry args={[0.48, 0.5, 0.05, 24]} />
      </mesh>
      <mesh position-y={0.07} material={solidMaterial(palette.panel)}>
        <cylinderGeometry args={[HUB.radius * scale, HUB.radius * scale, 0.09, 20]} />
      </mesh>
      {WING_IDS.map((wing) => {
        const { angle, width, depth, color } = WINGS[wing]
        const radial = (CORRIDOR.end + depth / 2) * scale
        return (
          <group key={wing} rotation-y={-angle * DEG}>
            <mesh position={[0, 0.06, -radial]} material={solidMaterial(color)}>
              <boxGeometry args={[width * scale, 0.07, depth * scale]} />
            </mesh>
            <mesh position={[0, 0.05, -((HUB.radius + CORRIDOR.end) / 2) * scale]} material={solidMaterial(palette.panelDark)}>
              <boxGeometry args={[CORRIDOR.width * scale, 0.05, (CORRIDOR.end - HUB.radius) * scale]} />
            </mesh>
          </group>
        )
      })}
      <group rotation-y={-WINGS.projects.angle * DEG}>
        <mesh ref={dot} position={[0, 0.14, -(CORRIDOR.end + WINGS.projects.depth / 2) * scale]} material={glowMaterial(SHARED_COLORS.glowGold)}>
          <sphereGeometry args={[0.025, 8, 6]} />
        </mesh>
      </group>
    </group>
  )
}

function Hologram() {
  const group = useRef<Group>(null)
  const edges = useMemo(() => new EdgesGeometry(new IcosahedronGeometry(0.25, 0)), [])
  const material = useMemo(() => new LineBasicMaterial({ color: SHARED_COLORS.glowCyan, toneMapped: false }), [])
  useFrame((_, delta) => {
    if (group.current !== null) {
      group.current.rotation.y += delta * 0.8
      group.current.rotation.x += delta * 0.3
    }
  })
  return (
    <group ref={group} position-y={0.45}>
      <lineSegments geometry={edges} material={material} />
    </group>
  )
}

