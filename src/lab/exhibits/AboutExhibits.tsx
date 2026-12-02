import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group, Mesh } from 'three'
import { FAITH, PROFILE } from '../../content'
import { displayText, isPlaceholder } from '../../content/placeholder'
import { useGameStore } from '../../state/gameStore'
import { sound } from '../audio/sound'
import { openPanel, releaseLook } from '../input/pointerLock'
import { WINGS } from '../layout'
import { ABOUT_PLACES, FACE_RIGHT } from '../placements'
import { drawScreenBackground, drawWrapped, FONT, SCREEN_COLORS } from '../textures/canvas'
import { CanvasPanel } from '../textures/CanvasPanel'
import { drawTerminal } from '../textures/signs'
import { usePalette } from '../world/usePalette'
import { glowMaterial, InteractableOnly, solidMaterial, WingSpace, wingBox } from './common'

const ACCENT = WINGS.about.color

/** Opens a link in a new tab, from the click or key press that asked for it (so it is not blocked as a pop-up). */
function openExternal(url: string): void {
  releaseLook()
  const opened = window.open(url, '_blank', 'noopener')
  console.info('lab.link.opened', { url, opened: opened !== null })
}

/** Jerry's Office: the bio terminal and photo, the faith corner, and ways to get in touch. */
export function AboutExhibits() {
  const palette = usePalette()
  const openAbout = () => {
    sound.play('beep')
    openPanel({ kind: 'info', topic: 'about' })
  }
  const { monitor, photo } = ABOUT_PLACES
  return (
    <WingSpace wing="about">
      <CanvasPanel
        pixels={[1024, 590]}
        size={monitor.size as [number, number]}
        position={monitor.position}
        rotation={[-0.08, 0, 0]}
        version="bio"
        draw={(context, width, height) =>
          drawTerminal(context, width, height, { kicker: 'About me', title: PROFILE.name, body: PROFILE.bio, accent: ACCENT, footer: 'Use for links & résumé' })
        }
      />
      <mesh position={[monitor.position[0], monitor.position[1], monitor.position[2] - 0.03]} material={solidMaterial(palette.trimDark)}>
        <boxGeometry args={[monitor.size[0] + 0.08, monitor.size[1] + 0.08, 0.04]} />
      </mesh>
      <InteractableOnly
        id="about:terminal"
        zone="wing:about"
        box={wingBox('about', [0, 1.1, -36.2], [3.2, 1.4, 1.6])}
        label="About me: bio, résumé, links"
        onUse={openAbout}
      />
      <CanvasPanel
        pixels={[512, 512]}
        size={photo.size as [number, number]}
        position={photo.position}
        lit
        version="photo"
        images={[PROFILE.photo]}
        draw={(context, width, height, images) => {
          context.fillStyle = '#ffffff'
          context.fillRect(0, 0, width, height)
          const portrait = images.get(PROFILE.photo)
          if (portrait !== undefined) {
            const scale = Math.max((width - 40) / portrait.naturalWidth, (height - 40) / portrait.naturalHeight)
            const drawWidth = portrait.naturalWidth * scale
            const drawHeight = portrait.naturalHeight * scale
            context.save()
            context.beginPath()
            context.rect(20, 20, width - 40, height - 40)
            context.clip()
            context.drawImage(portrait, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight)
            context.restore()
          }
        }}
      />
      <InteractableOnly
        id="about:photo"
        zone="wing:about"
        box={wingBox('about', [photo.position[0], photo.position[1], photo.position[2] + 0.3], [photo.size[0], photo.size[1], 0.6])}
        label={`${PROFILE.name}`}
        range={7}
        onUse={openAbout}
      />
      <FaithCorner />
      <ResumePrinter />
      <MailTube />
      <LinkTerminal place={ABOUT_PLACES.linkedin} title="LinkedIn" detail="linkedin.com/in/jerry-chu-33b776253" url={PROFILE.linkedin} id="linkedin" />
      <LinkTerminal place={ABOUT_PLACES.github} title="GitHub" detail="github.com/jerryliuchu" url={PROFILE.github} id="github" />
      <CoffeeMachine />
    </WingSpace>
  )
}

