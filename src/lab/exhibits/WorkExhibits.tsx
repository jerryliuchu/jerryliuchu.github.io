import { formatDateRange, PATENT, PROJECT_SLIDES, SKILLS, WORK_SLIDES } from '../../content'
import { useGameStore } from '../../state/gameStore'
import { sound } from '../audio/sound'
import { openPanel } from '../input/pointerLock'
import { WINGS } from '../layout'
import { FACE_OUT, FACE_RIGHT, PROJECT_PLACES, WORK_PLACES } from '../placements'
import { drawScreenBackground, drawWrapped, FONT, roundedRect, SCREEN_COLORS } from '../textures/canvas'
import { CanvasPanel } from '../textures/CanvasPanel'
import { fitFont } from '../textures/slides'
import { Gadget } from './gadgets'
import { Gallery } from './Gallery'
import { InteractableOnly, WingSpace, wingBox } from './common'

/** Operations Hall: the work slideshow, a timeline of every job, and SLB's patent in a display case. */
export function WorkExhibits() {
  return (
    <WingSpace wing="work">
      <Gallery deck="work" />
      <Timeline />
      <PatentCase />
    </WingSpace>
  )
}

/** Prototype Bay: the project slideshow, a pedestal with a gadget for each project, and the skills wall. */
export function ProjectExhibits() {
  return (
    <WingSpace wing="projects">
      <Gallery deck="projects" />
      <Pedestals />
      <SkillsBoard />
    </WingSpace>
  )
}

function openSlide(deck: 'work' | 'projects', index: number, size: number): void {
  useGameStore.getState().showSlide(deck, index, size)
  sound.play('beep')
  openPanel({ kind: 'slides', deck })
}

function Timeline() {
  const { x, nearZ, farZ } = WORK_PLACES.timeline
  const accent = WINGS.work.color
  const count = WORK_SLIDES.length
  return (
    <>
      {WORK_SLIDES.map((entry, index) => {
        const z = count === 1 ? nearZ : nearZ + ((farZ - nearZ) * index) / (count - 1)
        return (
          <group key={entry.id}>
            <CanvasPanel
              pixels={[512, 256]}
              size={[1.5, 0.75]}
              position={[x + 0.05, 1.55, z]}
              rotation={[0, FACE_RIGHT, 0]}
              version={entry.id}
              draw={(context, width, height) => {
                drawScreenBackground(context, width, height, accent)
                context.textBaseline = 'top'
                context.font = `600 26px ${FONT.mono}`
                context.fillStyle = accent
                context.fillText(formatDateRange(entry).toUpperCase(), 34, 30)
                fitFont(context, entry.company, width - 68, 700, 52, 28)
                context.fillStyle = SCREEN_COLORS.ink
                context.fillText(entry.company, 34, 82)
                context.font = `400 26px ${FONT.sans}`
                context.fillStyle = SCREEN_COLORS.muted
                drawWrapped(context, entry.role, 34, 156, width - 68, 32, 2)
              }}
            />
            <InteractableOnly
              id={`work:timeline:${entry.id}`}
              zone="wing:work"
              box={wingBox('work', [x, 1.1, z], [1.1, 2.2, 1.6])}
              label={`View ${entry.company}`}
              onUse={() => openSlide('work', index, count)}
            />
          </group>
        )
      })}
    </>
  )
}

function PatentCase() {
  const { position, yaw } = WORK_PLACES.patentCase
  return (
    <>
      <group position={position} rotation-y={yaw}>
        <CanvasPanel
          pixels={[512, 384]}
          size={[0.62, 0.465]}
          position={[0, 1.32, 0]}
          rotation={[-0.5, 0, 0]}
          lit
          version="patent"
          draw={(context, width, height) => {
            context.fillStyle = '#fbf8f0'
            context.fillRect(0, 0, width, height)
            context.strokeStyle = '#c9a227'
            context.lineWidth = 8
            context.strokeRect(14, 14, width - 28, height - 28)
            context.textBaseline = 'top'
            context.font = `700 26px ${FONT.mono}`
            context.fillStyle = '#8a5a00'
            context.fillText('PATENT PENDING', 40, 40)
            context.font = `500 22px ${FONT.sans}`
            context.fillStyle = '#0e1a26'
            drawWrapped(context, PATENT.title, 40, 86, width - 80, 28, 8)
            context.font = `400 18px ${FONT.mono}`
            context.fillStyle = '#536273'
            context.fillText(PATENT.filed, 40, height - 60)
          }}
        />
      </group>
      <InteractableOnly
        id="work:patent"
        zone="wing:work"
        box={wingBox('work', [position[0], 1.1, position[2]], [1.2, 2.2, 1.4], yaw)}
        label="Read the patent filing"
        onUse={() => {
          sound.play('beep')
          openPanel({ kind: 'info', topic: 'patent' })
        }}
      />
    </>
  )
}

