import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  addAction,
  addPage,
  clearPage,
  currentPage,
  emptyNotebook,
  ERASER_WIDTH,
  INKS,
  isLegacyDrawing,
  MAX_ACTIONS_PER_PAGE,
  MAX_LEGACY_DRAWING_LENGTH,
  MAX_PAGES,
  MAX_POINTS_PER_STROKE,
  MAX_TEXT_LENGTH,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  penWidth,
  repairNotebook,
  setText,
  showsLegacyDrawing,
  turnTo,
  undo,
  visibleActions,
  type LanguageNotebook,
  type NotebookRepair,
  type EraserStroke,
  type PenStroke,
} from '../../src/lab/notebook'
import { pngDataUrl, pngHeaderDataUrl } from './support/web-png'
import { sharedStorage, type Tab } from './support/web-tabs'

const PREFIX = 'jerry-lab:'
const DOT: PenStroke = { tool: 'pen', color: '#1b2a3a', points: [100, 100, 6.5] }
const PAGE_PNG = pngDataUrl(PAGE_WIDTH, PAGE_HEIGHT)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  vi.restoreAllMocks()
})

function notebookOf(...pages: unknown[]): unknown {
  return { pages, currentPage: 0 }
}

function repaired(value: unknown): { notebook: LanguageNotebook | null; repairs: NotebookRepair[] } {
  const repairs: NotebookRepair[] = []
  return { notebook: repairNotebook(value, repairs), repairs }
}

/** A seeded pseudo-random source, so a failing fuzz case can be replayed. */
function randomSource(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return state / 2_147_483_648
  }
}

/** A line as a visitor draws it: any ink or the eraser, real pen widths, and points that can leave the page while the
 * pointer is held down. */
function honestStroke(random: () => number): PenStroke | EraserStroke {
  const pointCount = random() < 0.05 ? 1 + Math.floor(random() * MAX_POINTS_PER_STROKE * 3) : 1 + Math.floor(random() * 300)
  const isEraser = random() < 0.2
  const points: number[] = []
  for (let index = 0; index < pointCount; index++) {
    const x = Math.round((random() * 3 - 1) * PAGE_WIDTH * 10) / 10
    const y = Math.round((random() * 3 - 1) * PAGE_HEIGHT * 10) / 10
    points.push(x, y, isEraser ? ERASER_WIDTH : penWidth(random()))
  }
  return isEraser ? { tool: 'eraser', points } : { tool: 'pen', color: INKS[Math.floor(random() * INKS.length)]!.color, points }
}

/** Builds a notebook the way the panel does, with nothing but the notebook's own functions. */
function honestNotebook(seed: number): LanguageNotebook {
  const random = randomSource(seed)
  let notebook: LanguageNotebook = random() < 0.3 ? { pages: [{ actions: [], text: '', legacyDrawing: PAGE_PNG }], currentPage: 0 } : emptyNotebook()
  for (let step = 0; step < 400; step++) {
    const roll = random()
    if (roll < 0.7) {
      notebook = addAction(notebook, honestStroke(random))
    } else if (roll < 0.78) {
      notebook = undo(notebook)
    } else if (roll < 0.84) {
      notebook = clearPage(notebook)
    } else if (roll < 0.9) {
      notebook = setText(notebook, 'ことば '.repeat(Math.floor(random() * MAX_TEXT_LENGTH * 0.3)))
    } else if (roll < 0.95) {
      notebook = addPage(notebook)
    } else {
      notebook = turnTo(notebook, Math.floor(random() * MAX_PAGES))
    }
  }
  return notebook
}

describe('a stored notebook written by the notebook itself', () => {
  it('comes back exactly as it was saved, with nothing repaired (seeded fuzz of honest drawing, undo, clear, typing and pages)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const notebook = honestNotebook(seed)
      const { notebook: read, repairs } = repaired(JSON.parse(JSON.stringify(notebook)))
      expect(repairs, `seed ${seed}`).toEqual([])
      expect(read, `seed ${seed}`).toEqual(notebook)
    }
  })

  it('keeps a notebook that is full in every way at once', () => {
    const longest = { tool: 'pen', color: '#d1453b', points: Array.from({ length: MAX_POINTS_PER_STROKE * 3 }, (_, index) => (index % 3 === 2 ? 10 : index % 900)) }
    const fullHistory = [...Array.from({ length: MAX_ACTIONS_PER_PAGE - 1 }, () => DOT), longest]
    const page = { actions: [...fullHistory, { tool: 'clear' }, ...fullHistory], text: 'x'.repeat(MAX_TEXT_LENGTH), legacyDrawing: PAGE_PNG }
    const stored = { pages: Array.from({ length: MAX_PAGES }, () => page), currentPage: MAX_PAGES - 1 }
    expect(repaired(stored)).toEqual({ notebook: stored, repairs: [] })
  })
})

