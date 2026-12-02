import { useEffect, useRef } from 'react'
import { PROJECT_SLIDES, WORK_SLIDES } from '../../content'
import { ProjectCard, WorkCard } from '../../quick/QuickView'
import { useGameStore } from '../../state/gameStore'
import type { DeckId } from '../../state/ids'
import { sound } from '../audio/sound'
import { deckSize } from '../exhibits/Gallery'
import { Panel } from './Panel'

/**
 * A wing's current slide, full size and readable, with ◀ / ▶ (or ← / →, or a swipe) to page through. Paging here
 * also moves the slide on the big screen behind it.
 */
export function SlidePanel({ deck }: { deck: DeckId }) {
  const index = useGameStore((state) => state.slideIndex[deck])
  const stepSlide = useGameStore((state) => state.stepSlide)
  const size = deckSize(deck)
  const swipeStart = useRef<number | null>(null)
  const step = (delta: number) => {
    stepSlide(deck, delta, size)
    sound.play('slide')
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        stepSlide(deck, event.key === 'ArrowRight' ? 1 : -1, size)
        sound.play('slide')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [deck, size, stepSlide])

  const work = deck === 'work' ? WORK_SLIDES[index] : undefined
  const project = deck === 'projects' ? PROJECT_SLIDES[index] : undefined
  return (
    <Panel
      kicker={deck === 'work' ? 'Operations Hall · Work experience' : 'Prototype Bay · Personal projects'}
      title={work?.company ?? project?.name ?? ''}
      wide
      testId="slide-panel"
      footer={
        <div className="flex items-center justify-between gap-3">
          <button type="button" className="lab-button" onClick={() => step(-1)} aria-label="Previous slide">
            ◀ Previous
          </button>
          <span className="font-mono text-sm text-lab-muted" aria-live="polite">
            {index + 1} / {size}
          </span>
          <button type="button" className="lab-button" onClick={() => step(1)} aria-label="Next slide">
            Next ▶
          </button>
        </div>
      }
    >
      <div
        onPointerDown={(event) => (swipeStart.current = event.clientX)}
        onPointerUp={(event) => {
          if (swipeStart.current !== null && Math.abs(event.clientX - swipeStart.current) > 60) {
            step(event.clientX < swipeStart.current ? 1 : -1)
          }
          swipeStart.current = null
        }}
        className="[&_.lab-card]:border-0 [&_.lab-card]:p-0 [&_.lab-card]:shadow-none"
      >
        {work !== undefined ? <WorkCard entry={work} index={index} total={size} /> : null}
        {project !== undefined ? <ProjectCard entry={project} index={index} total={size} /> : null}
      </div>
    </Panel>
  )
}
