import { expect, test } from '@playwright/test'
import { PROJECT_SLIDES, WORK_SLIDES } from '../../src/content'
import { DATA_CORE_IDS } from '../../src/state/ids'
import { enterLab, goToView, labState, openLab } from './helpers'

const DRAW_CALL_BUDGET = 120
const TRIANGLE_BUDGET = 150_000

test('the start screen draws the lab behind it and offers the quick view and résumé', async ({ page }) => {
  await openLab(page)
  const before = (await labState(page)).frames
  await page.waitForTimeout(500)
  expect((await labState(page)).frames).toBeGreaterThan(before)
  await expect(page.getByRole('link', { name: 'Quick view' })).toHaveAttribute('href', '/quick/')
  await expect(page.getByRole('link', { name: 'Résumé' })).toHaveAttribute('href', '/resume.pdf')
})

test('walks with W and jumps with Space', async ({ page }) => {
  await enterLab(page)
  await page.waitForTimeout(300)
  const start = await labState(page)
  expect(start.grounded).toBe(true)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(900)
  await page.keyboard.up('KeyW')
  const walked = await labState(page)
  // Facing north (−z) out of the elevator.
  expect(start.position.z - walked.position.z).toBeGreaterThan(2)

  await page.keyboard.press('Space')
  await expect.poll(async () => (await labState(page)).position.y, { timeout: 2_000 }).toBeGreaterThan(0.5)
  await expect.poll(async () => (await labState(page)).grounded, { timeout: 3_000 }).toBe(true)
})

test('travels by map, and pages through the work slides from the screen', async ({ page }) => {
  await enterLab(page)
  await page.keyboard.press('Tab')
  await expect(page.getByTestId('lab-map')).toBeVisible()
  await page.getByRole('button', { name: 'Go to Operations Hall' }).click()
  await expect.poll(async () => (await labState(page)).zone, { timeout: 5_000 }).toBe('wing:work')

  // Stand in front of the console, facing the big screen.
  await page.evaluate(() => window.__lab?.visitTourStop(1, { openPanel: false }))
  await expect.poll(async () => (await labState(page)).target, { timeout: 3_000 }).toBe('work:screen')
  await page.keyboard.press('KeyE')
  const panel = page.getByTestId('slide-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(WORK_SLIDES[0]!.company)
  await panel.getByRole('button', { name: 'Next slide' }).click()
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(WORK_SLIDES[1]!.company)
  await page.keyboard.press('ArrowRight')
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(WORK_SLIDES[2]!.company)
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
})

test('every tour stop opens its panel', async ({ page }) => {
  await enterLab(page)
  const stops = await page.evaluate(() => window.__lab?.tourStopCount() ?? 0)
  expect(stops).toBeGreaterThanOrEqual(7)
  const expected = ['info', 'slides', 'slides', 'info', 'info', 'info', 'info']
  for (let stop = 0; stop < stops; stop++) {
    await page.evaluate((index) => window.__lab?.visitTourStop(index), stop)
    await expect.poll(async () => (await labState(page)).overlay).toBe(expected[stop])
  }
  await page.evaluate(() => window.__lab?.visitTourStop(2))
  await expect(page.getByTestId('slide-panel').getByRole('heading', { level: 2 })).toHaveText(PROJECT_SLIDES[0]!.name)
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

test('collects a data core by walking into it, and remembers it after a reload', async ({ page }) => {
  await enterLab(page)
  // Stand on the work wing's server racks, right under its data core.
  await page.evaluate(() => {
    const rackTop = 1.8
    // inWing('work', [9.25, rackTop, -37.5]) for the work wing (angle 0) is the same point in world space.
    window.__lab?.teleport({ position: [9.25, rackTop + 0.05, -37.5], yaw: 0, pitch: 0 })
  })
  await expect(page.getByTestId('core-counter')).toHaveText('1 / 8', { timeout: 5_000 })
  await page.reload()
  await enterLab(page)
  await expect(page.getByTestId('core-counter')).toHaveText('1 / 8')
})

test('keeps the vault shut until every data core is found', async ({ page }) => {
  await enterLab(page)
  await goToView(page, 'vault-door')
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1_500)
  await page.keyboard.up('KeyW')
  expect((await labState(page)).zone).toBe('hub')

  await page.evaluate((ids) => ids.forEach((id) => window.__lab?.collect(id)), [...DATA_CORE_IDS])
  await expect(page.getByTestId('core-counter')).toHaveText(`${DATA_CORE_IDS.length} / ${DATA_CORE_IDS.length}`)
  await page.keyboard.down('KeyW')
  await expect.poll(async () => (await labState(page)).zone, { timeout: 5_000 }).toBe('vault')
  await page.keyboard.up('KeyW')
})

test('starts the catwalk course timer on leaving its start pad', async ({ page }) => {
  await enterLab(page)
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
