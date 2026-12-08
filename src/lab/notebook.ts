import { HOBBIES } from '../content'
import { NOTEBOOK_KEY_PREFIX } from '../state/gameStore'
import { readStored, removeStored, STORAGE_PREFIX, writeStored, type WriteResult } from '../state/persistence'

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
/** A longer line is stored as several strokes that join end to end, so no single stroke is slow to replay. */
export const MAX_POINTS_PER_STROKE = 2000
/**
 * Far more than anyone types on one page, while every page of every language filled to it (1.2 million characters,
 * 2.4 MB) still fits in the 5 MB a browser keeps per site.
 */
export const MAX_TEXT_LENGTH = 10_000

/** The pen colors; a stroke read back with any other color is drawn in the first. */
export const INKS = [
  { name: 'Ink', color: '#1b2a3a' },
  { name: 'Blue', color: '#1f6fd1' },
  { name: 'Red', color: '#d1453b' },
] as const
/** Pen strokes are as wide as the pen presses (mouse and touch draw at half pressure). */
export const PEN_WIDTH = { min: 3, max: 10 } as const
/** Eraser strokes are much wider than pen strokes, like the end of a pencil. */
export const ERASER_WIDTH = 30
const MAX_STROKE_WIDTH = Math.max(PEN_WIDTH.max, ERASER_WIDTH)

/** The width a pen stroke draws at for a pointer pressure between 0 and 1. */
export function penWidth(pressure: number): number {
  const clamped = Math.max(0, Math.min(1, pressure))
  return Math.round((PEN_WIDTH.min + clamped * (PEN_WIDTH.max - PEN_WIDTH.min)) * 10) / 10
}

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

/**
 * Adds a pen or eraser stroke to the current page, split into strokes of at most MAX_POINTS_PER_STROKE points. A stroke
 * that doesn't fit on the page is not added: the notebook comes back unchanged. The cap counts what's showing, so a full
 * page can always be cleared and drawn on again.
 */
export function addAction(notebook: LanguageNotebook, action: PenStroke | EraserStroke): LanguageNotebook {
  const page = currentPage(notebook)
  const pieces = splitStroke(action)
  if (visibleActions(page).length + pieces.length > MAX_ACTIONS_PER_PAGE) {
    return notebook
  }
  return withCurrentPage(notebook, { ...page, actions: [...page.actions, ...pieces] })
}

/** Cuts a long stroke into strokes that share their end points, so together they draw the same line. */
export function splitStroke<Stroke extends PenStroke | EraserStroke>(stroke: Stroke): Stroke[] {
  const pointCount = stroke.points.length / 3
  if (pointCount <= MAX_POINTS_PER_STROKE) {
    return [stroke]
  }
  const pieces: Stroke[] = []
  for (let first = 0; first < pointCount - 1; first += MAX_POINTS_PER_STROKE - 1) {
    const last = Math.min(pointCount, first + MAX_POINTS_PER_STROKE)
    pieces.push({ ...stroke, points: stroke.points.slice(first * 3, last * 3) })
  }
  return pieces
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
  return withCurrentPage(notebook, { ...currentPage(notebook), text: limitText(text) })
}

/**
 * What an open notebook shows once another tab has saved the same one: the saved pages, still on this tab's page, with
 * text typed here and not saved yet put back on that page (null when there is none).
 */
export function takeSavedElsewhere(saved: LanguageNotebook, openPage: number, unsavedText: string | null): LanguageNotebook {
  const onOpenPage = turnTo(saved, openPage)
  return unsavedText === null ? onOpenPage : setText(onOpenPage, unsavedText)
}

