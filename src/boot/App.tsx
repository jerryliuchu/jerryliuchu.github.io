import { useCallback, useEffect, useState } from 'react'
import { useGameStore } from '../state/gameStore'
import { showFallback } from './fallback'
import { StartScreen } from './StartScreen'

type LabModule = typeof import('../lab/LabRoot')

/**
 * Boots the page: the start screen renders immediately, while the 3D lab (three.js and everything that draws the
 * world, the biggest part of the site) downloads in the background and starts drawing behind it.
 */
export function App() {
  const [lab, setLab] = useState<LabModule | null>(null)
  const [ready, setReady] = useState(false)
  const markReady = useCallback(() => setReady(true), [])
  const phase = useGameStore((state) => state.phase)

  useEffect(() => {
    let cancelled = false
    import('../lab/LabRoot')
      .then((module) => {
        if (!cancelled) {
          setLab(module)
        }
      })
      .catch((error: unknown) => showFallback('lab-load-failed', error))
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <>
      {lab !== null ? <lab.LabRoot onReady={markReady} /> : null}
      {phase === 'start' ? <StartScreen ready={lab !== null && ready} onEnter={() => lab?.enterLab()} /> : null}
    </>
  )
}
