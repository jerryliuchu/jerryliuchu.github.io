/**
 * Test support for the courses-and-cores tests: puts the store in play, records what the course and lap systems
 * announce (toasts, results, the HUD's course run) instead of saving it, and renders a system component so a test can
 * drive its useFrame by hand.
 */
import { createElement, type FunctionComponent } from 'react'
import { renderToString } from 'react-dom/server'
import { useGameStore, type CourseRun, type RecordResult } from '../../../src/state/gameStore'
import type { RecordId } from '../../../src/state/ids'
import { clearProgress } from '../../../src/state/progress'
import { stubBrowserWindow } from './activities-browser'

export type FrameCallback = (state: unknown, delta: number) => void

export interface StoreLog {
  toasts: string[]
  records: { id: RecordId; value: number }[]
  /** Every courseRun the HUD was given, null for "no run". */
  courseRuns: (CourseRun | null)[]
}

/**
 * Starts a visit (playing, shoes off, nothing collected) whose toasts, records and course runs go to the returned log.
 * Records are accepted as long as they are positive, like a store that keeps any real time.
 */
export function startRecordedVisit(): StoreLog {
  const log: StoreLog = { toasts: [], records: [], courseRuns: [] }
  // A visit in a browser that keeps site data; the saved progress lives outside the store, and earlier tests in the
  // file may have added to it.
  if (typeof window === 'undefined') {
    stubBrowserWindow()
  }
  clearProgress()
  useGameStore.setState({
    phase: 'playing',
    overlay: null,
    activity: null,
    shoesOn: false,
    lap: null,
    courseRun: null,
    collected: [],
    toasts: [],
    toast: (text) => {
      log.toasts.push(text)
    },
    recordResult: (id, value): RecordResult => {
      log.records.push({ id, value })
      return { isNewBest: true, previous: null, accepted: value > 0 }
    },
    setCourseRun: (courseRun) => {
      log.courseRuns.push(courseRun)
      useGameStore.setState({ courseRun })
    },
  })
  return log
}

/** Renders `component` once and returns the useFrame callback it registered (the test file mocks useFrame into `frames`). */
export function mountFrameSystem(component: FunctionComponent, frames: FrameCallback[]): FrameCallback {
  frames.length = 0
  renderToString(createElement(component))
  const frame = frames.at(-1)
  if (frame === undefined) {
    throw new Error(`${component.name} registered no frame callback`)
  }
  return frame
}

export function countMatching(texts: readonly string[], pattern: RegExp): number {
  return texts.filter((text) => pattern.test(text)).length
}
