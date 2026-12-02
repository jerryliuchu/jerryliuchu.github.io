import { HOBBIES } from '../content'
import { NOTEBOOK_KEY_PREFIX } from '../state/gameStore'
import { readStored, removeStored, writeStored, type WriteResult } from '../state/persistence'

/**
 * The language notebook: a stack of pages per language that visitors handwrite on (mouse, finger or stylus) or type
 * on, kept in their browser. Drawings are stored as strokes rather than pictures, which keeps pages small and makes
 * undo and the eraser simple: undo drops the last action, and the eraser is a stroke that removes ink.
 */

/** Page coordinates: every stroke is stored in this 900×560 space, whatever size the page is shown at. */
export const PAGE_WIDTH = 900
export const PAGE_HEIGHT = 560
export const MAX_PAGES = 30
export const MAX_ACTIONS_PER_PAGE = 500

/** `points` is a flat list of x, y, width triples in page coordinates. */
export interface PenStroke {
  tool: 'pen'
  color: string
  points: number[]
}
export interface EraserStroke {
  tool: 'eraser'
  points: number[]
}
/** "Clear page" is an action too, so it can be undone. */
export interface ClearAction {
  tool: 'clear'
}
export type PageAction = PenStroke | EraserStroke | ClearAction

export interface NotebookPage {
  actions: PageAction[]
  text: string
  /** A drawing saved by the first version of the notebook (a PNG of the whole page), shown under the strokes. */
  legacyDrawing: string | null
}

export interface LanguageNotebook {
  pages: NotebookPage[]
  currentPage: number
}

export interface StarterWord {
  word: string
  reading: string
  meaning: string
}

/** A few everyday words per language, to give visitors something to copy. Keyed by HOBBIES.languages names. */
export const STARTER_WORDS: Record<string, StarterWord[]> = {
  English: [
    { word: 'hello', reading: '', meaning: '' },
    { word: 'thank you', reading: '', meaning: '' },
    { word: 'good morning', reading: '', meaning: '' },
    { word: 'friend', reading: '', meaning: '' },
  ],
  Chinese: [
    { word: '你好', reading: 'nǐ hǎo', meaning: 'hello' },
    { word: '谢谢', reading: 'xièxie', meaning: 'thank you' },
    { word: '早上好', reading: 'zǎoshang hǎo', meaning: 'good morning' },
    { word: '朋友', reading: 'péngyou', meaning: 'friend' },
  ],
  Japanese: [
    { word: 'こんにちは', reading: 'konnichiwa', meaning: 'hello' },
    { word: 'ありがとう', reading: 'arigatō', meaning: 'thank you' },
    { word: 'おはよう', reading: 'ohayō', meaning: 'good morning' },
    { word: '友達', reading: 'tomodachi', meaning: 'friend' },
  ],
  Korean: [
    { word: '안녕하세요', reading: 'annyeonghaseyo', meaning: 'hello' },
    { word: '감사합니다', reading: 'gamsahamnida', meaning: 'thank you' },
    { word: '좋은 아침', reading: 'joeun achim', meaning: 'good morning' },
    { word: '친구', reading: 'chingu', meaning: 'friend' },
  ],
}

/** BCP 47 tags, so typed text gets the right fonts and input methods. */
export const LANGUAGE_TAGS: Record<string, string> = { English: 'en', Chinese: 'zh', Japanese: 'ja', Korean: 'ko' }

// ── Pages and actions (pure) ────────────────────────────────────────────────────────────────────────────────────

export function emptyPage(): NotebookPage {
  return { actions: [], text: '', legacyDrawing: null }
}

export function emptyNotebook(): LanguageNotebook {
  return { pages: [emptyPage()], currentPage: 0 }
}

export function currentPage(notebook: LanguageNotebook): NotebookPage {
  return notebook.pages[notebook.currentPage] ?? emptyPage()
}

function withCurrentPage(notebook: LanguageNotebook, page: NotebookPage): LanguageNotebook {
  return { ...notebook, pages: notebook.pages.map((existing, index) => (index === notebook.currentPage ? page : existing)) }
}

/** The actions still showing: everything after the most recent "Clear page". */
export function visibleActions(page: NotebookPage): PageAction[] {
  return actionsAfterLastClear(page.actions)
}