/** Cuts text to MAX_TEXT_LENGTH without leaving half of a character that takes two code units (an emoji, say). */
export function limitText(text: string): string {
  if (text.length <= MAX_TEXT_LENGTH) {
    return text
  }
  const cut = text.slice(0, MAX_TEXT_LENGTH)
  const lastCode = cut.charCodeAt(cut.length - 1)
  const endsInsideAPair = lastCode >= 0xd800 && lastCode <= 0xdbff
  return endsInsideAPair ? cut.slice(0, -1) : cut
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

// ── Reading stored notebooks, and the first version's format ────────────────────────────────────────────────────

/**
 * Stored notebooks are repaired rather than rejected: a damaged stroke or page is dropped, anything over a cap is cut
 * back to it, and the rest of the notebook is kept. Everything this version writes comes back unchanged.
 */
export type NotebookRepair = 'page' | 'action' | 'longStroke' | 'width' | 'color' | 'text' | 'drawing' | 'history' | 'currentPage'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Repairs a stored notebook; null when nothing in it can be used. `repairs` collects what had to change. */
export function repairNotebook(value: unknown, repairs: NotebookRepair[] = []): LanguageNotebook | null {
  if (!isRecord(value) || !Array.isArray(value.pages)) {
    return null
  }
  if (value.pages.length > MAX_PAGES) {
    repairs.push('page')
  }
  const pages = value.pages.slice(0, MAX_PAGES).flatMap((page) => repairPage(page, repairs) ?? [])
  if (pages.length === 0) {
    return null
  }
  const storedPage = value.currentPage
  if (typeof storedPage === 'number' && Number.isInteger(storedPage) && storedPage >= 0 && storedPage < pages.length) {
    return { pages, currentPage: storedPage }
  }
  repairs.push('currentPage')
  return { pages, currentPage: 0 }
}

function repairPage(value: unknown, repairs: NotebookRepair[]): NotebookPage | null {
  if (!isRecord(value)) {
    repairs.push('page')
    return null
  }
  if (!Array.isArray(value.actions)) {
    repairs.push('action')
  }
  const storedActions: unknown[] = Array.isArray(value.actions) ? value.actions : []
  const { actions, droppedEarlierClear } = limitHistory(storedActions.flatMap((action) => repairAction(action, repairs)), repairs)
  const text = limitText(typeof value.text === 'string' ? value.text : '')
  if (text !== value.text) {
    repairs.push('text')
  }
  // clearPage drops a first-version drawing together with the strokes an earlier clear hid.
  const storedDrawing = value.legacyDrawing
  const legacyDrawing = isLegacyDrawing(storedDrawing) && !droppedEarlierClear ? storedDrawing : null
  if (legacyDrawing !== storedDrawing) {
    repairs.push('drawing')
  }
  return { actions, text, legacyDrawing }
}

/** A damaged stroke comes back as no strokes, and one over MAX_POINTS_PER_STROKE as several. */
function repairAction(value: unknown, repairs: NotebookRepair[]): PageAction[] {
  if (isRecord(value) && value.tool === 'clear') {
    return [{ tool: 'clear' }]
  }
  const points = isRecord(value) ? repairPoints(value.points, repairs) : null
  if (!isRecord(value) || points === null || (value.tool !== 'pen' && value.tool !== 'eraser')) {
    repairs.push('action')
    return []
  }
  const stroke: PenStroke | EraserStroke = value.tool === 'pen' ? { tool: 'pen', color: repairColor(value.color, repairs), points } : { tool: 'eraser', points }
  const pieces = splitStroke(stroke)
  if (pieces.length > 1) {
    repairs.push('longStroke')
  }
  return pieces
}

/** x, y, width triples with finite numbers and a positive width (a zero or negative one can't be drawn). */
function repairPoints(value: unknown, repairs: NotebookRepair[]): number[] | null {
  if (!Array.isArray(value) || value.length < 3 || value.length % 3 !== 0) {
    return null
  }
  const points: number[] = []
  let clampedAWidth = false
  for (const [index, item] of value.entries()) {
    const isWidth = index % 3 === 2
    if (typeof item !== 'number' || !Number.isFinite(item) || (isWidth && item <= 0)) {
      return null
    }
    clampedAWidth ||= isWidth && item > MAX_STROKE_WIDTH
    points.push(isWidth ? Math.min(item, MAX_STROKE_WIDTH) : item)
  }
  if (clampedAWidth) {
    repairs.push('width')
  }
  return points
}

function repairColor(value: unknown, repairs: NotebookRepair[]): string {
  if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) {
    return value
  }
  repairs.push('color')
  return INKS[0].color
}

/**
 * The shape `clearPage` keeps: at most MAX_ACTIONS_PER_PAGE showing, and behind them at most one clear with at most
 * MAX_ACTIONS_PER_PAGE strokes that its undo brings back. Over a cap, the oldest strokes go.
 */
