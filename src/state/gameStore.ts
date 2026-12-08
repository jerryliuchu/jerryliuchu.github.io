import { create } from 'zustand'
import type { HobbyStationId } from '../content/schema'
import {
  DATA_CORE_IDS,
  RECORD_DIRECTION,
  RECORD_IDS,
  type DataCoreId,
  type DeckId,
  type RecordId,
  type WingId,
  type ZoneId,
} from './ids'
import { applyTheme, readTheme, saveTheme, type Theme } from '../theme/theme'
import { isNumberRecord, isStringArray, readStored, removeStored, writeStored } from './persistence'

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
  /** Goes up by one on every "Reset progress", so per-visit game state (like a basketball streak) can start over too. */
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
const COLLECTED_KEY = 'collected'
const BESTS_KEY = 'bests'
export const NOTEBOOK_KEY_PREFIX = 'notebook:'

const DEFAULT_SETTINGS: Settings = { sound: true, quality: 'auto', lookSensitivity: 1 }

function isSettings(value: unknown): value is Settings {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as Partial<Settings>
  return (
    typeof candidate.sound === 'boolean' &&
    (candidate.quality === 'auto' || candidate.quality === 'low' || candidate.quality === 'high') &&
    typeof candidate.lookSensitivity === 'number' &&
    candidate.lookSensitivity >= 0.25 &&
    candidate.lookSensitivity <= 3
  )
}

function loadCollected(): DataCoreId[] {
  const stored = readStored(COLLECTED_KEY, [], isStringArray)
  return stored.filter((id): id is DataCoreId => (DATA_CORE_IDS as readonly string[]).includes(id))
}

function loadBests(): Partial<Record<RecordId, number>> {
  const stored = readStored(BESTS_KEY, {}, isNumberRecord)
  return Object.fromEntries(
    Object.entries(stored).filter(([id]) => (RECORD_IDS as readonly string[]).includes(id)),
  ) as Partial<Record<RecordId, number>>
}

let nextToastId = 1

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
  collected: loadCollected(),
  bests: loadBests(),
  settings: readStored(SETTINGS_KEY, DEFAULT_SETTINGS, isSettings),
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
    if (get().collected.includes(id)) {
      return false
    }
    const collected = [...get().collected, id]
    set({ collected })
    writeStored(COLLECTED_KEY, collected)
    console.info('lab.collectible.collected', { id, total: collected.length })
    return true
  },
  recordResult: (id, value) => {
    const previous = get().bests[id] ?? null
    const better = RECORD_DIRECTION[id] === 'lower' ? previous === null || value < previous : previous === null || value > previous
    if (better) {
      const bests = { ...get().bests, [id]: value }
      set({ bests })
      writeStored(BESTS_KEY, bests)
    }
    console.info('lab.record.result', { id, value, previous, isNewBest: better })
    return { isNewBest: better, previous, accepted: true }
  },
  updateSettings: (settings) => {
    const next = { ...get().settings, ...settings }
    set({ settings: next })
    writeStored(SETTINGS_KEY, next)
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
    set((state) => ({ collected: [], bests: {}, progressEpoch: state.progressEpoch + 1 }))
    removeStored(COLLECTED_KEY)
    removeStored(BESTS_KEY)
    console.info('lab.progress.reset')
  },
}))

export function wrapIndex(index: number, size: number): number {
  if (size <= 0) {
    return 0
  }
  return ((index % size) + size) % size
}
