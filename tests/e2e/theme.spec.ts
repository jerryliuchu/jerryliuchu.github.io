import { expect, test, type Page } from '@playwright/test'
import { enterLab, goToView, labState, openLab } from './helpers'

const DRAW_CALL_BUDGET = 120
const TRIANGLE_BUDGET = 150_000

async function htmlTheme(page: Page): Promise<string | null> {
  return page.evaluate(() => document.documentElement.getAttribute('data-theme'))
}

async function pageBackground(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
}

test('the dark-mode switch darkens the lab and the Quick view, and both remember it', async ({ page }) => {
  await openLab(page)
  expect(await htmlTheme(page)).toBeNull()
  const lightBackground = await pageBackground(page)
  await page.getByTestId('dark-mode-toggle').check()
  expect(await htmlTheme(page)).toBe('dark')
  expect(await pageBackground(page)).not.toBe(lightBackground)

  await page.reload()
  // Applied by the inline boot script before the app loads, so there's no flash of the light page.
  expect(await htmlTheme(page)).toBe('dark')
  await enterLab(page)
  expect((await labState(page)).theme).toBe('dark')

  await page.goto('/quick/')
  expect(await htmlTheme(page)).toBe('dark')
  const toggle = page.getByRole('button', { name: 'Dark mode' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await toggle.click()
  expect(await htmlTheme(page)).toBeNull()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')

  await page.goto('/')
  expect(await htmlTheme(page)).toBeNull()
})

test('switches theme from the pause menu while playing, and keeps the game running', async ({ page }) => {
  await enterLab(page)
  await page.evaluate(() => window.__lab?.openPanel({ kind: 'pause' }))
  await page.getByTestId('theme-dark').click()
  expect(await htmlTheme(page)).toBe('dark')
  await page.getByTestId('resume').click()
  const frames = (await labState(page)).frames
  await expect.poll(async () => (await labState(page)).frames - frames).toBeGreaterThan(10)
  expect((await labState(page)).theme).toBe('dark')
})

test.describe('in the dark theme', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('jerry-lab:theme', JSON.stringify('dark')))
  })

  test('walks, jumps and starts a parkour run', async ({ page }) => {
    await enterLab(page)
    expect((await labState(page)).theme).toBe('dark')
    const start = await labState(page)
    await page.keyboard.down('KeyW')
    await expect.poll(async () => start.position.z - (await labState(page)).position.z, { timeout: 5_000 }).toBeGreaterThan(1.5)
    await page.keyboard.up('KeyW')
    await page.keyboard.press('Space')
    await expect.poll(async () => (await labState(page)).position.y, { timeout: 2_000 }).toBeGreaterThan(0.5)

    // The catwalk course's start pad sits on a low block at compass 49.4°, 10.04 m from the center.
    await page.evaluate(() => {
      const angle = (49.4 * Math.PI) / 180
      window.__lab?.teleport({ position: [Math.sin(angle) * 10.04, 0.6, -Math.cos(angle) * 10.04], yaw: -Math.PI / 2, pitch: 0 })
    })
    await page.waitForTimeout(500)
    await page.keyboard.down('KeyW')
    await page.waitForTimeout(500)
    await page.keyboard.up('KeyW')
    await expect(page.getByTestId('course-timer')).toBeVisible()
  })

  test('stays within the draw-call and triangle budgets in every part of the lab', async ({ page }) => {
    await enterLab(page)
    const views = await page.evaluate(() => window.__lab?.viewNames() ?? [])
    for (const view of views) {
      await goToView(page, view)
      await page.waitForTimeout(300)
      const state = await labState(page)
      expect.soft(state.drawCalls, `${view}: draw calls`).toBeLessThanOrEqual(DRAW_CALL_BUDGET)
      expect.soft(state.triangles, `${view}: triangles`).toBeLessThanOrEqual(TRIANGLE_BUDGET)
    }
  })
})
