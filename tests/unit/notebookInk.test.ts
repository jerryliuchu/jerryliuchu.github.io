import { afterEach, describe, expect, it, vi } from 'vitest'
import { addAction, clearPage, currentPage, emptyNotebook, PAGE_HEIGHT, PAGE_WIDTH, undo, visibleActions, type LanguageNotebook, type PenStroke } from '../../src/lab/notebook'
import { InkLayer } from '../../src/lab/notebookInk'
import { loadImages } from '../../src/lab/textures/canvas'

/** A 2D context that counts what is drawn: one `stroke()` per segment of a line, `clearRect` once per replay. */
function countingContext() {
  const counts = { segments: 0, dots: 0, clears: 0, pictures: 0 }
  const context = {
    save: () => undefined,
    restore: () => undefined,
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arc: () => undefined,
    fill: () => (counts.dots += 1),
    stroke: () => (counts.segments += 1),
    clearRect: () => (counts.clears += 1),
    drawImage: () => (counts.pictures += 1),
  }
  // Only the drawing calls the ink code makes are faked; style properties are plain fields on the object.
  return { context: context as unknown as CanvasRenderingContext2D, counts }
}

function line(pointCount: number, seed: number): PenStroke {
  const points = Array.from({ length: pointCount }, (_, index) => [((seed * 13 + index * 3) % 880) + 10, ((seed * 7 + index) % 540) + 10, 6.5]).flat()
  return { tool: 'pen', color: '#1b2a3a', points }
}

const shown = (notebook: LanguageNotebook) => visibleActions(currentPage(notebook))

describe('the ink layer', () => {
  it('draws only the new stroke when a page gains one, however full the page is', () => {
    let notebook = emptyNotebook()
    for (let seed = 0; seed < 480; seed++) {
      notebook = addAction(notebook, line(300, seed))
    }
    const layer = new InkLayer(1)
    const { context, counts } = countingContext()
    expect(layer.draw(context, shown(notebook), null)).toBe('replayed')
    expect(counts).toEqual({ segments: 480 * 299, dots: 0, clears: 1, pictures: 0 })
    notebook = addAction(notebook, line(300, 999))
    expect(layer.draw(context, shown(notebook), null)).toBe('added')
    expect(counts).toEqual({ segments: 481 * 299, dots: 0, clears: 1, pictures: 0 })
    expect(layer.draw(context, shown(notebook), null)).toBe('unchanged')
    expect(counts.segments).toBe(481 * 299)
  })

  it('replays the page when strokes go away or change: undo, clear, another page, another picture', () => {
    const picture = { width: PAGE_WIDTH, height: PAGE_HEIGHT } as unknown as CanvasImageSource
    let notebook = addAction(addAction(emptyNotebook(), line(4, 1)), line(4, 2))
    const layer = new InkLayer(2)
    const { context, counts } = countingContext()
    layer.draw(context, shown(notebook), null)
    notebook = undo(notebook)
    expect(layer.draw(context, shown(notebook), null)).toBe('replayed')
    notebook = clearPage(notebook)
    expect(layer.draw(context, shown(notebook), null)).toBe('replayed')
    expect(layer.draw(context, shown(notebook), picture)).toBe('replayed')
    expect(counts.clears).toBe(4)
    expect(counts.pictures).toBe(1)
    // On a cleared page, the next stroke is simply added.
    const drawnAfterClear = addAction(notebook, line(4, 3))
    expect(layer.draw(context, shown(drawnAfterClear), picture)).toBe('added')
    // Strokes read back from storage (another tab saved them) are new objects, so that page is replayed.
    const reread: LanguageNotebook = JSON.parse(JSON.stringify(drawnAfterClear))
    expect(layer.draw(context, shown(reread), picture)).toBe('replayed')
    expect(counts.clears).toBe(5)
  })

  it('takes a stroke drawn live as already shown, and replays after anything else drawn on the canvas', () => {
    const layer = new InkLayer(1)
    const { context, counts } = countingContext()
    const before = addAction(emptyNotebook(), line(10, 1))
    layer.draw(context, shown(before), null)
    // The panel draws a stroke as the pointer moves, then marks the saved page as what the canvas shows.
    layer.invalidate()
    const after = addAction(before, line(10, 2))
    layer.markShown(shown(after), null)
    expect(layer.draw(context, shown(after), null)).toBe('unchanged')
    // A stroke drawn live but then dropped (the page was full) leaves ink the page doesn't have.
    layer.invalidate()
    expect(layer.draw(context, shown(after), null)).toBe('replayed')
    expect(counts.clears).toBe(2)
  })
})

describe('loading images for a canvas panel', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('keys each image by its source exactly, a "|" in it included, and leaves out one that fails', async () => {
    class FakeImage {
      decoding = ''
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(source: string) {
        queueMicrotask(() => (source.includes('broken') ? this.onerror?.() : this.onload?.()))
      }
    }
    vi.stubGlobal('Image', FakeImage)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const images = await loadImages(['/content/a|b.png', '/content/plain.png', '/content/broken.png'])
    expect([...images.keys()]).toEqual(['/content/a|b.png', '/content/plain.png'])
    expect(warn).toHaveBeenCalledWith('lab.texture.imageFailed', { reason: 'Error: Could not load /content/broken.png' })
  })
})
