import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group } from 'three'
import { EDUCATION } from '../../content'
import { sound } from '../audio/sound'
import { openPanel } from '../input/pointerLock'
import { WINGS } from '../layout'
import { EDUCATION_PLACES, FACE_LEFT, FACE_RIGHT } from '../placements'
import { drawImageContained, drawScreenBackground, drawWrapped, FONT, SCREEN_COLORS } from '../textures/canvas'
import { CanvasPanel } from '../textures/CanvasPanel'
import { SHARED_COLORS } from '../world/palette'
import { usePalette } from '../world/usePalette'
import { InteractableOnly, solidMaterial, WingSpace, wingBox } from './common'

/** The Archive: the degree display, a GPA readout, and a shelf of course cartridges to pull out. */
export function EducationExhibits() {
  const palette = usePalette()
  const openEducation = () => {
    sound.play('beep')
    openPanel({ kind: 'info', topic: 'education' })
  }
  const { diploma, gpa } = EDUCATION_PLACES
  return (
    <WingSpace wing="education">
      <CanvasPanel
        pixels={[1120, 630]}
        size={diploma.size as [number, number]}
        position={diploma.position}
        version="diploma"
        images={[EDUCATION.seal]}
        draw={(context, width, height, images) => {
          context.fillStyle = palette.paper
          context.fillRect(0, 0, width, height)
          context.strokeStyle = SHARED_COLORS.berkeleyBlue
          context.lineWidth = 14
          context.strokeRect(24, 24, width - 48, height - 48)
          context.strokeStyle = SHARED_COLORS.berkeleyGold
          context.lineWidth = 4
          context.strokeRect(46, 46, width - 92, height - 92)
          const seal = images.get(EDUCATION.seal)
          if (seal !== undefined) {
            drawImageContained(context, seal, 90, 150, 300, 300)
          }
          const textX = 440
          context.textBaseline = 'top'
          context.font = `600 26px ${FONT.mono}`
          context.letterSpacing = '4px'
          context.fillStyle = '#8a5a00'
          context.fillText('EDUCATION', textX, 130)
          context.letterSpacing = '0px'
          context.fillStyle = SHARED_COLORS.berkeleyBlue
          context.font = `700 50px ${FONT.sans}`
          drawWrapped(context, EDUCATION.school, textX, 180, width - textX - 90, 60, 2)
          context.font = `600 36px ${FONT.sans}`
          context.fillStyle = '#0e1a26'
          let y = 320
          for (const degree of EDUCATION.degrees) {
            context.fillText(degree, textX, y)
            y += 48
          }
          context.font = `500 28px ${FONT.mono}`
          context.fillStyle = '#536273'
          context.fillText(`GPA ${EDUCATION.gpa} · ${EDUCATION.graduation}`, textX, y + 24)
        }}
      />
      <InteractableOnly
        id="education:diploma"
        zone="wing:education"
        box={wingBox('education', [diploma.position[0], diploma.position[1], diploma.position[2] + 0.3], [diploma.size[0], diploma.size[1], 0.6])}
        label="Read about my degrees"
        range={8}
        onUse={openEducation}
      />
      <CanvasPanel
        pixels={[640, 360]}
        size={gpa.size as [number, number]}
        position={gpa.position}
        rotation={[0, FACE_RIGHT, 0]}
        version="gpa"
        draw={(context, width, height) => {
          drawScreenBackground(context, width, height, WINGS.education.color)
          context.textBaseline = 'top'
          context.font = `600 28px ${FONT.mono}`
          context.letterSpacing = '4px'
          context.fillStyle = SCREEN_COLORS.muted
          context.fillText('CUMULATIVE GPA', 48, 40)
          context.letterSpacing = '0px'
          context.font = `700 170px ${FONT.mono}`
          context.fillStyle = SCREEN_COLORS.gold
          context.shadowColor = 'rgba(255, 201, 74, 0.6)'
          context.shadowBlur = 30
          context.fillText(EDUCATION.gpa, 40, 96)
          context.shadowBlur = 0
          context.font = `500 26px ${FONT.mono}`
          context.fillStyle = SCREEN_COLORS.muted
          context.fillText(EDUCATION.graduation.toUpperCase(), 48, height - 64)
        }}
      />
      <InteractableOnly
        id="education:gpa"
        zone="wing:education"
        box={wingBox('education', [gpa.position[0] + 0.3, gpa.position[1], gpa.position[2]], [0.6, gpa.size[1], gpa.size[0]])}
        label="GPA readout"
        range={7}
        onUse={openEducation}
      />
      {EDUCATION.courses.map((course, index) => (
        <CourseCartridge key={course} course={course} index={index} />
      ))}
    </WingSpace>
  )
}

const CARTRIDGE_COLORS = [SHARED_COLORS.berkeleyBlue, '#1f4e8c', SHARED_COLORS.berkeleyBlue, '#1f4e8c', SHARED_COLORS.berkeleyBlue, '#1f4e8c']

/** A course as a cartridge on the shelf: using it slides it out and opens the course list with it highlighted. */
function CourseCartridge({ course, index }: { course: string; index: number }) {
  const palette = usePalette()
  const [x, y, z0] = EDUCATION_PLACES.firstCartridge
  const z = z0 - index * EDUCATION_PLACES.cartridgeSpacing
  const group = useRef<Group>(null)
  const pulledAt = useRef(-10)
  const clock = useRef(0)
  useFrame((_, delta) => {
    clock.current += delta
    if (group.current !== null) {
      const since = clock.current - pulledAt.current
      const out = since < 0.25 ? since / 0.25 : since < 2.2 ? 1 : Math.max(0, 1 - (since - 2.2) / 0.4)
      group.current.position.x = x - out * 0.32
    }
  })
  return (
    <>
      <group ref={group} position={[x, y, z]}>
        <mesh material={solidMaterial(CARTRIDGE_COLORS[index % CARTRIDGE_COLORS.length]!)}>
          <boxGeometry args={[0.42, 0.5, 0.16]} />
        </mesh>
        <mesh position={[0, 0.23, 0]} material={solidMaterial(SHARED_COLORS.berkeleyGold)}>
          <boxGeometry args={[0.43, 0.04, 0.17]} />
        </mesh>
        <CanvasPanel
          pixels={[256, 320]}
          size={[0.16, 0.2]}
          position={[-0.212, -0.02, 0]}
          rotation={[0, FACE_LEFT, 0]}
          version={course}
          draw={(context, width, height) => {
            context.fillStyle = palette.paper
            context.fillRect(0, 0, width, height)
            context.fillStyle = SHARED_COLORS.berkeleyGold
            context.fillRect(0, 0, width, 18)
            context.textBaseline = 'top'
            context.fillStyle = SHARED_COLORS.berkeleyBlue
            context.font = `700 34px ${FONT.sans}`
            drawWrapped(context, course, 16, 40, width - 32, 42, 6)
          }}
        />
      </group>
      <InteractableOnly
        id={`education:course:${index}`}
        zone="wing:education"
        box={wingBox('education', [x - 0.1, y, z], [0.7, 0.7, 0.62])}
        label={`Pull out: ${course}`}
        onUse={() => {
          pulledAt.current = clock.current
          sound.play('click')
          openPanel({ kind: 'info', topic: `course:${index}` })
        }}
      />
    </>
  )
}