function FaithCorner() {
  const { verse, lectern } = ABOUT_PLACES.faith
  const verseIsPlaceholder = isPlaceholder(FAITH.verse)
  return (
    <>
      <CanvasPanel
        pixels={[920, 620]}
        size={verse.size as [number, number]}
        position={verse.position}
        rotation={[0, FACE_RIGHT, 0]}
        lit
        version="verse"
        draw={(context, width, height) => {
          context.fillStyle = '#fbf6e9'
          context.fillRect(0, 0, width, height)
          context.strokeStyle = '#c9a227'
          context.lineWidth = 6
          context.strokeRect(28, 28, width - 56, height - 56)
          context.textBaseline = 'top'
          context.font = `600 24px ${FONT.mono}`
          context.letterSpacing = '4px'
          context.fillStyle = '#8a5a00'
          context.fillText('FAVORITE VERSE', 70, 70)
          context.letterSpacing = '0px'
          context.font = verseIsPlaceholder ? `500 40px ${FONT.mono}` : `500 42px ${FONT.sans}`
          context.fillStyle = verseIsPlaceholder ? '#9aa6b2' : '#2b2117'
          const after = drawWrapped(context, verseIsPlaceholder ? '[ Coming soon ]' : `“${displayText(FAITH.verse)}”`, 70, 140, width - 140, 56, 6)
          context.font = `500 28px ${FONT.mono}`
          context.fillStyle = '#8a5a00'
          context.fillText(isPlaceholder(FAITH.verseReference) ? '' : `— ${displayText(FAITH.verseReference)}`, 70, Math.min(after + 20, height - 110))
        }}
      />
      <group position={lectern.position} rotation-y={lectern.yaw}>
        <CanvasPanel
          pixels={[512, 360]}
          size={[0.5, 0.35]}
          position={[0, 1.15, 0.05]}
          rotation={[-0.7, 0, 0]}
          lit
          version="note"
          draw={(context, width, height) => {
            context.fillStyle = '#fffdf6'
            context.fillRect(0, 0, width, height)
            context.textBaseline = 'top'
            context.font = `600 26px ${FONT.mono}`
            context.fillStyle = '#8a5a00'
            context.fillText('WHAT DRIVES ME', 36, 34)
            context.font = isPlaceholder(FAITH.note) ? `500 30px ${FONT.mono}` : `400 28px ${FONT.sans}`
            context.fillStyle = isPlaceholder(FAITH.note) ? '#9aa6b2' : '#2b2117'
            drawWrapped(context, isPlaceholder(FAITH.note) ? '[ Coming soon ]' : displayText(FAITH.note), 36, 90, width - 72, 36, 6)
          }}
        />
      </group>
      {[
        { id: 'about:faith:verse', box: wingBox('about', [verse.position[0] + 0.15, verse.position[1], verse.position[2]], [0.4, verse.size[1] + 0.2, verse.size[0] + 0.2]) },
        { id: 'about:faith:note', box: wingBox('about', [lectern.position[0], 0.75, lectern.position[2]], [0.8, 1.5, 0.8], lectern.yaw) },
      ].map(({ id, box }) => (
        <InteractableOnly
          key={id}
          id={id}
          zone="wing:about"
          box={box}
          label="Faith & what drives me"
          range={5}
          onUse={() => {
            sound.play('chime', { volume: 0.6 })
            openPanel({ kind: 'info', topic: 'faith' })
          }}
        />
      ))}
    </>
  )
}

