import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  addAction,
  addPage,
  canAddAction,
  canAddPage,
  canUndo,
  clearPage,
  currentPage,
  emptyNotebook,
  isLanguageNotebook,
  MAX_ACTIONS_PER_PAGE,
  MAX_PAGES,
  pageIsBlank,
  readNotebook,
  saveNotebook,
  setText,
  showsLegacyDrawing,
  turnTo,
  undo,
  visibleActions,
  type EraserStroke,
  type LanguageNotebook,
  type PenStroke,
} from '../../src/lab/notebook'

const PEN: PenStroke = { tool: 'pen', color: '#1b2a3a', points: [10, 10, 6.5, 40, 12, 6.5] }
const ERASER: EraserStroke = { tool: 'eraser', points: [20, 10, 30] }
const LEGACY_PNG = 'data:image/png;base64,iVBORw0KGgo='

/** A localStorage stand-in; `failWrites` makes every setItem throw, like a full quota. */
function stubStorage({ failWrites = false } = {}) {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failWrites) {
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      }
      values.set(key, value)
    },
    removeItem: (key: string) => values.delete(key),
  }
  vi.stubGlobal('window', { localStorage: storage })
  return values
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('notebook pages', () => {
  it('draws, erases and undoes on the current page, last action first', () => {
    let notebook = addAction(addAction(emptyNotebook(), PEN), ERASER)
    expect(visibleActions(currentPage(notebook))).toEqual([PEN, ERASER])
    notebook = undo(notebook)
    expect(visibleActions(currentPage(notebook))).toEqual([PEN])
    notebook = undo(notebook)
    expect(canUndo(notebook)).toBe(false)
    expect(undo(notebook)).toBe(notebook)
  })

  it('hides earlier strokes on "Clear page", and undoing the clear brings them back', () => {
    let notebook = addAction(addAction(emptyNotebook(), PEN), PEN)
    notebook = clearPage(notebook)
    expect(visibleActions(currentPage(notebook))).toEqual([])
    expect(pageIsBlank(currentPage(notebook))).toBe(true)
    notebook = undo(notebook)
    expect(visibleActions(currentPage(notebook))).toEqual([PEN, PEN])
  })

  it('does not add an undo step when clearing a page that is already blank', () => {
    const notebook = emptyNotebook()
    expect(clearPage(notebook)).toBe(notebook)
  })

  it('keeps each page’s strokes and text while adding pages and turning between them', () => {
    let notebook = setText(addAction(emptyNotebook(), PEN), 'こんにちは')
    notebook = addPage(notebook)
    expect(notebook.currentPage).toBe(1)
    expect(pageIsBlank(currentPage(notebook))).toBe(true)
    expect(currentPage(notebook).text).toBe('')
    notebook = addAction(notebook, ERASER)
    notebook = turnTo(notebook, 0)
    expect(visibleActions(currentPage(notebook))).toEqual([PEN])
    expect(currentPage(notebook).text).toBe('こんにちは')
    expect(turnTo(notebook, -5).currentPage).toBe(0)
    expect(turnTo(notebook, 99).currentPage).toBe(1)
    expect(visibleActions(currentPage(turnTo(notebook, 1)))).toEqual([ERASER])
  })

  it(`stops at ${MAX_PAGES} pages per language`, () => {
    let notebook = emptyNotebook()
    while (canAddPage(notebook)) {
      notebook = addPage(notebook)
    }
    expect(notebook.pages).toHaveLength(MAX_PAGES)
    expect(addPage(notebook)).toBe(notebook)
  })

  it(`refuses strokes past ${MAX_ACTIONS_PER_PAGE} on one page, but still clears it and takes strokes again after`, () => {
    const full: LanguageNotebook = { pages: [{ actions: Array.from({ length: MAX_ACTIONS_PER_PAGE }, () => PEN), text: '', legacyDrawing: null }], currentPage: 0 }
    expect(canAddAction(full)).toBe(false)
    expect(addAction(full, PEN)).toBe(full)
    const cleared = clearPage(full)
    expect(pageIsBlank(currentPage(cleared))).toBe(true)
    expect(canAddAction(cleared)).toBe(true)
    expect(visibleActions(currentPage(addAction(cleared, ERASER)))).toEqual([ERASER])
  })

  it('keeps only the latest clear undoable, so clearing again and again stays small', () => {
    let notebook = clearPage(addAction(emptyNotebook(), PEN))
    notebook = clearPage(addAction(notebook, ERASER))
    expect(currentPage(notebook).actions).toEqual([ERASER, { tool: 'clear' }])
    expect(visibleActions(currentPage(undo(notebook)))).toEqual([ERASER])
  })

  it('shows a first-version drawing until the page is cleared, and an undo of that clear brings it back', () => {
    const notebook: LanguageNotebook = { pages: [{ actions: [], text: '', legacyDrawing: LEGACY_PNG }], currentPage: 0 }
    expect(showsLegacyDrawing(currentPage(notebook))).toBe(true)
    expect(pageIsBlank(currentPage(notebook))).toBe(false)
    const cleared = clearPage(notebook)
    expect(showsLegacyDrawing(currentPage(cleared))).toBe(false)
    expect(showsLegacyDrawing(currentPage(undo(cleared)))).toBe(true)
    // A second clear drops what the first one hid, the old drawing included.
    expect(currentPage(clearPage(addAction(cleared, PEN))).legacyDrawing).toBeNull()
  })
})

