import type { Theme } from '../../theme/theme'

/**
 * The lab's colors (sRGB hex) in each theme. Light is the original bright, clean sci-fi lab: pale panels, graphite
 * trim, cyan and Berkeley-gold glow. Dark is the same lab after hours: graphite panels and floors with the same glows,
 * which read even brighter against it. Glows, brand colors and game pieces keep their color in both themes, so every
 * game reads the same way (tests/unit/palette.test.ts checks the gameplay contrasts).
 */
/** Colors that are the same in both themes: the glows, Berkeley's colors, and game pieces that must always read. */
export const SHARED_COLORS = {
  glowCyan: '#3fe0f7',
  glowGold: '#ffc94a',
  berkeleyBlue: '#003262',
  berkeleyGold: '#fdb515',
  basketball: '#ff7a1a',
} as const

export const LIGHT_PALETTE = {
  ...SHARED_COLORS,
  sky: '#dce5ed',
  panel: '#e9eef2',
  panelAlt: '#d9e1e8',
  panelDark: '#b9c4cf',
  trim: '#3a4552',
  trimDark: '#252e38',
  floor: '#7a8694',
  floorAlt: '#86919e',
  floorDark: '#4d5865',
  ceiling: '#9aa6b2',
  metal: '#a9b4bf',
  metalDark: '#6d7884',
  glass: '#bfe9f5',
  glowWhite: '#f4fbff',
  foam: '#4aa3ff',
  foamAlt: '#78bcff',
  mat: '#2f6fb3',
  courtKey: '#3d7bc0',
  courtLine: '#f0f4f7',
  climbingWall: '#5a6b7c',
  climbingWallAlt: '#677a8c',
  crashMat: '#3c84cc',
  wood: '#b08560',
  plant: '#4fa36b',
  rubber: '#2b3036',
  white: '#ffffff',
  /** Unlit paper in the Archive (the diploma, course cartridge labels). */
  paper: '#f7f3e8',
  /** Station plaques and signs printed on light cards. */
  plaqueBackground: '#f4f7fa',
  plaqueLabel: '#536273',
  plaqueTitle: '#0e1a26',
  plaqueBody: '#334455',
} as const

export type PaletteKey = keyof typeof LIGHT_PALETTE
export type Palette = Readonly<Record<PaletteKey, string>>

export const DARK_PALETTE: Palette = {
  ...SHARED_COLORS,
  sky: '#0b1118',
  panel: '#2b3440',
  panelAlt: '#252d37',
  panelDark: '#1c232b',
  trim: '#151b22',
  trimDark: '#0d1116',
  floor: '#2e3742',
  floorAlt: '#353f4b',
  floorDark: '#1f262f',
  ceiling: '#161c23',
  metal: '#56616d',
  metalDark: '#3a434d',
  glass: '#5c8ea3',
  glowWhite: '#e3f1ff',
  foam: '#3b7fd1',
  foamAlt: '#5b97dd',
  mat: '#24507f',
  courtKey: '#24476f',
  courtLine: '#d8dee4',
  climbingWall: '#2e3844',
  climbingWallAlt: '#36414e',
  crashMat: '#2a5f97',
  wood: '#7d5d43',
  plant: '#3d7f55',
  rubber: '#1a1e23',
  white: '#dfe5eb',
  paper: '#cfc7b6',
  plaqueBackground: '#1b2530',
  plaqueLabel: '#93a5b8',
  plaqueTitle: '#e6edf3',
  plaqueBody: '#c3cfdb',
}

export const PALETTES: Readonly<Record<Theme, Palette>> = { light: LIGHT_PALETTE, dark: DARK_PALETTE }

/** Sky, fog and the two lights per theme. Dark dims the lights a little as well, so lit props darken with the room. */
export interface SceneLighting {
  fogNear: number
  fogFar: number
  hemisphereSky: string
  hemisphereGround: string
  hemisphereIntensity: number
  directionalIntensity: number
}

export const SCENE_LIGHTING: Readonly<Record<Theme, SceneLighting>> = {
  light: { fogNear: 26, fogFar: 90, hemisphereSky: '#ffffff', hemisphereGround: '#93a4b5', hemisphereIntensity: 2.4, directionalIntensity: 1.5 },
  dark: { fogNear: 22, fogFar: 80, hemisphereSky: '#d6e4ff', hemisphereGround: '#1b2330', hemisphereIntensity: 2.0, directionalIntensity: 1.1 },
}
