import { formatDateRange, PATENT, type ProjectEntry, type WorkEntry } from '../../content'
import { drawImageContained, drawScreenBackground, drawWrapped, FONT, roundedRect, SCREEN_COLORS } from './canvas'

/** Picks the largest font size (within limits) at which `text` fits on one line. */
export function fitFont(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  maxSize: number,
  minSize: number,
  family: string = FONT.sans,
): number {
  for (let size = maxSize; size > minSize; size -= 2) {
    context.font = `${weight} ${size}px ${family}`
    if (context.measureText(text).width <= maxWidth) {
      return size
    }
  }
  context.font = `${weight} ${minSize}px ${family}`
  return minSize
}

function kicker(context: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
  context.font = `600 21px ${FONT.mono}`
  context.letterSpacing = '3px'
  context.fillStyle = color
  context.textBaseline = 'top'
  context.fillText(text.toUpperCase(), x, y)
  context.letterSpacing = '0px'
}

function slideDots(context: CanvasRenderingContext2D, index: number, total: number, x: number, y: number, accent: string): void {
  for (let dot = 0; dot < total; dot++) {
    context.fillStyle = dot === index ? accent : 'rgba(159, 179, 198, 0.35)'
    roundedRect(context, x + dot * 26, y, dot === index ? 18 : 10, 10, 5)
    context.fill()
  }
}

function footerHint(context: CanvasRenderingContext2D, width: number, height: number): void {
  context.font = `400 18px ${FONT.mono}`
  context.fillStyle = SCREEN_COLORS.muted
  context.textAlign = 'right'
  context.textBaseline = 'bottom'
  context.fillText('◀ ▶ on the console · use the screen to read more', width - 48, height - 36)
  context.textAlign = 'left'
}

function logoTile(
  context: CanvasRenderingContext2D,
  name: string,
  logo: HTMLImageElement | undefined,
  x: number,
  y: number,
  size: number,
  accent: string,
): void {
  roundedRect(context, x, y, size, size, 22)
  context.fillStyle = logo === undefined ? accent : '#ffffff'
  context.fill()
  if (logo !== undefined) {
    drawImageContained(context, logo, x + 14, y + 14, size - 28, size - 28)
    return
  }
  context.fillStyle = SCREEN_COLORS.background
  context.font = `700 ${Math.round(size * 0.55)}px ${FONT.sans}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(name.trim().charAt(0).toUpperCase(), x + size / 2, y + size / 2 + 4)
  context.textAlign = 'left'
}

/** The "Upcoming" tag a role that hasn't started yet shows in place of its summary and bullets. */
function upcomingBadge(context: CanvasRenderingContext2D, x: number, y: number, accent: string): void {
  const label = 'UPCOMING'
  context.font = `700 26px ${FONT.mono}`
  const width = context.measureText(label).width + 44
  roundedRect(context, x, y, width, 52, 26)
  context.strokeStyle = accent
  context.lineWidth = 3
  context.stroke()
  context.fillStyle = accent
  context.textBaseline = 'middle'
  context.fillText(label, x + 22, y + 27)
  context.textBaseline = 'top'
}

export function drawWorkSlide(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  entry: WorkEntry,
  index: number,
  total: number,
  accent: string,
  logo: HTMLImageElement | undefined,
): void {
  drawScreenBackground(context, width, height, accent)
  const pad = 56
  kicker(context, `Work experience · ${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, pad, 44, accent)
  const tile = 116
  logoTile(context, entry.company, logo, pad, 96, tile, accent)
  const textX = pad + tile + 30
  const textWidth = width - textX - pad
  fitFont(context, entry.company, textWidth, 700, 60, 34)
  context.fillStyle = SCREEN_COLORS.ink
  context.textBaseline = 'top'
  context.fillText(entry.company, textX, 100)
  fitFont(context, entry.role, textWidth, 500, 30, 20)
  context.fillStyle = accent
  context.fillText(entry.role, textX, 172)
  context.font = `400 21px ${FONT.mono}`
  context.fillStyle = SCREEN_COLORS.muted
  context.fillText(`${formatDateRange(entry)}  ·  ${entry.location}  ·  ${entry.type}`, pad, 244)

  if (entry.upcoming === true) {
    upcomingBadge(context, pad, 300, accent)
  } else {
    context.font = `500 29px ${FONT.sans}`
    context.fillStyle = SCREEN_COLORS.ink
    let y = drawWrapped(context, entry.summary, pad, 292, width - pad * 2, 38, 2) + 14
    context.font = `400 22px ${FONT.sans}`
    context.fillStyle = SCREEN_COLORS.muted
    for (const bullet of entry.bullets.slice(0, 2)) {
      context.fillStyle = accent
      context.fillRect(pad, y + 11, 8, 8)
      context.fillStyle = SCREEN_COLORS.muted
      y = drawWrapped(context, bullet, pad + 24, y, width - pad * 2 - 24, 30, 2) + 10
    }
  }
  if (entry.id === PATENT.workId) {
    context.font = `600 19px ${FONT.mono}`
    context.fillStyle = SCREEN_COLORS.gold
    context.fillText('★ PATENT PENDING', pad, height - 72)
  }
  slideDots(context, index, total, pad, height - 46, accent)
  footerHint(context, width, height)
}

export function drawProjectSlide(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  entry: ProjectEntry,
  index: number,
  total: number,
  accent: string,
  image: HTMLImageElement | undefined,
): void {
  drawScreenBackground(context, width, height, accent)
  const pad = 56
  kicker(context, `Personal project · ${entry.year} · ${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, pad, 44, accent)
  const imageSize = image === undefined ? 0 : 200
  const textWidth = width - pad * 2 - (imageSize === 0 ? 0 : imageSize + 32)
  if (image !== undefined) {
    const x = width - pad - imageSize
    roundedRect(context, x, 96, imageSize, imageSize, 22)
    context.fillStyle = '#060c12'
    context.fill()
    drawImageContained(context, image, x + 18, 114, imageSize - 36, imageSize - 36, image.naturalWidth <= 128)
  }
  fitFont(context, entry.name, textWidth, 700, 62, 34)
  context.fillStyle = SCREEN_COLORS.ink
  context.textBaseline = 'top'
  context.fillText(entry.name, pad, 96)
  context.font = `500 29px ${FONT.sans}`
  context.fillStyle = accent
  let y = drawWrapped(context, entry.tagline, pad, 172, textWidth, 36, 2) + 8
  context.font = `400 21px ${FONT.mono}`
  context.fillStyle = SCREEN_COLORS.muted
  context.fillText(`${entry.role}  ·  ${entry.year}`, pad, y)
  y += 44
  context.font = `400 23px ${FONT.sans}`
  context.fillStyle = 'rgba(255, 255, 255, 0.86)'
  drawWrapped(context, entry.description, pad, Math.max(y, 310), width - pad * 2, 31, 4)

  // Tags as chips along the bottom.
  context.font = `600 18px ${FONT.mono}`
  let chipX = pad
  const chipY = height - 92
  for (const tag of entry.tags) {
    const chipWidth = context.measureText(tag).width + 28
    if (chipX + chipWidth > width - pad) {
      break
    }
    roundedRect(context, chipX, chipY, chipWidth, 34, 17)
    context.fillStyle = 'rgba(63, 224, 247, 0.14)'
    context.fill()
    context.fillStyle = accent
    context.textBaseline = 'middle'
    context.fillText(tag, chipX + 14, chipY + 18)
    chipX += chipWidth + 10
  }
  context.textBaseline = 'top'
  slideDots(context, index, total, pad, height - 46, accent)
  footerHint(context, width, height)
}
