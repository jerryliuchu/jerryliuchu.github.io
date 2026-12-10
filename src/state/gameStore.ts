import { create } from 'zustand'
import type { HobbyStationId } from '../content/schema'
import { countFoundCores, type DataCoreId, type DeckId, type RecordId, type WingId, type ZoneId } from './ids'
import { isTampered, tamperReason } from './integrity'
import { isPlainObject, keepUnreadableCopy, readStoredValue, writeStored, type WriteResult } from './persistence'
import { clearProgress, followProgressElsewhere, loadProgress, saveCore, savedBests, savedCores, saveRecord } from './progress'
import { applyTheme, readTheme, saveTheme, type Theme } from '../theme/theme'

/**
 * The lab's UI state: what is open, what the player is doing, and what they have achieved. Anything that changes
 * every frame (the player's position, a curl marker, a shot's charge) lives in the lab's own mutable runtime
 * instead, so React re-renders only when something a visitor can see actually changes.
 */

export type InfoTopic =
  | 'welcome'
  | 'patent'
  | 'skills'
  | 'education'
  | 'hobbies'
  | 'about'
  | 'faith'
  | 'vault'
  | 'vault-locked'
  | 'coffee'
  | `course:${number}`
  | `station:${HobbyStationId}`

export type Overlay =
  | { kind: 'pause' }
  | { kind: 'slides'; deck: DeckId }
  | { kind: 'info'; topic: InfoTopic }
  | { kind: 'notebook' }

export type ClimbRoute = 'green' | 'blue' | 'red'
export type Activity = { kind: 'climb'; route: ClimbRoute } | { kind: 'curl' } | null

export type TravelRequest = { kind: 'wing'; wing: WingId } | { kind: 'atrium' } | { kind: 'tour'; stop: number }

export interface Target {
  id: string
  label: string
}

export type Quality = 'auto' | 'low' | 'high'

export interface Settings {
  sound: boolean
  quality: Quality
  /** Multiplies mouse and touch look speed. */
  lookSensitivity: number
  /** Basketball: the dotted arc showing where a charging shot would go. Off is the harder mode. */
  shotGuide: boolean
}

export interface Toast {
  id: number
  text: string
  tone: 'info' | 'success'
}

export interface CourseRun {
  courseId: RecordId
  startedAt: number
}

export interface LapRun {
  /** The checkpoint ring to pass next; ring 0 starts and finishes the lap. */
  nextCheckpoint: number
  startedAt: number | null
}

export interface RecordResult {
  isNewBest: boolean
  previous: number | null
  /** False when the result was refused (impossible for the game, or the visit is marked as tampered); never saved. */
  accepted: boolean
}

interface GameState {
  phase: 'start' | 'playing'
  overlay: Overlay | null
  /** The full map (Tab). Unlike an overlay it doesn't stop the game: the player keeps walking while it's open. */
  mapOpen: boolean
  activity: Activity
  holdingBall: boolean
  shoesOn: boolean
  target: Target | null
  zone: ZoneId
  slideIndex: Record<DeckId, number>
  /**
   * Data cores found and personal bests, as shown. They are copies of the saved progress (src/state/progress.ts),
   * which is what saving and "new best" go by, so writing different values here changes only what is on screen.
   */
  collected: readonly DataCoreId[]
  bests: Readonly<Partial<Record<RecordId, number>>>
  settings: Settings
  tourStop: number | null
  travel: TravelRequest | null
  toasts: readonly Toast[]
  courseRun: CourseRun | null
  lap: LapRun | null
  pointerLocked: boolean
  isTouch: boolean
  /** Light or dark, shared with the Quick view through src/theme/theme.ts (not part of `settings`). */
  theme: Theme
  /**
   * Goes up on every "Reset progress", here or in another open tab, so per-visit game state (like a basketball
   * streak) can start over too.
   */
  progressEpoch: number

  enter(): void
  openOverlay(overlay: Overlay): void
  closeOverlay(): void
  setMapOpen(open: boolean): void
  setTarget(target: Target | null): void
  setZone(zone: ZoneId): void
  showSlide(deck: DeckId, index: number, deckSize: number): void
  stepSlide(deck: DeckId, delta: number, deckSize: number): void
  collect(id: DataCoreId): boolean
  recordResult(id: RecordId, value: number): RecordResult
  updateSettings(settings: Partial<Settings>): void
  toast(text: string, tone?: Toast['tone']): void
  dismissToast(id: number): void
  setActivity(activity: Activity): void
  setHoldingBall(holding: boolean): void
  setShoesOn(on: boolean): void
  setTourStop(stop: number | null): void
  requestTravel(travel: TravelRequest): void
  consumeTravel(): TravelRequest | null
  setCourseRun(run: CourseRun | null): void
  setLap(lap: LapRun | null): void
  setPointerLocked(locked: boolean): void
  setIsTouch(isTouch: boolean): void
  /** `remember: false` follows a change made in another tab, which already stored it. */
  setTheme(theme: Theme, options?: { remember?: boolean }): void
  resetProgress(): void
}