function limitHistory(actions: PageAction[], repairs: NotebookRepair[]): { actions: PageAction[]; droppedEarlierClear: boolean } {
  const showing = actionsAfterLastClear(actions)
  if (showing.length === actions.length) {
    return { actions: keepNewest(showing, repairs), droppedEarlierClear: false }
  }
  const beforeLastClear = actions.slice(0, actions.length - showing.length - 1)
  const hidden = actionsAfterLastClear(beforeLastClear)
  const droppedEarlierClear = hidden.length !== beforeLastClear.length
  if (droppedEarlierClear) {
    repairs.push('history')
  }
  return { actions: [...keepNewest(hidden, repairs), { tool: 'clear' }, ...keepNewest(showing, repairs)], droppedEarlierClear }
}

function keepNewest(actions: PageAction[], repairs: NotebookRepair[]): PageAction[] {
  if (actions.length <= MAX_ACTIONS_PER_PAGE) {
    return actions
  }
  repairs.push('action')
  return actions.slice(-MAX_ACTIONS_PER_PAGE)
}

const LEGACY_DRAWING_PREFIX = 'data:image/png;base64,'
/**
 * The first version saved its 900×560 page with canvas.toDataURL('image/png'). Even pixels that don't compress at all
 * make that PNG barely bigger than its raw rows (4 bytes a pixel, plus a filter byte a row); a quarter more than that,
 * in base64, is room to spare.
 */
export const MAX_LEGACY_DRAWING_LENGTH = LEGACY_DRAWING_PREFIX.length + Math.ceil((PAGE_HEIGHT * (1 + PAGE_WIDTH * 4) * 1.25) / 3) * 4

/**
 * Only a PNG data URL the size of the first version's page: the drawing becomes an image's src, so anything else (a
 * web address, say) would be fetched, and an image from another site would stop the desk's notebook from updating.
 */
export function isLegacyDrawing(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= MAX_LEGACY_DRAWING_LENGTH &&
    value.startsWith(LEGACY_DRAWING_PREFIX) &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value.slice(LEGACY_DRAWING_PREFIX.length)) &&
    fitsThePage(pngSize(value.slice(LEGACY_DRAWING_PREFIX.length)))
  )
}

function fitsThePage(size: { width: number; height: number } | null): boolean {
  return size !== null && size.width > 0 && size.height > 0 && size.width <= PAGE_WIDTH && size.height <= PAGE_HEIGHT
}

const PNG_SIGNATURE = '\x89PNG\r\n\x1a\n'

/** Base64 characters that hold a PNG's first 24 bytes: the signature, then IHDR's length, type, width and height. */
const PNG_HEADER_BASE64_LENGTH = 32

/** A PNG's pixel size, read from its header. */
function pngSize(base64: string): { width: number; height: number } | null {
  if (base64.length < PNG_HEADER_BASE64_LENGTH) {
    return null
  }
  const header = atob(base64.slice(0, PNG_HEADER_BASE64_LENGTH))
  if (!header.startsWith(PNG_SIGNATURE) || header.slice(12, 16) !== 'IHDR') {
    return null
  }
  const byteAt = (offset: number) => header.charCodeAt(offset)
  const uint32At = (offset: number) => ((byteAt(offset) * 256 + byteAt(offset + 1)) * 256 + byteAt(offset + 2)) * 256 + byteAt(offset + 3)
  return { width: uint32At(16), height: uint32At(20) }
}

/** The first version stored one page per language: a PNG of the whole page and the typed text. */
export interface LegacyNotebookPage {
  drawing: string | null
  text: string
}

/** Reads a first-version page, keeping its text even when its drawing can't be used. */
export function repairLegacyPage(value: unknown): LegacyNotebookPage | null {
  if (!isRecord(value) || typeof value.text !== 'string') {
    return null
  }
  return { drawing: isLegacyDrawing(value.drawing) ? value.drawing : null, text: limitText(value.text) }
}

export function fromLegacyPage(legacy: LegacyNotebookPage): LanguageNotebook {
  return { pages: [{ actions: [], text: legacy.text, legacyDrawing: legacy.drawing }], currentPage: 0 }
}

