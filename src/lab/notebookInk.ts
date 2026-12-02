import { PAGE_HEIGHT, PAGE_WIDTH, type EraserStroke, type PageAction, type PenStroke } from './notebook'

/** Drawing the notebook's paper and ink, shared by the notebook panel and the 3D notebook on the desk. */

export const PAPER_COLOR = '#fbf7ee'
const RULE_COLOR = 'rgba(31, 111, 209, 0.16)'
const RULE_SPACING = 70
const RULE_MARGIN = 30
/** Eraser strokes are much wider than pen strokes, like the end of a pencil. */
export const ERASER_WIDTH = 30

/** Cream paper with faint ruled lines. `scale` maps page coordinates to the canvas's pixels. */
export function paintPaper(context: CanvasRenderingContext2D, scale: number): void {
  context.fillStyle = PAPER_COLOR
  context.fillRect(0, 0, PAGE_WIDTH * scale, PAGE_HEIGHT * scale)
  context.strokeStyle = RULE_COLOR
  context.lineWidth = 2 * scale
  for (let y = RULE_SPACING; y < PAGE_HEIGHT; y += RULE_SPACING) {
    context.beginPath()
    context.moveTo(RULE_MARGIN * scale, y * scale)
    context.lineTo((PAGE_WIDTH - RULE_MARGIN) * scale, y * scale)
    context.stroke()
  }
}

/**
 * Replays strokes onto a transparent ink layer (not onto the paper): eraser strokes remove ink with
 * `destination-out`, which would otherwise punch holes in the paper too.
 */
export function drawActions(context: CanvasRenderingContext2D, actions: readonly PageAction[], scale: number): void {
  for (const action of actions) {
    if (action.tool !== 'clear') {
      drawStrokeSegments(context, action, scale, 0)
    }
  }
}

/** Draws a stroke from point `fromPoint` onward, so a stroke in progress can be drawn one new segment at a time. */
export function drawStrokeSegments(context: CanvasRenderingContext2D, stroke: PenStroke | EraserStroke, scale: number, fromPoint: number): void {
  const points = stroke.points
  const count = points.length / 3
  context.save()
  context.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over'
  const color = stroke.tool === 'eraser' ? '#000' : stroke.color
  context.strokeStyle = color
  context.fillStyle = color
  context.lineCap = 'round'
  context.lineJoin = 'round'
  if (count === 1 && fromPoint === 0) {
    // A tap leaves a dot.
    context.beginPath()
    // Stored widths are validated positive; the clamp only keeps a damaged value from throwing mid-draw.
    context.arc(points[0]! * scale, points[1]! * scale, Math.max(0, (points[2]! * scale) / 2), 0, Math.PI * 2)
    context.fill()
  }
  for (let index = Math.max(1, fromPoint); index < count; index++) {
    const previous = (index - 1) * 3
    const current = index * 3
    context.lineWidth = ((points[previous + 2]! + points[current + 2]!) / 2) * scale
    context.beginPath()
    context.moveTo(points[previous]! * scale, points[previous + 1]! * scale)
    context.lineTo(points[current]! * scale, points[current + 1]! * scale)
    context.stroke()
  }
  context.restore()
}