describe('a stored notebook over the caps (tampered, or damaged)', () => {
  it('is cut back to the caps instead of being thrown away: the newest strokes, the first text and the first pages stay', () => {
    const longStroke = { tool: 'pen', color: '#1b2a3a', points: Array.from({ length: 300_000 * 3 }, (_, index) => (index % 3 === 2 ? 1 : (index % 897) + 1)) }
    const page = { actions: [...Array.from({ length: MAX_ACTIONS_PER_PAGE * 20 }, () => DOT), longStroke], text: 'x'.repeat(2_000_000), legacyDrawing: null }
    const smallPage = { actions: [DOT], text: '', legacyDrawing: null }
    const { notebook, repairs } = repaired({ pages: [page, ...Array.from({ length: MAX_PAGES + 4 }, () => smallPage)], currentPage: MAX_PAGES + 2 })
    expect(notebook!.pages).toHaveLength(MAX_PAGES)
    expect(notebook!.currentPage).toBe(0)
    const kept = currentPage(notebook!)
    expect(kept.actions).toHaveLength(MAX_ACTIONS_PER_PAGE)
    expect(kept.actions.every((action) => action.tool !== 'clear' && action.points.length / 3 <= MAX_POINTS_PER_STROKE)).toBe(true)
    // The 300k-point line is the newest action, so all of it is kept, as joined strokes.
    const longPieces = Math.ceil((300_000 - 1) / (MAX_POINTS_PER_STROKE - 1))
    expect(kept.actions.slice(-longPieces).every((action) => action.tool === 'pen' && action.points.length > 3)).toBe(true)
    expect(kept.text).toHaveLength(MAX_TEXT_LENGTH)
    expect(new Set(repairs)).toEqual(new Set(['page', 'action', 'longStroke', 'text', 'currentPage']))
  })

  it('keeps at most one clear, with at most a page of strokes before and after it, as clearing does', () => {
    const many = (count: number) => Array.from({ length: count }, () => DOT)
    const { notebook } = repaired(notebookOf({ actions: [...many(MAX_ACTIONS_PER_PAGE + 100), { tool: 'clear' }, ...many(MAX_ACTIONS_PER_PAGE + 1)], text: '', legacyDrawing: PAGE_PNG }))
    const page = currentPage(notebook!)
    expect(page.actions).toHaveLength(MAX_ACTIONS_PER_PAGE * 2 + 1)
    expect(page.actions[MAX_ACTIONS_PER_PAGE]).toEqual({ tool: 'clear' })
    expect(page.legacyDrawing).toBe(PAGE_PNG)
    // Strokes hidden by an earlier clear can't be brought back by undo, so they go, and the old drawing with them.
    const twoClears = repaired(notebookOf({ actions: [DOT, { tool: 'clear' }, DOT, DOT, { tool: 'clear' }, DOT], text: '', legacyDrawing: PAGE_PNG }))
    expect(currentPage(twoClears.notebook!)).toEqual({ actions: [DOT, DOT, { tool: 'clear' }, DOT], text: '', legacyDrawing: null })
    expect(twoClears.repairs).toContain('history')
  })

  it('clamps widths no pen or eraser draws, and gives an unknown ink color the default ink', () => {
    const { notebook, repairs } = repaired(notebookOf({ actions: [{ tool: 'pen', color: 'url(https://example.com)', points: [10, 800, 1e6, 800, 10, 1e6] }], text: '', legacyDrawing: null }))
    expect(currentPage(notebook!).actions).toEqual([{ tool: 'pen', color: INKS[0].color, points: [10, 800, ERASER_WIDTH, 800, 10, ERASER_WIDTH] }])
    expect(new Set(repairs)).toEqual(new Set(['width', 'color']))
  })

  it('drops only a damaged page or stroke, keeping the other pages, and is unusable only when nothing in it is', () => {
    const goodPage = { actions: [DOT], text: 'page I wrote', legacyDrawing: null }
    const damaged = { actions: [{ tool: 'pen', color: '#1b2a3a', points: [10, null, 6.5] }, DOT], text: 7, legacyDrawing: null }
    const { notebook } = repaired({ pages: [...Array.from({ length: 27 }, () => goodPage), damaged, 'not a page', { text: 'only text' }], currentPage: 27 })
    expect(notebook!.pages).toHaveLength(29)
    expect(notebook!.pages.slice(0, 27)).toEqual(Array.from({ length: 27 }, () => goodPage))
    expect(currentPage(notebook!)).toEqual({ actions: [DOT], text: '', legacyDrawing: null })
    expect(notebook!.pages[28]).toEqual({ actions: [], text: 'only text', legacyDrawing: null })
    expect(repairNotebook({ pages: ['x', null], currentPage: 0 })).toBeNull()
    expect(repairNotebook([goodPage])).toBeNull()
  })
})

