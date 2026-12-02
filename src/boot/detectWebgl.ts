export interface DeviceSupport {
  webgl2: boolean
  /** The primary pointer is a finger (phones and tablets), so the lab shows touch controls. */
  touch: boolean
  reducedMotion: boolean
}

export function detectDeviceSupport(): DeviceSupport {
  return {
    webgl2: hasWebgl2(),
    touch: window.matchMedia('(pointer: coarse)').matches,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  }
}

function hasWebgl2(): boolean {
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2')
    if (context === null) {
      return false
    }
    // Free the probe context right away; browsers cap how many live WebGL contexts a page may hold.
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch (error) {
    console.warn('boot.webgl.probeFailed', { error })
    return false
  }
}
