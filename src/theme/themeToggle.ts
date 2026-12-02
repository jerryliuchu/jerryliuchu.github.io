import { applyTheme, onThemeChangedElsewhere, readTheme, saveTheme, type Theme } from './theme'

/**
 * Wires the static "Dark mode" buttons in prerendered pages (the Quick view and the lab's no-WebGL fallback), which
 * carry `data-theme-toggle` and no handlers of their own. They're toggle buttons: aria-pressed says whether dark is on.
 */
export function initThemeToggles(root: ParentNode = document): void {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]')]
  if (buttons.length === 0) {
    return
  }
  let theme: Theme = readTheme()
  const show = () => {
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(theme === 'dark'))
    }
  }
  show()
  for (const button of buttons) {
    button.addEventListener('click', () => {
      theme = theme === 'dark' ? 'light' : 'dark'
      saveTheme(theme)
      show()
    })
  }
  onThemeChangedElsewhere((next) => {
    theme = next
    applyTheme(next)
    show()
  })
}
