import { expect, test } from '@playwright/test'
import { enterLab, labState, openLab } from './helpers'

test.describe('on a phone', () => {
  test('the start screen shows touch controls help and the quick view', async ({ page }) => {
    await openLab(page)
    await expect(page.getByText('Left thumb moves', { exact: false })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Quick view' })).toBeVisible()
  })

  test('the left-thumb joystick walks the player', async ({ page }) => {
    await enterLab(page)
    await page.waitForTimeout(300)
    const start = await labState(page)
    const viewport = page.viewportSize()!
    const x = viewport.width * 0.2
    const y = viewport.height * 0.75
    const layer = page.getByTestId('touch-layer')
    await layer.dispatchEvent('pointerdown', { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true, bubbles: true })
    await layer.dispatchEvent('pointermove', { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y - 50, isPrimary: true, bubbles: true })
    await expect(page.getByTestId('joystick')).toBeVisible()
    await page.waitForTimeout(900)
    await layer.dispatchEvent('pointerup', { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y - 50, isPrimary: true, bubbles: true })
    const walked = await labState(page)
    expect(start.position.z - walked.position.z).toBeGreaterThan(1.5)
  })

  test('the Use button appears in front of the welcome desk and opens it', async ({ page }) => {
    await enterLab(page)
    await page.evaluate(() => window.__lab?.visitTourStop(0, { openPanel: false }))
    const use = page.getByTestId('touch-use')
    await expect(use).toBeVisible({ timeout: 5_000 })
    await use.dispatchEvent('pointerdown', { pointerId: 9, pointerType: 'touch', bubbles: true })
    await expect(page.getByTestId('welcome-panel')).toBeVisible()
  })

  test('tapping the minimap opens the map, the joystick still walks, and the tour starts from it', async ({ page }) => {
    await enterLab(page)
    await page.getByTestId('minimap').click()
    await expect(page.getByTestId('lab-map')).toBeVisible()
    const start = await labState(page)
    const viewport = page.viewportSize()!
    const layer = page.getByTestId('touch-layer')
    const x = viewport.width * 0.2
    const y = viewport.height * 0.85
    await layer.dispatchEvent('pointerdown', { pointerId: 8, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true, bubbles: true })
    await layer.dispatchEvent('pointermove', { pointerId: 8, pointerType: 'touch', clientX: x, clientY: y - 50, isPrimary: true, bubbles: true })
    await expect.poll(async () => start.position.z - (await labState(page)).position.z, { timeout: 5_000 }).toBeGreaterThan(1)
    await layer.dispatchEvent('pointerup', { pointerId: 8, pointerType: 'touch', clientX: x, clientY: y - 50, isPrimary: true, bubbles: true })
    await page.getByTestId('map-start-tour').click()
    await expect(page.getByTestId('lab-map')).toBeHidden()
    await expect(page.getByTestId('tour-bar')).toBeVisible()
  })

  test('the Tour button starts the guided tour', async ({ page }) => {
    await enterLab(page)
    await page.getByTestId('touch-tour').click()
    await expect(page.getByTestId('tour-bar')).toBeVisible()
    await expect(page.getByTestId('welcome-panel')).toBeVisible({ timeout: 5_000 })
  })
})
