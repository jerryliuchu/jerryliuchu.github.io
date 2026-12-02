import { readStored, STORAGE_PREFIX, writeStored, type WriteResult } from '../state/persistence'

/**
 * Light or dark: one setting shared by the 3D lab and the Quick view (same origin, same localStorage), light unless the
 * visitor picks dark. The page's <html data-theme> attribute drives the CSS tokens in src/styles/app.css; the 3D lab
 * reads the same setting for its palette.
 */
export const THEMES = ['light', 'dark'] as const
export type Theme = (typeof THEMES)[number]
export const DEFAULT_THEME: Theme = 'light'

const THEME_KEY = 'theme'
/** The browser chrome color (<meta name="theme-color">) per theme; matches --color-lab-bg in app.css. */
export const THEME_CHROME_COLORS: Record<Theme, string> = { light: '#eef3f7', dark: '#0c131b' }

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value)
}

export function readTheme(): Theme {
  return readStored(THEME_KEY, DEFAULT_THEME, isTheme)
}

/** Shows `theme` on this page: the CSS tokens follow <html data-theme>, and the browser chrome follows the meta tag. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  if (theme === DEFAULT_THEME) {
    delete root.dataset.theme
  } else {
    root.dataset.theme = theme
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_CHROME_COLORS[theme])
}

/** Applies and remembers the visitor's choice. It applies even when the browser can't store it (then only this visit). */
export function saveTheme(theme: Theme): WriteResult {
  applyTheme(theme)
  const result = writeStored(THEME_KEY, theme)
  console.info('theme.changed', { theme, result })
  return result
}

/** Calls `listener` when another tab (say, the Quick view) changes the theme. Returns an unsubscribe function. */
export function onThemeChangedElsewhere(listener: (theme: Theme) => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_PREFIX + THEME_KEY) {
      listener(readTheme())
    }
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

/**
 * A tiny inline <head> script that applies the stored theme before the first paint, so a dark-mode visitor never sees
 * a flash of the light page. Built from the constants above; the Vite HTML plugin injects it into every page.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var t=JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_PREFIX + THEME_KEY)}));if(t===${JSON.stringify('dark')}){document.documentElement.setAttribute('data-theme','dark');var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',${JSON.stringify(THEME_CHROME_COLORS.dark)})}}catch(e){}})();`
