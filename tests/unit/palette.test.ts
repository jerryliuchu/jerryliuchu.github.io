import { describe, expect, it } from 'vitest'
import { ROUTES } from '../../src/lab/hobbies/climbing'
import { DARK_PALETTE, LIGHT_PALETTE, PALETTES, type Palette } from '../../src/lab/world/palette'

/** WCAG relative luminance of an sRGB hex color. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
  const [r, g, b] = channels.map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (lighter + 0.05) / (darker + 0.05)
}

/** What a player has to tell apart in the games, as [what, against] color pairs from a palette. */
function gameplayPairs(palette: Palette): [string, string, string][] {
  return [
    ...Object.entries(ROUTES).map(([route, spec]): [string, string, string] => [`${route} climbing holds against the wall`, spec.color, palette.climbingWall]),
    ['the basketball against the floor', palette.basketball, palette.floor],
    ['the basketball against the court key', palette.basketball, palette.courtKey],
    ['court lines against the court key', palette.courtLine, palette.courtKey],
    ['course pads and lap rings against the floor', palette.glowCyan, palette.floor],
    ['finish pads against the floor', palette.glowGold, palette.floor],
  ]
}

/** Contrast that keeps a game cue easy to see; the dark theme must meet it, and never be harder to read than light. */
const MIN_DARK_THEME_CONTRAST = 3

describe('lab palettes', () => {
  it('give every color a value in both themes', () => {
    expect(Object.keys(DARK_PALETTE).sort()).toEqual(Object.keys(LIGHT_PALETTE).sort())
    for (const palette of Object.values(PALETTES)) {
      for (const color of Object.values(palette)) {
        expect(color).toMatch(/^#[0-9a-f]{6}$/)
      }
    }
  })

  it.each(gameplayPairs(DARK_PALETTE).map(([what], index) => [what, index] as const))('keeps %s easy to see in the dark theme', (_what, index) => {
    const [, darkCue, darkBackground] = gameplayPairs(DARK_PALETTE)[index]!
    const [, lightCue, lightBackground] = gameplayPairs(LIGHT_PALETTE)[index]!
    const dark = contrast(darkCue, darkBackground)
    expect(dark).toBeGreaterThanOrEqual(MIN_DARK_THEME_CONTRAST)
    expect(dark).toBeGreaterThanOrEqual(contrast(lightCue, lightBackground))
  })

  it('makes the dark theme darker where it matters: walls, floors and the sky', () => {
    for (const key of ['sky', 'panel', 'panelAlt', 'floor', 'ceiling'] as const) {
      expect(luminance(DARK_PALETTE[key]), key).toBeLessThan(luminance(LIGHT_PALETTE[key]))
    }
  })
})
