import { expect, test } from '@playwright/test'
import { enterLab, labState } from './helpers'

test('shows a minimap, and Tab opens the full map without stopping the player or pausing', async ({ page }) => {
  await enterLab(page)
  await expect(page.getByTestId('minimap')).toBeVisible()
  await expect(page.getByTestId('zone-label')).toContainText('Central Atrium')

  await page.keyboard.press('Tab')
  const map = page.getByTestId('lab-map')
  await expect(map).toBeVisible()
  await expect(page.getByTestId('pause-menu')).toBeHidden()
  expect((await labState(page)).mapOpen).toBe(true)

  // Walking keeps working with the map open (facing north out of the elevator).
  const before = await labState(page)
  await page.keyboard.down('KeyW')
  await expect.poll(async () => before.position.z - (await labState(page)).position.z, { timeout: 5_000 }).toBeGreaterThan(1)
  await page.keyboard.up('KeyW')
  await expect(map).toBeVisible()

  await page.getByRole('button', { name: 'Go to Operations Hall' }).click()
  await expect(map).toBeHidden()
  await expect.poll(async () => (await labState(page)).zone, { timeout: 5_000 }).toBe('wing:work')

  await page.keyboard.press('Tab')
  await expect(map).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(map).toBeHidden()
  await expect(page.getByTestId('pause-menu')).toBeHidden()
})

test('starts the guided tour from a numbered stop on the map', async ({ page }) => {
  await enterLab(page)
  await page.keyboard.press('Tab')
  await page.getByRole('button', { name: /^Tour stop 3:/ }).click()
  await expect(page.getByTestId('lab-map')).toBeHidden()
  await expect(page.getByTestId('tour-bar')).toContainText('Tour 3/')
  await expect.poll(async () => (await labState(page)).zone, { timeout: 5_000 }).toBe('wing:projects')
  // The stop opens its panel on arrival with the cursor free for it, rather than re-locking and pausing.
  await expect.poll(async () => (await labState(page)).overlay, { timeout: 5_000 }).not.toBeNull()
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull()
  await expect(page.getByTestId('pause-menu')).toBeHidden()
})

test('travels to a room chosen with the keyboard', async ({ page }) => {
  await enterLab(page)
  await page.keyboard.press('Tab')
  await page.getByRole('button', { name: 'Go to Operations Hall' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('lab-map')).toBeHidden()
  await expect.poll(async () => (await labState(page)).zone, { timeout: 5_000 }).toBe('wing:work')
})
