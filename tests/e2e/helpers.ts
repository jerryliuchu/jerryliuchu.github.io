import { expect, type Page } from '@playwright/test'

/** The subset of window.__lab (src/lab/testHooks.ts) the tests use. */
export interface Viewpoint {
  position: [number, number, number]
  yaw: number
  pitch: number
}

export interface LabState {
  frames: number
  position: { x: number; y: number; z: number }
  grounded: boolean
  zone: string
  target: string | null
  drawCalls: number
  triangles: number
  overlay: string | null
  mapOpen: boolean
  theme: string
  activity: string | null
  /** Whether the anti-cheat referee has marked this visit (records are off until a reload). */
  tampered: boolean
  holdingBall: boolean
  looseBalls: number
  shotGuide: boolean
}

declare global {
  interface Window {
    __lab?: {
      state(): LabState
      teleport(viewpoint: Viewpoint): void
      goToView(name: string): void
      viewNames(): string[]
      visitTourStop(index: number, options?: { openPanel?: boolean }): void
      tourStopCount(): number
      interactables(): string[]
      activateTarget(): boolean
      collect(id: string): void
      openPanel(overlay: unknown): void
      openMap(): void
    }
  }
}

export async function labState(page: Page): Promise<LabState> {
  const state = await page.evaluate(() => window.__lab?.state())
  if (state === undefined) {
    throw new Error('window.__lab is missing: run against `npm run build:e2e`')
  }
  return state
}

/** Opens the lab and waits for the start screen's "Enter the lab" button to become available. */
export async function openLab(page: Page): Promise<void> {
  await page.goto('./')
  const enter = page.getByTestId('enter-lab')
  await expect(enter).toBeEnabled({ timeout: 45_000 })
}

/** Frames the game loop must run after entering before a test starts timing movement. */
const FRAMES_AFTER_ENTERING = 8

/**
 * Enters the lab and waits until the game loop is stepping again. Software WebGL in CI takes most of a second to draw
 * the first frames after the start screen goes away, which would otherwise eat into tests that time movement.
 */
export async function enterLab(page: Page): Promise<void> {
  await openLab(page)
  await page.getByTestId('enter-lab').click()
  await expect(page.getByTestId('zone-label')).toBeVisible()
  const framesAtEntry = (await labState(page)).frames
  await expect
    .poll(async () => (await labState(page)).frames - framesAtEntry, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(FRAMES_AFTER_ENTERING)
}

export async function goToView(page: Page, name: string): Promise<void> {
  await page.evaluate((view) => window.__lab?.goToView(view), name)
  // Let the zone system and the doors catch up with the new position.
  await page.waitForTimeout(400)
}