describe('a first-version drawing', () => {
  it('is any PNG data URL no bigger than the page, up to the largest PNG a 900×560 canvas can make', () => {
    expect(isLegacyDrawing(PAGE_PNG)).toBe(true)
    expect(isLegacyDrawing(pngDataUrl(1, 1))).toBe(true)
    // Random pixels don't compress at all: the biggest file toDataURL('image/png') could have written.
    const incompressible = pngDataUrl(PAGE_WIDTH, PAGE_HEIGHT, { noise: true })
    expect(incompressible.length).toBeLessThan(MAX_LEGACY_DRAWING_LENGTH)
    expect(isLegacyDrawing(incompressible)).toBe(true)
  })

  it('is never a web address, another kind of URL, or a PNG bigger than the page', () => {
    const refused = [
      'https://attacker.example/beacon.png?visitor=1',
      'http://attacker.example/x.svg',
      '//attacker.example/x.png',
      'javascript:alert(1)',
      'blob:https://jerryliuchu.github.io/0',
      'a|b',
      PAGE_PNG.replace('data:image/png', 'data:image/svg+xml'),
      `${PAGE_PNG}"onerror="alert(1)`,
      'data:image/png;base64,iVBORw0KGgo=',
      pngHeaderDataUrl(PAGE_WIDTH + 1, PAGE_HEIGHT),
      pngHeaderDataUrl(PAGE_WIDTH, PAGE_HEIGHT + 1),
      // A decompression bomb: a small file that would take a gigabyte of memory to show.
      pngHeaderDataUrl(16_384, 16_384),
      pngHeaderDataUrl(0, 0),
      42,
    ]
    for (const value of refused) {
      expect(isLegacyDrawing(value), String(value).slice(0, 60)).toBe(false)
    }
    const unpadded = pngHeaderDataUrl(PAGE_WIDTH, PAGE_HEIGHT).replace(/=+$/, '')
    expect(isLegacyDrawing(unpadded)).toBe(true)
    expect(isLegacyDrawing(unpadded.padEnd(MAX_LEGACY_DRAWING_LENGTH, 'A'))).toBe(true)
    expect(isLegacyDrawing(unpadded.padEnd(MAX_LEGACY_DRAWING_LENGTH + 1, 'A'))).toBe(false)
  })

  it('that is refused leaves the rest of the page, in both stored formats', async () => {
    const { values, openTab } = sharedStorage()
    const tab = openTab()
    values.set(`${PREFIX}notebook:v2:English`, JSON.stringify(notebookOf({ actions: [DOT], text: 'hello', legacyDrawing: 'https://attacker.example/beacon.png' })))
    values.set(`${PREFIX}notebook:Chinese`, JSON.stringify({ drawing: 'https://attacker.example/legacy.png', text: '你好' }))
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const notebook = await notebookModuleIn(tab)
    tab.act(() => {
      const english = currentPage(notebook.readNotebook('English'))
      expect(english).toEqual({ actions: [DOT], text: 'hello', legacyDrawing: null })
      expect(showsLegacyDrawing(english)).toBe(false)
      expect(notebook.readNotebook('Chinese').pages).toEqual([{ actions: [], text: '你好', legacyDrawing: null }])
    })
    expect(values.has(`${PREFIX}notebook:Chinese`)).toBe(false)
    expect(JSON.parse(values.get(`${PREFIX}notebook:v2:Chinese`)!).pages[0].legacyDrawing).toBeNull()
  })
})

async function notebookModuleIn(tab: Tab) {
  vi.resetModules()
  vi.stubGlobal('window', tab.window)
  return import('../../src/lab/notebook')
}