function ResumePrinter() {
  const palette = usePalette()
  const { position, yaw } = ABOUT_PLACES.printer
  const paper = useRef<Mesh>(null)
  const printedAt = useRef(-10)
  const clock = useRef(0)
  useFrame((_, delta) => {
    clock.current += delta
    if (paper.current !== null) {
      const since = clock.current - printedAt.current
      const out = since < 0.8 ? since / 0.8 : since < 4 ? 1 : 0
      paper.current.visible = since < 4
      paper.current.position.z = 0.12 + out * 0.28
    }
  })
  return (
    <>
      <group position={[position[0], position[1] + 0.9, position[2]]} rotation-y={yaw}>
        <mesh position-y={0.15} material={solidMaterial(palette.panel)}>
          <boxGeometry args={[0.6, 0.3, 0.45]} />
        </mesh>
        <mesh position={[0, 0.31, -0.05]} material={solidMaterial(palette.trim)}>
          <boxGeometry args={[0.5, 0.04, 0.3]} />
        </mesh>
        <mesh position={[0.2, 0.2, 0.226]} material={glowMaterial(ACCENT)}>
          <boxGeometry args={[0.05, 0.05, 0.01]} />
        </mesh>
        <mesh ref={paper} position={[0, 0.18, 0.12]} rotation-x={-Math.PI / 2 + 0.25} material={solidMaterial('#ffffff')} visible={false}>
          <planeGeometry args={[0.32, 0.44]} />
        </mesh>
        <CanvasPanel
          pixels={[512, 160]}
          size={[0.56, 0.175]}
          position={[0, 0.15, 0.227]}
          version="printer-label"
          draw={(context, width, height) => {
            drawScreenBackground(context, width, height, ACCENT)
            context.textBaseline = 'middle'
            context.font = `700 40px ${FONT.sans}`
            context.fillStyle = SCREEN_COLORS.ink
            context.fillText('Résumé', 30, height / 2)
            context.font = `500 24px ${FONT.mono}`
            context.fillStyle = SCREEN_COLORS.muted
            context.fillText('PDF · PRINT', width - 190, height / 2)
          }}
        />
      </group>
      <InteractableOnly
        id="about:printer"
        zone="wing:about"
        box={wingBox('about', [position[0], 1.0, position[2]], [1.4, 2, 1.4], yaw)}
        label="Print my résumé (opens the PDF)"
        onUse={() => {
          printedAt.current = clock.current
          sound.play('print')
          useGameStore.getState().toast('Printing… the résumé opens in a new tab')
          openExternal(PROFILE.resume)
        }}
      />
    </>
  )
}

function MailTube() {
  const { position } = ABOUT_PLACES.tube
  const capsule = useRef<Group>(null)
  const sentAt = useRef(-10)
  const clock = useRef(0)
  useFrame((_, delta) => {
    clock.current += delta
    if (capsule.current !== null) {
      const since = clock.current - sentAt.current
      // Shoots up the tube, then a fresh capsule drops back into place.
      const y = since < 0.6 ? 1.15 + since * since * 14 : since < 1.4 ? 6.5 : Math.max(1.15, 6.5 - (since - 1.4) * 9)
      capsule.current.position.y = y
    }
  })
  return (
    <>
      <group ref={capsule} position={[position[0], 1.15, position[2]]}>
        <mesh material={glowMaterial(ACCENT)}>
          <capsuleGeometry args={[0.14, 0.3, 4, 12]} />
        </mesh>
      </group>
      <CanvasPanel
        pixels={[512, 220]}
        size={[0.9, 0.39]}
        position={[position[0] - 0.36, 1.9, position[2]]}
        rotation={[0, -Math.PI / 2, 0]}
        version="mail-sign"
        draw={(context, width, height) => {
          drawScreenBackground(context, width, height, ACCENT)
          context.textBaseline = 'top'
          context.font = `700 46px ${FONT.sans}`
          context.fillStyle = SCREEN_COLORS.ink
          context.fillText('Email me', 30, 40)
          context.font = `500 24px ${FONT.mono}`
          context.fillStyle = SCREEN_COLORS.muted
          context.fillText(PROFILE.email, 30, 120)
        }}
      />
      <InteractableOnly
        id="about:mail"
        zone="wing:about"
        box={wingBox('about', [position[0] - 0.2, 1.3, position[2]], [1.0, 2.6, 1.2])}
        label="Send me an email"
        onUse={() => {
          sentAt.current = clock.current
          sound.play('tube')
          releaseLook()
          window.location.href = `mailto:${PROFILE.email}`
        }}
      />
    </>
  )
}