function Pedestals() {
  const accent = WINGS.projects.color
  const slots = PROJECT_PLACES.pedestals
  const count = PROJECT_SLIDES.length
  return (
    <>
      {PROJECT_SLIDES.slice(0, slots.length).map((entry, index) => {
        const slot = slots[index]!
        const [x, , z] = slot.position
        return (
          <group key={entry.id}>
            <group position={slot.position} rotation-y={slot.yaw}>
              <group position-y={PROJECT_PLACES.pedestalHeight}>
                <Gadget kind={entry.gadget} image={entry.image} />
              </group>
              <CanvasPanel
                pixels={[512, 160]}
                size={[0.82, 0.256]}
                position={[0, 0.62, 0.5]}
                version={entry.id}
                draw={(context, width, height) => {
                  drawScreenBackground(context, width, height, accent)
                  context.textBaseline = 'middle'
                  fitFont(context, entry.name, width - 60, 700, 44, 24)
                  context.fillStyle = SCREEN_COLORS.ink
                  context.fillText(entry.name, 30, height * 0.42)
                  context.font = `500 24px ${FONT.mono}`
                  context.fillStyle = accent
                  context.fillText(String(entry.year), 30, height * 0.78)
                }}
              />
            </group>
            <InteractableOnly
              id={`projects:pedestal:${entry.id}`}
              zone="wing:projects"
              box={wingBox('projects', [x, 1.1, z], [1.3, 2.3, 1.3])}
              label={`View ${entry.name}`}
              onUse={() => openSlide('projects', index, count)}
            />
          </group>
        )
      })}
    </>
  )
}

function SkillsBoard() {
  const { position, size } = PROJECT_PLACES.pegboard
  const accent = WINGS.projects.color
  return (
    <>
      <CanvasPanel
        pixels={[1200, 580]}
        size={size as [number, number]}
        position={position}
        rotation={[0, FACE_OUT, 0]}
        version="skills"
        draw={(context, width, height) => {
          drawScreenBackground(context, width, height, accent)
          context.textBaseline = 'top'
          context.font = `600 24px ${FONT.mono}`
          context.letterSpacing = '3px'
          context.fillStyle = accent
          context.fillText('TOOL WALL · SKILLS & TOOLS', 48, 36)
          context.letterSpacing = '0px'
          let y = 86
          for (const group of SKILLS) {
            context.font = `700 30px ${FONT.sans}`
            context.fillStyle = SCREEN_COLORS.ink
            context.fillText(group.label, 48, y)
            y += 46
            let chipX = 48
            context.font = `600 24px ${FONT.mono}`
            for (const item of group.items) {
              const chipWidth = context.measureText(item).width + 32
              if (chipX + chipWidth > width - 48) {
                chipX = 48
                y += 50
              }
              roundedRect(context, chipX, y, chipWidth, 40, 20)
              context.fillStyle = 'rgba(139, 124, 246, 0.2)'
              context.fill()
              context.fillStyle = '#d9d3ff'
              context.textBaseline = 'middle'
              context.fillText(item, chipX + 16, y + 21)
              context.textBaseline = 'top'
              chipX += chipWidth + 12
            }
            y += 70
          }
        }}
      />
      <InteractableOnly
        id="projects:skills"
        zone="wing:projects"
        box={wingBox('projects', [position[0], position[1], position[2] - 0.25], [size[0], size[1], 0.5])}
        label="Look at the tool wall"
        range={6}
        onUse={() => {
          sound.play('beep')
          openPanel({ kind: 'info', topic: 'skills' })
        }}
      />
    </>
  )
}