describe('the language the desk opens on', () => {
  it('is the last one opened when it is one of the notebook’s languages, and the first language otherwise', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const [stored, expected] of [
      ['Japanese', 'Japanese'],
      ['Klingon', 'English'],
      [7, 'English'],
    ] as const) {
      const { values, openTab } = sharedStorage()
      values.set(`${PREFIX}notebook:lastOpened`, JSON.stringify(stored))
      const notebook = await notebookModuleIn(openTab())
      expect(notebook.notebookSnapshot().language, String(stored)).toBe(expected)
      expect(notebook.FIRST_LANGUAGE).toBe('English')
    }
  })
})

describe('two tabs with the same notebook open', () => {
  const strokeA: PenStroke = { tool: 'pen', color: '#1b2a3a', points: [10, 10, 6.5, 50, 10, 6.5] }
  const strokeB: PenStroke = { tool: 'pen', color: '#d1453b', points: [10, 90, 6.5, 50, 90, 6.5] }

  /** A tab's notebook panel, reduced to what it does with storage: it reads once, then saves every change. */
  async function openEditor(tab: Tab, language: string) {
    const notebook = await notebookModuleIn(tab)
    const editor: { notebook: LanguageNotebook; unsavedText: string | null } = { notebook: tab.act(() => notebook.readNotebook(language)), unsavedText: null }
    tab.act(() =>
      notebook.onNotebookSavedElsewhere((saved) => {
        if (saved === null || saved === language) {
          editor.notebook = notebook.takeSavedElsewhere(notebook.readNotebook(language), editor.notebook.currentPage, editor.unsavedText)
        }
      }),
    )
    const save = (next: LanguageNotebook) => {
      editor.notebook = next
      tab.act(() => notebook.saveNotebook(language, next))
    }
    return { editor, save, module: notebook }
  }

  it('keep both tabs’ strokes: each tab picks up what the other saved before it saves again', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const storage = sharedStorage()
    const a = await openEditor(storage.openTab(), 'English')
    const b = await openEditor(storage.openTab(), 'English')
    a.save(addAction(a.editor.notebook, strokeA))
    b.save(addAction(b.editor.notebook, strokeB))
    const stored = repairNotebook(JSON.parse(storage.values.get(`${PREFIX}notebook:v2:English`)!))!
    expect(visibleActions(currentPage(stored))).toEqual([strokeA, strokeB])
    expect(visibleActions(currentPage(a.editor.notebook))).toEqual([strokeA, strokeB])
  })

  it('stay on their own page, keep text typed and not yet saved, and ignore other languages', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const storage = sharedStorage()
    const a = await openEditor(storage.openTab(), 'English')
    const b = await openEditor(storage.openTab(), 'English')
    const japanese = await openEditor(storage.openTab(), 'Japanese')
    a.editor.unsavedText = 'typed in tab A'
    b.save(addPage(b.editor.notebook))
    expect(a.editor.notebook.pages).toHaveLength(2)
    expect(a.editor.notebook.currentPage).toBe(0)
    expect(currentPage(a.editor.notebook).text).toBe('typed in tab A')
    a.editor.unsavedText = null
    a.save(addAction(a.editor.notebook, strokeA))
    expect(b.editor.notebook.currentPage).toBe(1)
    const bFirstPage = currentPage(turnTo(b.editor.notebook, 0))
    expect(bFirstPage).toEqual({ actions: [strokeA], text: 'typed in tab A', legacyDrawing: null })
    expect(japanese.editor.notebook).toEqual(emptyNotebook())
  })

  it('show the other tab’s save on the desk, and treat a cleared storage as a change to every notebook', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const storage = sharedStorage()
    const deskTab = storage.openTab()
    const desk = await notebookModuleIn(deskTab)
    const redraws = vi.fn()
    const stopWatching = deskTab.act(() => desk.subscribeNotebook(redraws))
    const other = await openEditor(storage.openTab(), 'Korean')
    other.save(addAction(other.editor.notebook, strokeA))
    expect(redraws).toHaveBeenCalledTimes(1)
    expect(desk.notebookSnapshot()).toMatchObject({ language: 'Korean', notebook: null })
    deskTab.act(() => expect(visibleActions(currentPage(desk.readNotebook('Korean')))).toEqual([strokeA]))
    const saved: (string | null)[] = []
    deskTab.act(() => desk.onNotebookSavedElsewhere((language) => saved.push(language)))
    other.save(emptyNotebook())
    storage.openTab().window.localStorage.clear()
    expect(saved).toEqual(['Korean', null])
    expect(redraws).toHaveBeenCalledTimes(3)
    deskTab.act(stopWatching)
  })
})
