import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'

/**
 * Text in the 3D world (screens, signs, plaques) is drawn with the 2D canvas API into a texture: crisp at any
 * distance the player can read it from, and far cheaper than 3D text geometry.
 */
export const FONT = {
  sans: '"Space Grotesk", system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace',
  /** Falls back to system fonts, which cover Chinese, Japanese and Korean. */
  handwriting: '"Space Grotesk", "PingFang SC", "Hiragino Sans", "Apple SD Gothic Neo", "Noto Sans CJK SC", sans-serif',
} as const

export const SCREEN_COLORS = {
  background: '#0b1520',
  backgroundLight: '#142638',
  ink: '#ffffff',
  muted: '#9fb3c6',
  cyan: '#3fe0f7',
  gold: '#ffc94a',
} as const

export interface TextureCanvas {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  texture: CanvasTexture
}

export function createTextureCanvas(width: number, height: number): TextureCanvas {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context === null) {
    throw new Error('2D canvas is unavailable')
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.minFilter = LinearMipmapLinearFilter
  texture.anisotropy = 4
  return { canvas, context, texture }
}

/** Splits text into lines no wider than `maxWidth` with the context's current font. */
export function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter((word) => word.length > 0)
    let line = ''
    for (const word of words) {
      const candidate = line.length === 0 ? word : `${line} ${word}`
      if (context.measureText(candidate).width <= maxWidth || line.length === 0) {
        line = candidate
      } else {
        lines.push(line)
        line = word
      }
    }
    lines.push(line)
  }
  return lines
}

/**
 * Draws wrapped text starting at (x, y) (the top of the first line), cutting off with "…" after `maxLines`.
 * Returns the y just below the last line drawn.
 */
export function drawWrapped(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = Number.POSITIVE_INFINITY,
): number {
  context.textBaseline = 'top'
  let lines = wrapText(context, text, maxWidth)
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    let last = lines[maxLines - 1]!
    while (last.length > 0 && context.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1)
    }
    lines[maxLines - 1] = `${last.trimEnd()}…`
  }
  lines.forEach((line, index) => context.fillText(line, x, y + index * lineHeight))
  return y + lines.length * lineHeight
}

export function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  context.beginPath()
  context.roundRect(x, y, width, height, radius)
}

/** The dark, gridded backdrop shared by the lab's screens. */
export function drawScreenBackground(context: CanvasRenderingContext2D, width: number, height: number, accent: string): void {
  const gradient = context.createLinearGradient(0, 0, width, height)
  gradient.addColorStop(0, SCREEN_COLORS.background)
  gradient.addColorStop(1, SCREEN_COLORS.backgroundLight)
  context.fillStyle = gradient
  context.fillRect(0, 0, width, height)
  context.strokeStyle = 'rgba(159, 179, 198, 0.08)'
  context.lineWidth = 1
  const grid = Math.round(width / 24)
  for (let x = grid; x < width; x += grid) {
    context.beginPath()
    context.moveTo(x + 0.5, 0)
    context.lineTo(x + 0.5, height)
    context.stroke()
  }
  for (let y = grid; y < height; y += grid) {
    context.beginPath()
    context.moveTo(0, y + 0.5)
    context.lineTo(width, y + 0.5)
    context.stroke()
  }
  context.fillStyle = accent
  context.fillRect(0, 0, Math.max(6, width * 0.008), height)
}

const imageCache = new Map<string, Promise<HTMLImageElement>>()

export function loadImage(source: string): Promise<HTMLImageElement> {
  let promise = imageCache.get(source)
  if (promise === undefined) {
    promise = new Promise((resolve, reject) => {
      const image = new Image()
      image.decoding = 'async'
      image.onload = () => resolve(image)
      // A data URL can run to megabytes, so the message names only its start.
      image.onerror = () => reject(new Error(`Could not load ${source.slice(0, 80)}`))
      image.src = source
    })
    imageCache.set(source, promise)
  }
  return promise
}

/** Loads every source, keyed by the source exactly as given; one that fails is left out (and logged). */
export async function loadImages(sources: readonly string[]): Promise<ReadonlyMap<string, HTMLImageElement>> {
  const results = await Promise.allSettled(sources.map(loadImage))
  const images = new Map<string, HTMLImageElement>()
  results.forEach((result, index) => {
    const source = sources[index]!
    if (result.status === 'fulfilled') {
      images.set(source, result.value)
    } else {
      console.warn('lab.texture.imageFailed', { reason: String(result.reason) })
    }
  })
  return images
}

/** Draws an image scaled to fit inside the box, centered. Pixel art stays sharp when `pixelated`. */
export function drawImageContained(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
  pixelated = false,
): void {
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
  const drawWidth = image.naturalWidth * scale
  const drawHeight = image.naturalHeight * scale
  const previousSmoothing = context.imageSmoothingEnabled
  context.imageSmoothingEnabled = !pixelated
  context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight)
  context.imageSmoothingEnabled = previousSmoothing
}

/** Waits (briefly) for the lab's fonts, so text drawn into textures uses them instead of a fallback. */
export async function loadLabFonts(): Promise<void> {
  const faces = ['400 32px "Space Grotesk"', '500 32px "Space Grotesk"', '700 32px "Space Grotesk"', '400 24px "JetBrains Mono"', '600 24px "JetBrains Mono"']
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 2500))
  try {
    await Promise.race([Promise.all(faces.map((face) => document.fonts.load(face))).then(() => undefined), timeout])
  } catch (error) {
    console.warn('lab.fonts.loadFailed', { error })
  }
}