// ── Storage ─────────────────────────────────────────────────────────────────────────────────────────────────────

const notebookKey = (language: string) => `${NOTEBOOK_KEY_PREFIX}v2:${language}`
const legacyKey = (language: string) => `${NOTEBOOK_KEY_PREFIX}${language}`
const LAST_OPENED_KEY = `${NOTEBOOK_KEY_PREFIX}lastOpened`

/** The language whose tab the notebook opens on. */
export const FIRST_LANGUAGE = HOBBIES.languages[0]?.name ?? 'English'

/** A language the notebook has a tab for: one the visitor can open, and fix if something is wrong with its pages. */
export function isNotebookLanguage(value: unknown): value is string {
  return typeof value === 'string' && HOBBIES.languages.some((language) => language.name === value)
}

/** Whatever JSON is stored under `key` (null when there's none), for the repair functions above to read. */
function readStoredJson(key: string): unknown {
  return readStored<unknown>(key, null, (value): value is unknown => value !== undefined)
}

/** Reads a language's notebook, moving a first-version page into it the first time. */
export function readNotebook(language: string): LanguageNotebook {
  const stored = readStoredJson(notebookKey(language))
  if (stored !== null) {
    const repairs: NotebookRepair[] = []
    const notebook = repairNotebook(stored, repairs)
    if (repairs.length > 0 || notebook === null) {
      console.warn('lab.notebook.repaired', { language, repairs: countRepairs(repairs), usable: notebook !== null })
    }
    if (notebook !== null) {
      return notebook
    }
  }
  const legacy = repairLegacyPage(readStoredJson(legacyKey(language)))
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

function countRepairs(repairs: readonly NotebookRepair[]): Partial<Record<NotebookRepair, number>> {
  const counts: Partial<Record<NotebookRepair, number>> = {}
  for (const repair of repairs) {
    counts[repair] = (counts[repair] ?? 0) + 1
  }
  return counts
}

/**
 * Calls `listener` when another tab of the site saves a notebook, with its language (or null when that tab cleared all
 * of the site's storage). Returns an unsubscribe function.
 */
export function onNotebookSavedElsewhere(listener: (language: string | null) => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null) {
      listener(null)
      return
    }
    const saved = HOBBIES.languages.find((language) => STORAGE_PREFIX + notebookKey(language.name) === event.key)
    if (saved !== undefined) {
      listener(saved.name)
    }
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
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

function readLastOpened(): string | null {
  return readStored<string | null>(LAST_OPENED_KEY, null, (value): value is string | null => isNotebookLanguage(value))
}

/** The last-opened language as it is in storage, so it's rewritten only when it changes (and after a failed write). */
let storedLastOpened = readLastOpened()

/** React's useSyncExternalStore needs the same object back until something changes, so it is replaced only on save. */
let snapshot: NotebookSnapshot = { version: 0, language: storedLastOpened ?? FIRST_LANGUAGE, notebook: null }

function publish(language: string, notebook: LanguageNotebook | null): void {
  snapshot = { version: snapshot.version + 1, language, notebook }
  for (const listener of listeners) {
    listener()
  }
}

/** Saves a language's notebook and tells the desk. The result says whether the browser kept it. */
export function saveNotebook(language: string, notebook: LanguageNotebook): WriteResult {
  const result = writeStored(notebookKey(language), notebook)
  if (result === 'saved' && language !== storedLastOpened && writeStored(LAST_OPENED_KEY, language) === 'saved') {
    storedLastOpened = language
  }
  publish(language, notebook)
  return result
}

/** The desk shows a notebook saved in another tab just as it shows one saved here, read back from storage. */
function showSavedElsewhere(language: string | null): void {
  storedLastOpened = readLastOpened()
  console.info('lab.notebook.savedElsewhere', { language })
  publish(language ?? storedLastOpened ?? FIRST_LANGUAGE, null)
}

let stopFollowingOtherTabs: (() => void) | null = null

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
  stopFollowingOtherTabs ??= onNotebookSavedElsewhere(showSavedElsewhere)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopFollowingOtherTabs?.()
      stopFollowingOtherTabs = null
    }
  }
}

export function notebookSnapshot(): NotebookSnapshot {
  return snapshot
}
