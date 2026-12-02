/**
 * Progressive enhancement for the Quick view's carousels: the cards already swipe and scroll-snap without JavaScript;
 * this wires up the ◀/▶ buttons and keeps the "2 / 6" counter in sync.
 */
export function initCarousels(root: ParentNode = document): void {
  for (const carousel of root.querySelectorAll<HTMLElement>('[data-carousel]')) {
    const track = carousel.querySelector<HTMLElement>('[data-carousel-track]')
    const counter = carousel.querySelector<HTMLElement>('[data-carousel-counter]')
    const previous = carousel.querySelector<HTMLButtonElement>('[data-carousel-prev]')
    const next = carousel.querySelector<HTMLButtonElement>('[data-carousel-next]')
    if (track === null || counter === null || previous === null || next === null) {
      console.warn('quick.carousel.incompleteMarkup', { label: carousel.getAttribute('aria-label') })
      continue
    }
    const slides = [...track.children] as HTMLElement[]
    if (slides.length === 0) {
      continue
    }

    const currentIndex = (): number => {
      const trackCenter = track.scrollLeft + track.clientWidth / 2
      let closest = 0
      let closestDistance = Number.POSITIVE_INFINITY
      slides.forEach((slide, index) => {
        const distance = Math.abs(slide.offsetLeft + slide.offsetWidth / 2 - trackCenter)
        if (distance < closestDistance) {
          closest = index
          closestDistance = distance
        }
      })
      return closest
    }
    const goTo = (index: number): void => {
      const wrapped = (index + slides.length) % slides.length
      const slide = slides[wrapped]!
      track.scrollTo({ left: slide.offsetLeft - (track.clientWidth - slide.offsetWidth) / 2, behavior: 'smooth' })
    }
    const updateCounter = (): void => {
      counter.textContent = `${currentIndex() + 1} / ${slides.length}`
    }

    previous.addEventListener('click', () => goTo(currentIndex() - 1))
    next.addEventListener('click', () => goTo(currentIndex() + 1))
    track.addEventListener('scroll', () => requestAnimationFrame(updateCounter), { passive: true })
    track.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        goTo(currentIndex() + (event.key === 'ArrowRight' ? 1 : -1))
      }
    })
    updateCounter()
  }
}