export function actionsAfterLastClear(actions: PageAction[]): PageAction[] {
  const lastClear = actions.map((action) => action.tool).lastIndexOf('clear')
  return lastClear === -1 ? actions : actions.slice(lastClear + 1)
}

/** The first version's saved picture shows until the page is cleared. */
export function showsLegacyDrawing(page: NotebookPage): boolean {
  return page.legacyDrawing !== null && !page.actions.some((action) => action.tool === 'clear')
}

export function pageIsBlank(page: NotebookPage): boolean {
  return visibleActions(page).length === 0 && !showsLegacyDrawing(page)
}

/** The cap counts what's showing, so a full page can always be cleared and drawn on again. */
export function canAddAction(notebook: LanguageNotebook): boolean {
  return visibleActions(currentPage(notebook)).length < MAX_ACTIONS_PER_PAGE
}

/** Adds a pen or eraser stroke to the current page; a full page is returned unchanged (check `canAddAction` first). */
export function addAction(notebook: LanguageNotebook, action: PenStroke | EraserStroke): LanguageNotebook {
  const page = currentPage(notebook)
  if (!canAddAction(notebook)) {
    return notebook
  }
  return withCurrentPage(notebook, { ...page, actions: [...page.actions, action] })
}

/**
 * "Clear page", as an action that one Undo brings back. Only the latest clear can be undone: strokes hidden by an
 * earlier clear are dropped here, which keeps a page's stored history bounded however often it is cleared.
 * Clearing a blank page would only add an undo step that does nothing, so it is skipped.
 */
export function clearPage(notebook: LanguageNotebook): LanguageNotebook {
  const page = currentPage(notebook)
  if (pageIsBlank(page)) {
    return notebook
  }
  const previousClear = page.actions.map((action) => action.tool).lastIndexOf('clear')
  if (previousClear === -1) {
    return withCurrentPage(notebook, { ...page, actions: [...page.actions, { tool: 'clear' }] })
  }
  // A first-version drawing was hidden by that earlier clear, so it goes with the history before it.
  return withCurrentPage(notebook, { ...page, actions: [...page.actions.slice(previousClear + 1), { tool: 'clear' }], legacyDrawing: null })
}

export function canUndo(notebook: LanguageNotebook): boolean {
  return currentPage(notebook).actions.length > 0
}

/** Removes the current page's last action: a stroke disappears, an erase comes back, a clear brings the page back. */
export function undo(notebook: LanguageNotebook): LanguageNotebook {
  const page = currentPage(notebook)
  return canUndo(notebook) ? withCurrentPage(notebook, { ...page, actions: page.actions.slice(0, -1) }) : notebook
}

export function setText(notebook: LanguageNotebook, text: string): LanguageNotebook {
  return withCurrentPage(notebook, { ...currentPage(notebook), text })
}

export function canAddPage(notebook: LanguageNotebook): boolean {
  return notebook.pages.length < MAX_PAGES
}

/** Starts a fresh page after the last one and turns to it. */
export function addPage(notebook: LanguageNotebook): LanguageNotebook {
  if (!canAddPage(notebook)) {
    return notebook
  }
  return { pages: [...notebook.pages, emptyPage()], currentPage: notebook.pages.length }
}

export function turnTo(notebook: LanguageNotebook, pageIndex: number): LanguageNotebook {
  const clamped = Math.max(0, Math.min(notebook.pages.length - 1, Math.round(pageIndex)))
  return clamped === notebook.currentPage ? notebook : { ...notebook, currentPage: clamped }
}

// ── Validation and the first version's format ───────────────────────────────────────────────────────────────────

/** x, y, width triples: finite coordinates and a positive width (a zero or negative one can't be drawn). */
function isPoints(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length >= 3 &&
    value.length % 3 === 0 &&
    value.every((item, index) => typeof item === 'number' && Number.isFinite(item) && (index % 3 !== 2 || item > 0))
  )
}

function isPageAction(value: unknown): value is PageAction {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const action = value as Record<string, unknown>
  switch (action.tool) {
    case 'pen':
      return typeof action.color === 'string' && isPoints(action.points)
    case 'eraser':
      return isPoints(action.points)
    case 'clear':
      return true
    default:
      return false
  }
}

function isNotebookPage(value: unknown): value is NotebookPage {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const page = value as Record<string, unknown>
  return (
    Array.isArray(page.actions) &&
    page.actions.every(isPageAction) &&
    typeof page.text === 'string' &&
    (page.legacyDrawing === null || typeof page.legacyDrawing === 'string')
  )
}

