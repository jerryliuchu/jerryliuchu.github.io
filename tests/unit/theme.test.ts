import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_THEME, isTheme, readTheme, THEME_BOOT_SCRIPT, THEME_CHROME_COLORS } from '../../src/theme/theme'

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubStoredTheme(raw: string | null) {
  vi.stubGlobal('window', { localStorage: { getItem: (key: string) => (key === 'jerry-lab:theme' ? raw : null) } })
}

describe('the theme setting', () => {
  it('is light unless the visitor stored a valid choice', () => {
    expect(DEFAULT_THEME).toBe('light')
    expect(readTheme()).toBe('light')
    stubStoredTheme(JSON.stringify('dark'))
    expect(readTheme()).toBe('dark')
    stubStoredTheme(JSON.stringify('sepia'))
    expect(readTheme()).toBe('light')
    stubStoredTheme('not json')
    expect(readTheme()).toBe('light')
    expect(isTheme('dark')).toBe(true)
    expect(isTheme(1)).toBe(false)
  })

  it('applies a stored dark theme before the first paint, from the same key and colors', () => {
    const root = { attributes: new Map<string, string>(), setAttribute(name: string, value: string) { this.attributes.set(name, value) } }
    const meta = { content: '', setAttribute(_name: string, value: string) { this.content = value } }
    const run = (stored: string | null) => {
      root.attributes.clear()
      meta.content = THEME_CHROME_COLORS.light
      const localStorage = { getItem: (key: string) => (key === 'jerry-lab:theme' ? stored : null) }
      const document = { documentElement: root, querySelector: () => meta }
      new Function('localStorage', 'document', THEME_BOOT_SCRIPT)(localStorage, document)
    }
    run(JSON.stringify('dark'))
    expect(root.attributes.get('data-theme')).toBe('dark')
    expect(meta.content).toBe(THEME_CHROME_COLORS.dark)
    run(JSON.stringify('light'))
    expect(root.attributes.has('data-theme')).toBe(false)
    run('{broken')
    expect(root.attributes.has('data-theme')).toBe(false)
  })
})
