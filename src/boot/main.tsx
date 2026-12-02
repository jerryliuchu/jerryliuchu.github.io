import '../styles/app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { useGameStore } from '../state/gameStore'
import { App } from './App'
import { detectDeviceSupport } from './detectWebgl'
import { showFallback, startFirstFrameWatchdog } from './fallback'

declare global {
  interface Window {
    __labBooted?: boolean
  }
}

window.__labBooted = true
const support = detectDeviceSupport()
console.info('boot.deviceSupport', support)
useGameStore.getState().setIsTouch(support.touch)

const root = document.getElementById('app')
if (!support.webgl2 || root === null) {
  showFallback('no-webgl2')
} else {
  startFirstFrameWatchdog()
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