const SETTINGS_KEY = 'settings'
export const NOTEBOOK_KEY_PREFIX = 'notebook:'

/** The look-speed slider's range (PauseMenu); a stored speed outside it is pulled back in. */
export const LOOK_SENSITIVITY_MIN = 0.4
export const LOOK_SENSITIVITY_MAX = 2.5

const DEFAULT_SETTINGS: Settings = { sound: true, quality: 'auto', lookSensitivity: 1, shotGuide: true }
const QUALITIES: readonly Quality[] = ['auto', 'low', 'high']

function isQuality(value: unknown): value is Quality {
  return QUALITIES.some((quality) => quality === value)
}

/** Settings from a stored or requested value, field by field: a bad field gets its default and the others stay. */
function settingsFrom(value: Record<string, unknown>): Settings {
  const { sound, quality, lookSensitivity, shotGuide } = value
  const settings: Settings = {
    sound: typeof sound === 'boolean' ? sound : DEFAULT_SETTINGS.sound,
    quality: isQuality(quality) ? quality : DEFAULT_SETTINGS.quality,
    lookSensitivity:
      typeof lookSensitivity === 'number' && Number.isFinite(lookSensitivity)
        ? Math.min(LOOK_SENSITIVITY_MAX, Math.max(LOOK_SENSITIVITY_MIN, lookSensitivity))
        : DEFAULT_SETTINGS.lookSensitivity,
    shotGuide: typeof shotGuide === 'boolean' ? shotGuide : DEFAULT_SETTINGS.shotGuide,
  }
  // A field that isn't there yet (saved before the setting existed) simply takes its default.
  const fixed = (['sound', 'quality', 'lookSensitivity', 'shotGuide'] as const).filter((field) => value[field] !== undefined && value[field] !== settings[field])
  if (fixed.length > 0) {
    console.warn('lab.settings.fieldsFixed', { fields: fixed.join(','), lookSensitivity: typeof lookSensitivity === 'number' ? lookSensitivity : typeof lookSensitivity })
  }
  return settings
}

function loadSettings(): Settings {
  const stored = readStoredValue(SETTINGS_KEY)
  if (stored.kind === 'missing' || stored.kind === 'unavailable') {
    return DEFAULT_SETTINGS
  }
  if (stored.kind === 'unreadable' || !isPlainObject(stored.value)) {
    keepUnreadableCopy(SETTINGS_KEY, stored.raw)
    return DEFAULT_SETTINGS
  }
  return settingsFrom(stored.value)
}

/** Things the store tells the visitor about their progress, each at most once a visit so they never pile up. */
type Notice = 'records-paused' | 'impossible-result' | 'storage-full' | 'storage-unavailable'

const NOTICE_TEXT: Record<Notice, string> = {
  'records-paused': 'Records are paused for this visit. Reload the page to set new ones.',
  'impossible-result': "That result is outside what the game allows, so it wasn't saved.",
  'storage-full': "This browser's storage is full, so progress isn't being saved.",
  'storage-unavailable': "This browser isn't saving site data, so progress lasts only until you leave.",
}

const shownNotices = new Set<Notice>()

function noticeOnce(notice: Notice, toast: (text: string) => void): void {
  if (shownNotices.has(notice)) {
    return
  }
  shownNotices.add(notice)
  toast(NOTICE_TEXT[notice])
}

/** Tells the visitor once when progress stops being saved; `null` means nothing needed writing. */
function noticeWriteProblem(write: WriteResult | null, toast: (text: string) => void): void {
  if (write === 'full') {
    noticeOnce('storage-full', toast)
  } else if (write === 'unavailable') {
    noticeOnce('storage-unavailable', toast)
  }
}

let nextToastId = 1

loadProgress()

