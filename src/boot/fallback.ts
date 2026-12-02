import { initThemeToggles } from '../theme/themeToggle'

/**
 * Switches the page to its text version (the Quick view embedded in index.html) when the 3D lab cannot run: no
 * WebGL 2, the lab's code fails to load, an error before the first frame, or no first frame within the timeout.
 */
export type FallbackReason = 'no-webgl2' | 'lab-load-failed' | 'error-before-first-frame' | 'first-frame-timeout'

const FIRST_FRAME_TIMEOUT_MS = 15_000

let firstFrameRendered = false
let fallbackShown = false
let watchdog: ReturnType<typeof setTimeout> | null = null

export function showFallback(reason: FallbackReason, detail?: unknown): void {
  if (fallbackShown) {
    return
  }
  fallbackShown = true
  console.warn('boot.fallback.shown', { reason, detail })
  document.documentElement.classList.add('show-fallback')
  document.body.style.overflow = ''
  window.scrollTo(0, 0)
  const fallback = document.getElementById('fallback')
  if (fallback !== null) {
    initThemeToggles(fallback)
  }
}

export function isFallbackShown(): boolean {
  return fallbackShown
}

/** Watches for errors and a missing first frame until the lab draws one. */
export function startFirstFrameWatchdog(): void {
  watchdog = setTimeout(() => {
    if (!firstFrameRendered) {
      showFallback('first-frame-timeout')
    }
  }, FIRST_FRAME_TIMEOUT_MS)
  window.addEventListener('error', (event) => {
    if (!firstFrameRendered) {
      showFallback('error-before-first-frame', event.message)
    }
  })
  window.addEventListener('unhandledrejection', (event) => {
    if (!firstFrameRendered) {
      showFallback('error-before-first-frame', String(event.reason))
    }
  })
}

export function markFirstFrame(): void {
  if (firstFrameRendered) {
    return
  }
  firstFrameRendered = true
  if (watchdog !== null) {
    clearTimeout(watchdog)
  }
  console.info('boot.firstFrame', { msSinceNavigation: Math.round(performance.now()) })
}