function LinkTerminal({ place, title, detail, url, id }: { place: { position: [number, number, number]; yaw: number }; title: string; detail: string; url: string; id: string }) {
  const [x, , z] = place.position
  return (
    <>
      <group position={[x, 1.55, z]} rotation-y={place.yaw}>
        <CanvasPanel
          pixels={[512, 300]}
          size={[0.95, 0.56]}
          version={id}
          draw={(context, width, height) => {
            drawScreenBackground(context, width, height, ACCENT)
            context.textBaseline = 'top'
            context.font = `700 64px ${FONT.sans}`
            context.fillStyle = SCREEN_COLORS.ink
            context.fillText(title, 34, 60)
            context.font = `500 22px ${FONT.mono}`
            context.fillStyle = SCREEN_COLORS.muted
            drawWrapped(context, detail, 34, 160, width - 68, 28, 2)
            context.fillStyle = ACCENT
            context.fillText('OPEN ↗', 34, height - 58)
          }}
        />
      </group>
      <InteractableOnly
        id={`about:${id}`}
        zone="wing:about"
        box={wingBox('about', [x, 1.2, z], [1.1, 2.4, 1.1])}
        label={`Open my ${title}`}
        onUse={() => {
          sound.play('beep')
          openExternal(url)
        }}
      />
    </>
  )
}

function CoffeeMachine() {
  const palette = usePalette()
  const { position, yaw } = ABOUT_PLACES.coffee
  const stream = useRef<Mesh>(null)
  const fill = useRef<Mesh>(null)
  const pouredAt = useRef(-10)
  const clock = useRef(0)
  useFrame((_, delta) => {
    clock.current += delta
    const since = clock.current - pouredAt.current
    if (stream.current !== null) {
      stream.current.visible = since < 1.1
    }
    if (fill.current !== null) {
      const level = since < 1.1 ? since / 1.1 : since < 6 ? 1 : 0
      fill.current.scale.y = Math.max(0.01, level)
      fill.current.visible = level > 0.01
    }
  })
  return (
    <>
      <group position={[position[0], position[1] + 0.95, position[2]]} rotation-y={yaw}>
        <mesh position={[0, 0.3, -0.1]} material={solidMaterial(palette.trimDark)}>
          <boxGeometry args={[0.45, 0.6, 0.35]} />
        </mesh>
        <mesh position={[0, 0.5, 0.09]} material={solidMaterial(palette.metal)}>
          <boxGeometry args={[0.35, 0.08, 0.12]} />
        </mesh>
        <mesh position={[0.15, 0.4, 0.081]} material={glowMaterial(ACCENT)}>
          <boxGeometry args={[0.05, 0.05, 0.01]} />
        </mesh>
        <mesh position={[0, 0.06, 0.1]} material={solidMaterial('#ffffff')}>
          <cylinderGeometry args={[0.06, 0.05, 0.12, 12, 1, true]} />
        </mesh>
        <mesh ref={fill} position={[0, 0.005, 0.1]} material={solidMaterial('#6b4226')}>
          <cylinderGeometry args={[0.055, 0.048, 0.1, 12]} />
        </mesh>
        <mesh ref={stream} position={[0, 0.3, 0.1]} material={solidMaterial('#6b4226')} visible={false}>
          <cylinderGeometry args={[0.01, 0.01, 0.36, 6]} />
        </mesh>
      </group>
      <InteractableOnly
        id="about:coffee"
        zone="wing:about"
        box={wingBox('about', [position[0], 1.2, position[2]], [1.2, 1.4, 1.2], yaw)}
        label="Make a coffee"
        onUse={() => {
          pouredAt.current = clock.current
          sound.play('pour')
          openPanel({ kind: 'info', topic: 'coffee' })
        }}
      />
    </>
  )
}
