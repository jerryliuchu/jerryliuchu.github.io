import { drawScreenBackground, drawWrapped, FONT, SCREEN_COLORS } from './canvas'
import { fitFont } from './slides'

/** A wayfinding sign: a number, a big title and a subtitle on the dark screen background. */
export function drawSign(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  { number, title, subtitle, accent }: { number: string; title: string; subtitle: string; accent: string },
): void {
  drawScreenBackground(context, width, height, accent)
  const pad = height * 0.18
  context.textBaseline = 'middle'
  context.font = `700 ${Math.round(height * 0.42)}px ${FONT.mono}`
  context.fillStyle = accent
  context.fillText(number, pad, height / 2)
  const textX = pad + height * 0.85
  fitFont(context, title, width - textX - pad, 700, Math.round(height * 0.36), Math.round(height * 0.2))
  context.fillStyle = SCREEN_COLORS.ink
  context.textBaseline = 'alphabetic'
  context.fillText(title, textX, height * 0.56)
  context.font = `500 ${Math.round(height * 0.17)}px ${FONT.mono}`
  context.fillStyle = SCREEN_COLORS.muted
  context.fillText(subtitle.toUpperCase(), textX, height * 0.82)
}

/** The card colors of a plaque, from the lab palette (light cards in the light theme, dark slate in the dark one). */
export interface PlaqueColors {
  plaqueBackground: string
  plaqueLabel: string
  plaqueTitle: string
  plaqueBody: string
}

/** A printed plaque: a label, a title, and a few lines of text (used by stations and small exhibits). */
export function drawPlaque(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  { label, title, body, accent }: { label: string; title: string; body: string; accent: string },
  colors: PlaqueColors,
): void {
  context.fillStyle = colors.plaqueBackground
  context.fillRect(0, 0, width, height)
  context.fillStyle = accent
  context.fillRect(0, 0, width, height * 0.04)
  const pad = width * 0.07
  context.textBaseline = 'top'
  context.font = `600 ${Math.round(width * 0.04)}px ${FONT.mono}`
  context.letterSpacing = '2px'
  context.fillStyle = colors.plaqueLabel
  context.fillText(label.toUpperCase(), pad, height * 0.1)
  context.letterSpacing = '0px'
  fitFont(context, title, width - pad * 2, 700, Math.round(width * 0.1), Math.round(width * 0.06))
  context.fillStyle = colors.plaqueTitle
  context.fillText(title, pad, height * 0.2)
  context.font = `400 ${Math.round(width * 0.052)}px ${FONT.sans}`
  context.fillStyle = colors.plaqueBody
  drawWrapped(context, body, pad, height * 0.42, width - pad * 2, width * 0.07, 6)
}

/** A terminal-style screen: a kicker, a title, and wrapped body text. */
export function drawTerminal(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  { kicker, title, body, accent, footer }: { kicker: string; title: string; body: string; accent: string; footer?: string },
): void {
  drawScreenBackground(context, width, height, accent)
  const pad = width * 0.06
  context.textBaseline = 'top'
  context.font = `600 ${Math.round(width * 0.028)}px ${FONT.mono}`
  context.letterSpacing = '3px'
  context.fillStyle = accent
  context.fillText(kicker.toUpperCase(), pad, height * 0.09)
  context.letterSpacing = '0px'
  fitFont(context, title, width - pad * 2, 700, Math.round(width * 0.075), Math.round(width * 0.045))
  context.fillStyle = SCREEN_COLORS.ink
  context.fillText(title, pad, height * 0.2)
  context.font = `400 ${Math.round(width * 0.036)}px ${FONT.sans}`
  context.fillStyle = 'rgba(255, 255, 255, 0.85)'
  drawWrapped(context, body, pad, height * 0.4, width - pad * 2, width * 0.05, Math.floor((height * 0.45) / (width * 0.05)))
  if (footer !== undefined) {
    context.font = `500 ${Math.round(width * 0.028)}px ${FONT.mono}`
    context.fillStyle = SCREEN_COLORS.muted
    context.textBaseline = 'bottom'
    context.fillText(footer, pad, height - height * 0.07)
  }
}