describe('stored notebooks', () => {
  it('accepts well-formed notebooks and rejects damaged ones', () => {
    expect(isLanguageNotebook(addAction(emptyNotebook(), PEN))).toBe(true)
    expect(isLanguageNotebook({ pages: [], currentPage: 0 })).toBe(false)
    expect(isLanguageNotebook({ ...emptyNotebook(), currentPage: 1 })).toBe(false)
    expect(isLanguageNotebook({ pages: [{ actions: [{ tool: 'pen', color: '#000', points: [1, 2] }], text: '', legacyDrawing: null }], currentPage: 0 })).toBe(false)
    expect(isLanguageNotebook({ pages: [{ actions: [{ tool: 'marker', points: [1, 2, 3] }], text: '', legacyDrawing: null }], currentPage: 0 })).toBe(false)
    expect(isLanguageNotebook({ pages: [{ actions: [{ tool: 'eraser', points: [1, Number.NaN, 3] }], text: '', legacyDrawing: null }], currentPage: 0 })).toBe(false)
    // A zero or negative width can't be drawn (a dot's radius would be negative and throw).
    expect(isLanguageNotebook({ pages: [{ actions: [{ tool: 'pen', color: '#000', points: [1, 2, -4] }], text: '', legacyDrawing: null }], currentPage: 0 })).toBe(false)
    expect(isLanguageNotebook('not a notebook')).toBe(false)
  })

  it('moves a first-version page into the new format and removes the old entry once saved', () => {
    const values = stubStorage()
    values.set('jerry-lab:notebook:Japanese', JSON.stringify({ drawing: LEGACY_PNG, text: 'ともだち' }))
    const notebook = readNotebook('Japanese')
    expect(notebook.pages).toEqual([{ actions: [], text: 'ともだち', legacyDrawing: LEGACY_PNG }])
    expect(values.has('jerry-lab:notebook:Japanese')).toBe(false)
    expect(isLanguageNotebook(JSON.parse(values.get('jerry-lab:notebook:v2:Japanese')!))).toBe(true)
  })

  it('keeps the first-version entry when the new one cannot be saved', () => {
    const values = stubStorage({ failWrites: true })
    values.set('jerry-lab:notebook:Chinese', JSON.stringify({ drawing: LEGACY_PNG, text: '' }))
    expect(currentPage(readNotebook('Chinese')).legacyDrawing).toBe(LEGACY_PNG)
    expect(values.has('jerry-lab:notebook:Chinese')).toBe(true)
  })

  it('reads back what was saved, and reports a save the browser refused', () => {
    stubStorage()
    const notebook = addPage(addAction(emptyNotebook(), PEN))
    expect(saveNotebook('Korean', notebook)).toBe('saved')
    expect(readNotebook('Korean')).toEqual(notebook)
    stubStorage({ failWrites: true })
    expect(saveNotebook('Korean', notebook)).toBe('full')
  })

  it('starts a fresh notebook when nothing is stored or storage is unavailable', () => {
    expect(readNotebook('English')).toEqual(emptyNotebook())
    stubStorage()
    expect(readNotebook('English')).toEqual(emptyNotebook())
  })
})
