import '../styles/app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { useGameStore } from '../state/gameStore'
import { onThemeChangedElsewhere } from '../theme/theme'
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
// A theme picked in another tab (the Quick view, say) is already stored; this tab just follows it.
onThemeChangedElsewhere((theme) => useGameStore.getState().setTheme(theme, { remember: false }))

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
