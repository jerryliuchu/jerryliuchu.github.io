import { PROJECT_SLIDES, WORK_SLIDES } from '../../content'
import { useGameStore } from '../../state/gameStore'
import type { DeckId, WingId } from '../../state/ids'
import { sound } from '../audio/sound'
import { openPanel } from '../input/pointerLock'
import { WINGS } from '../layout'
import { GALLERY } from '../placements'
import { CanvasPanel } from '../textures/CanvasPanel'
import { drawProjectSlide, drawWorkSlide } from '../textures/slides'
import { InteractableOnly, PushButton, wingBox } from './common'

const SLIDE_PIXELS: [number, number] = [1024, 576]

const DECK_WING: Record<DeckId, WingId> = { work: 'work', projects: 'projects' }

export function deckSize(deck: DeckId): number {
  return deck === 'work' ? WORK_SLIDES.length : PROJECT_SLIDES.length
}

/**
 * A wing's slideshow: the big wall screen showing the current slide, and the console in front of it with ◀ / ▶
 * buttons. Using the screen opens the full slide as a panel. One slide per content entry, so adding a job or a
 * project to the content files adds a slide here with no 3D changes.
 */
export function Gallery({ deck }: { deck: DeckId }) {
  const wing = DECK_WING[deck]
  const accent = WINGS[wing].color
  const index = useGameStore((state) => state.slideIndex[deck])
  const stepSlide = useGameStore((state) => state.stepSlide)
  const size = deckSize(deck)
  const zone = `wing:${wing}` as const
  const step = (delta: number) => {
    stepSlide(deck, delta, size)
    sound.play('slide')
  }
  const [screenX, screenY, screenZ] = GALLERY.screen.position
  const [screenWidth, screenHeight] = GALLERY.screen.size

  return (
    <>
      <SlideScreen deck={deck} index={index} accent={accent} />
      <ScreenTarget deck={deck} zone={zone} box={wingBox(wing, [screenX, screenY, screenZ + 0.3], [screenWidth, screenHeight, 0.6])} />
      <PushButton
        id={`${deck}:previous`}
        zone={zone}
        position={GALLERY.previousButton}
        box={wingBox(wing, [GALLERY.previousButton[0], GALLERY.previousButton[1] + 0.15, GALLERY.previousButton[2]], [0.7, 0.5, 0.7])}
        label="Previous slide"
        color={accent}
        onPress={() => step(-1)}
      />
      <PushButton
        id={`${deck}:next`}
        zone={zone}
        position={GALLERY.nextButton}
        box={wingBox(wing, [GALLERY.nextButton[0], GALLERY.nextButton[1] + 0.15, GALLERY.nextButton[2]], [0.7, 0.5, 0.7])}
        label="Next slide"
        color={accent}
        onPress={() => step(1)}
      />
    </>
  )
}

function SlideScreen({ deck, index, accent }: { deck: DeckId; index: number; accent: string }) {
  const work = deck === 'work' ? WORK_SLIDES[index] : undefined
  const project = deck === 'projects' ? PROJECT_SLIDES[index] : undefined
  const image = work?.logo ?? project?.image
  return (
    <CanvasPanel
      pixels={SLIDE_PIXELS}
      size={GALLERY.screen.size as [number, number]}
      position={GALLERY.screen.position as [number, number, number]}
      version={`${deck}:${index}`}
      images={image === undefined ? [] : [image]}
      draw={(context, width, height, images) => {
        if (work !== undefined) {
          drawWorkSlide(context, width, height, work, index, WORK_SLIDES.length, accent, work.logo === undefined ? undefined : images.get(work.logo))
        } else if (project !== undefined) {
          drawProjectSlide(context, width, height, project, index, PROJECT_SLIDES.length, accent, project.image === undefined ? undefined : images.get(project.image))
        }
      }}
    />
  )
}

function ScreenTarget({ deck, zone, box }: { deck: DeckId; zone: `wing:${WingId}`; box: ReturnType<typeof wingBox> }) {
  return (
    <InteractableOnly
      id={`${deck}:screen`}
      zone={zone}
      box={box}
      label="Read the full story"
      range={10}
      onUse={() => {
        sound.play('beep')
        openPanel({ kind: 'slides', deck })
      }}
    />
  )
}