export function isLanguageNotebook(value: unknown): value is LanguageNotebook {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const notebook = value as Record<string, unknown>
  return (
    Array.isArray(notebook.pages) &&
    notebook.pages.length > 0 &&
    notebook.pages.length <= MAX_PAGES &&
    notebook.pages.every(isNotebookPage) &&
    Number.isInteger(notebook.currentPage) &&
    (notebook.currentPage as number) >= 0 &&
    (notebook.currentPage as number) < notebook.pages.length
  )
}

/** The first version stored one page per language: a PNG of the whole page and the typed text. */
export interface LegacyNotebookPage {
  drawing: string | null
  text: string
}

export function isLegacyNotebookPage(value: unknown): value is LegacyNotebookPage {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const page = value as Record<string, unknown>
  return (page.drawing === null || typeof page.drawing === 'string') && typeof page.text === 'string'
}

export function fromLegacyPage(legacy: LegacyNotebookPage): LanguageNotebook {
  return { pages: [{ actions: [], text: legacy.text, legacyDrawing: legacy.drawing }], currentPage: 0 }
}

// ── Storage ─────────────────────────────────────────────────────────────────────────────────────────────────────

const notebookKey = (language: string) => `${NOTEBOOK_KEY_PREFIX}v2:${language}`
const legacyKey = (language: string) => `${NOTEBOOK_KEY_PREFIX}${language}`
const LAST_OPENED_KEY = `${NOTEBOOK_KEY_PREFIX}lastOpened`

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

/** Reads a language's notebook, moving a first-version page into it the first time. */
export function readNotebook(language: string): LanguageNotebook {
  const stored = readStored<LanguageNotebook | null>(notebookKey(language), null, (value): value is LanguageNotebook | null => isLanguageNotebook(value))
  if (stored !== null) {
    return stored
  }
  const legacy = readStored<LegacyNotebookPage | null>(legacyKey(language), null, (value): value is LegacyNotebookPage | null => isLegacyNotebookPage(value))
  if (legacy === null) {
    return emptyNotebook()
  }
  const migrated = fromLegacyPage(legacy)
  // The old entry goes only once the new one is safely written, so a full storage never loses the drawing.
  if (writeStored(notebookKey(language), migrated) === 'saved') {
    removeStored(legacyKey(language))
    console.info('lab.notebook.migrated', { language, hadDrawing: legacy.drawing !== null, textLength: legacy.text.length })
  } else {
    console.warn('lab.notebook.migrationDeferred', { language })
  }
  return migrated
}

type Listener = () => void
const listeners = new Set<Listener>()

export interface NotebookSnapshot {
  version: number
  /** The language whose notebook was last saved (drawn or typed in, or turned to). The desk shows its open page. */
  language: string
  /** That notebook as saved, so the desk doesn't re-read storage; null until something is saved this visit. */
  notebook: LanguageNotebook | null
}

/** The last-opened language as it is in storage, so it's rewritten only when it changes (and after a failed write). */
let storedLastOpened = readStored<string | null>(LAST_OPENED_KEY, null, (value): value is string | null => isString(value))

/** React's useSyncExternalStore needs the same object back until something changes, so it is replaced only on save. */
let snapshot: NotebookSnapshot = { version: 0, language: storedLastOpened ?? HOBBIES.languages[0]?.name ?? 'English', notebook: null }

/** Saves a language's notebook and tells the desk. The result says whether the browser kept it. */
export function saveNotebook(language: string, notebook: LanguageNotebook): WriteResult {
  const result = writeStored(notebookKey(language), notebook)
  if (result === 'saved' && language !== storedLastOpened && writeStored(LAST_OPENED_KEY, language) === 'saved') {
    storedLastOpened = language
  }
  snapshot = { version: snapshot.version + 1, language, notebook }
  for (const listener of listeners) {
    listener()
  }
  return result
}

let toldStorageUnavailable = false

/** True only the first time this visit, so a visitor whose browser blocks storage is told once, not on every stroke. */
export function isFirstStorageUnavailableNotice(): boolean {
  if (toldStorageUnavailable) {
    return false
  }
  toldStorageUnavailable = true
  return true
}

export function subscribeNotebook(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function notebookSnapshot(): NotebookSnapshot {
  return snapshot
}
