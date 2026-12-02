import { useEffect, useRef } from 'react'
import { runtime } from '../runtime'
import { qualityStats } from '../systems/AdaptiveQuality'

const ENABLED = new URLSearchParams(window.location.search).has('fps')

/** Add ?fps to the URL to see the frame rate, render resolution and draw calls. */
export function FpsMeter() {
  const element = useRef<HTMLPreElement>(null)
  useEffect(() => {
    if (!ENABLED) {
      return
    }
    const timer = setInterval(() => {
      if (element.current !== null) {
        element.current.textContent = `${Math.round(qualityStats.fps)} fps · ${qualityStats.pixelRatio}× · ${runtime.renderStats.calls} calls · ${Math.round(runtime.renderStats.triangles / 1000)}k tris`
      }
    }, 500)
    return () => clearInterval(timer)
  }, [])
  if (!ENABLED) {
    return null
  }
  return <pre ref={element} className="pointer-events-none fixed bottom-2 left-2 z-50 rounded bg-black/60 px-2 py-1 font-mono text-[0.7rem] text-white" />
}
