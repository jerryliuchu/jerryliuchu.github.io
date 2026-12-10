import { expect, test } from '@playwright/test'
import { enterLab, goToView, labState } from './helpers'

test('shoots with the dotted guide, leaves the balls on the court, and clears them from the wall button', async ({ page }) => {
  await enterLab(page)
  await goToView(page, 'ball-rack')
  await expect.poll(async () => (await labState(page)).target).toBe('hobbies:ball')
  await page.keyboard.press('KeyE')
  await expect.poll(async () => (await labState(page)).holdingBall).toBe(true)
  await expect(page.getByText(/for a 3, press Space as you release/)).toBeVisible()

  // The guide is on by default; G switches to hard mode and back.
  expect((await labState(page)).shotGuide).toBe(true)
  await page.keyboard.press('KeyG')
  await expect.poll(async () => (await labState(page)).shotGuide).toBe(false)
  await expect(page.getByText('Basketball · hard mode')).toBeVisible()
  await page.keyboard.press('KeyG')
  await expect.poll(async () => (await labState(page)).shotGuide).toBe(true)

  for (let shot = 1; shot <= 2; shot++) {
    await page.keyboard.down('KeyE')
    await page.waitForTimeout(600)
    await page.keyboard.up('KeyE')
    // Each ball lands and stays on the court once it has been judged.
    await expect.poll(async () => (await labState(page)).looseBalls, { timeout: 10_000 }).toBe(shot)
    await page.waitForTimeout(1_100)
  }

  // Put the ball back, walk to the wall button, and clear the court.
  await page.keyboard.press('KeyQ')
  await expect.poll(async () => (await labState(page)).holdingBall).toBe(false)
  await goToView(page, 'clear-balls')
  await expect.poll(async () => (await labState(page)).target).toBe('hobbies:clear-balls')
  await page.keyboard.press('KeyE')
  await expect.poll(async () => (await labState(page)).looseBalls).toBe(0)
  await expect(page.getByText('Cleared 2 balls.')).toBeVisible()
  expect((await labState(page)).tampered).toBe(false)
})
