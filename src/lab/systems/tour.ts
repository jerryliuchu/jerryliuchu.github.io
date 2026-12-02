import { PROJECT_SLIDES, WORK_SLIDES } from '../../content'
import { useGameStore, type Overlay } from '../../state/gameStore'
import { openPanel } from '../input/pointerLock'
import { ABOUT_PLACES, EDUCATION_PLACES, GALLERY, inLobby, inWing, LOBBY_PLACES, lookingAt } from '../placements'
import type { Viewpoint } from '../layout'

/**
 * The guided tour: a fixed sequence of stops, each a viewpoint in front of an exhibit plus the panel it opens. It is
 * the no-skill path through the lab, for phone visitors and anyone short on time.
 */
export interface TourStop {
  title: string
  viewpoint: Viewpoint
  open: () => void
}

// Through openPanel, like every other panel: it frees the cursor so the panel can be clicked on arrival.
function openInfo(overlay: Overlay): () => void {
  return () => openPanel(overlay)
}

function openSlides(deck: 'work' | 'projects', size: number): () => void {
  return () => {
    const store = useGameStore.getState()
    store.showSlide(deck, 0, size)
    openPanel({ kind: 'slides', deck })
  }
}

export const TOUR_STOPS: readonly TourStop[] = [
  {
    title: 'Welcome',
    viewpoint: lookingAt(inLobby([1.3, 0, -17.6]), inLobby([LOBBY_PLACES.kiosk.position[0], 1.4, LOBBY_PLACES.kiosk.position[2]])),
    open: openInfo({ kind: 'info', topic: 'welcome' }),
  },
  {
    title: 'Work experience',
    viewpoint: lookingAt(inWing('work', [0, 0, -31.5]), inWing('work', GALLERY.screen.position)),
    open: openSlides('work', WORK_SLIDES.length),
  },
  {
    title: 'Personal projects',
    viewpoint: lookingAt(inWing('projects', [0, 0, -31.5]), inWing('projects', GALLERY.screen.position)),
    open: openSlides('projects', PROJECT_SLIDES.length),
  },
  {
    title: 'Education',
    viewpoint: lookingAt(inWing('education', [0, 0, -33.4]), inWing('education', EDUCATION_PLACES.diploma.position)),
    open: openInfo({ kind: 'info', topic: 'education' }),
  },
  {
    title: 'Hobbies',
    viewpoint: lookingAt(inWing('hobbies', [0, 0, -27.4]), inWing('hobbies', [0, 2.6, -45])),
    open: openInfo({ kind: 'info', topic: 'hobbies' }),
  },
  {
    title: 'About me',
    viewpoint: lookingAt(inWing('about', [0, 0, -32.6]), inWing('about', ABOUT_PLACES.monitor.position)),
    open: openInfo({ kind: 'info', topic: 'about' }),
  },
  {
    title: 'Faith & what drives me',
    viewpoint: lookingAt(inWing('about', [-6.6, 0, -35.7]), inWing('about', ABOUT_PLACES.faith.verse.position)),
    open: openInfo({ kind: 'info', topic: 'faith' }),
  },
]
