import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { useGameStore } from '../../state/gameStore'
import { initialPixelRatio, maxPixelRatio, nextPixelRatio, RAISE_FPS } from '../quality'
import { runtime } from '../runtime'

const WINDOW_SECONDS = 2

export const qualityStats = { fps: 0, pixelRatio: 1 }

/** Measures frame rate in two-second windows and steps the render resolution down (or back up) to keep it smooth. */
export function AdaptiveQuality() {
  const setDpr = useThree((state) => state.setDpr)
  const quality = useGameStore((state) => state.settings.quality)
  const isTouch = useGameStore((state) => state.isTouch)
  const measure = useRef({ frames: 0, elapsed: 0, goodWindows: 0, pixelRatio: initialPixelRatio(isTouch, quality) })

  useEffect(() => {
    const ratio = initialPixelRatio(isTouch, quality)
    measure.current = { frames: 0, elapsed: 0, goodWindows: 0, pixelRatio: ratio }
    qualityStats.pixelRatio = ratio
    setDpr(ratio)
    console.info('lab.quality.set', { quality, pixelRatio: ratio })
  }, [quality, isTouch, setDpr])

  useFrame((_, delta) => {
    const state = measure.current
    // A long frame means the tab was hidden or the page stalled; it says nothing about rendering speed.
    if (delta > 0.5) {
      return
    }
    state.frames += 1
    state.elapsed += delta
    if (state.elapsed < WINDOW_SECONDS) {
      return
    }
    const fps = state.frames / state.elapsed
    qualityStats.fps = fps
    state.frames = 0
    state.elapsed = 0
    if (quality !== 'auto' || runtime.frames < 120) {
      return
    }
    state.goodWindows = fps >= RAISE_FPS ? state.goodWindows + 1 : 0
    const next = nextPixelRatio(state.pixelRatio, fps, state.goodWindows, maxPixelRatio(isTouch))
    if (next !== state.pixelRatio) {
      console.info('lab.quality.adapted', { fps: Math.round(fps), from: state.pixelRatio, to: next })
      state.pixelRatio = next
      state.goodWindows = 0
      qualityStats.pixelRatio = next
      setDpr(next)
    }
  })
  return null
}