export const useGameStore = create<GameState>()((set, get) => ({
  phase: 'start',
  overlay: null,
  mapOpen: false,
  activity: null,
  holdingBall: false,
  shoesOn: false,
  target: null,
  zone: 'hub',
  slideIndex: { work: 0, projects: 0 },
  collected: savedCores(),
  bests: savedBests(),
  settings: loadSettings(),
  tourStop: null,
  travel: null,
  toasts: [],
  courseRun: null,
  lap: null,
  pointerLocked: false,
  isTouch: false,
  theme: readTheme(),
  progressEpoch: 0,

  enter: () => set({ phase: 'playing' }),
  // A panel always replaces the map, so the two are never open together.
  openOverlay: (overlay) => set({ overlay, mapOpen: false }),
  closeOverlay: () => set({ overlay: null }),
  setMapOpen: (mapOpen) => set({ mapOpen }),
  setTarget: (target) => {
    const current = get().target
    if (current?.id === target?.id && current?.label === target?.label) {
      return
    }
    set({ target })
  },
  setZone: (zone) => {
    if (get().zone !== zone) {
      set({ zone })
    }
  },
  showSlide: (deck, index, deckSize) =>
    set((state) => ({ slideIndex: { ...state.slideIndex, [deck]: wrapIndex(index, deckSize) } })),
  stepSlide: (deck, delta, deckSize) =>
    set((state) => ({ slideIndex: { ...state.slideIndex, [deck]: wrapIndex(state.slideIndex[deck] + delta, deckSize) } })),
  collect: (id) => {
    const outcome = saveCore(id)
    set({ collected: savedCores() })
    if (!outcome.added) {
      return false
    }
    console.info('lab.collectible.collected', { id, total: countFoundCores(get().collected), write: outcome.write })
    noticeWriteProblem(outcome.write, get().toast)
    return true
  },
  recordResult: (id, value) => {
    if (isTampered()) {
      console.warn('lab.record.refused', { id, value, reason: 'tampered', tamperReason: tamperReason() ?? 'unknown' })
      noticeOnce('records-paused', get().toast)
      return { isNewBest: false, previous: savedBests()[id] ?? null, accepted: false }
    }
    const outcome = saveRecord(id, value)
    // Puts back the saved bests even if something else was written into the store.
    set({ bests: savedBests() })
    if (outcome.kind === 'impossible') {
      console.warn('lab.record.refused', { id, value, reason: 'impossible' })
      noticeOnce('impossible-result', get().toast)
      return { isNewBest: false, previous: outcome.previous, accepted: false }
    }
    console.info('lab.record.result', { id, value, previous: outcome.previous, isNewBest: outcome.isNewBest, write: outcome.write })
    noticeWriteProblem(outcome.write, get().toast)
    return { isNewBest: outcome.isNewBest, previous: outcome.previous, accepted: true }
  },
  updateSettings: (settings) => {
    const next = settingsFrom({ ...get().settings, ...settings })
    set({ settings: next })
    noticeWriteProblem(writeStored(SETTINGS_KEY, next), get().toast)
  },
  toast: (text, tone = 'info') => {
    const toast: Toast = { id: nextToastId++, text, tone }
    set((state) => ({ toasts: [...state.toasts.slice(-2), toast] }))
  },
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
  setActivity: (activity) => set({ activity }),
  setHoldingBall: (holdingBall) => set({ holdingBall }),
  setShoesOn: (shoesOn) => set({ shoesOn, lap: shoesOn ? { nextCheckpoint: 0, startedAt: null } : null }),
  setTourStop: (tourStop) => set({ tourStop }),
  requestTravel: (travel) => set({ travel }),
  consumeTravel: () => {
    const travel = get().travel
    if (travel !== null) {
      set({ travel: null })
    }
    return travel
  },
  setCourseRun: (courseRun) => set({ courseRun }),
  setLap: (lap) => set({ lap }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  setIsTouch: (isTouch) => set({ isTouch }),
  setTheme: (theme, { remember = true } = {}) => {
    if (remember) {
      saveTheme(theme)
    } else {
      applyTheme(theme)
    }
    set({ theme })
  },
  resetProgress: () => {
    clearProgress()
    set((state) => ({ collected: [], bests: {}, progressEpoch: state.progressEpoch + 1 }))
    console.info('lab.progress.reset')
  },
}))

// Progress saved or reset in another tab shows up here too; a reset there starts this tab's per-visit games over.
followProgressElsewhere((change) => {
  useGameStore.setState((state) => ({
    collected: savedCores(),
    bests: savedBests(),
    progressEpoch: change === 'reset' ? state.progressEpoch + 1 : state.progressEpoch,
  }))
})

export function wrapIndex(index: number, size: number): number {
  if (size <= 0) {
    return 0
  }
  return ((index % size) + size) % size
}
