import { useEffect, useRef } from 'react'

/**
 * Runs `update` every animation frame while mounted, for overlays that follow the game faster than React should
 * render (HUD timers, the map's player marker). `update` can change between renders; the latest one always runs.
 */
export function useAnimationFrame(update: () => void): void {
  const latest = useRef(update)
  latest.current = update
  useEffect(() => {
    let frame = 0
    const tick = () => {
      latest.current()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
}
