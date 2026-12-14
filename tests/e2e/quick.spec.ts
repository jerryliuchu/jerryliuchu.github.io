import { expect, test } from '@playwright/test'
import { PROFILE } from '../../src/content/profile'
import { PROJECTS } from '../../src/content/projects'
import { WORK } from '../../src/content/work'

test.describe('the quick view', () => {
  test('shows every job and project from the content files, with working links', async ({ page, request }) => {
    await page.goto('./quick/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(PROFILE.name)
    for (const entry of WORK) {
      await expect(page.locator('#work').getByRole('heading', { name: entry.company, exact: true })).toBeAttached()
    }
    for (const entry of PROJECTS) {
      await expect(page.locator('#projects').getByRole('heading', { name: entry.name, exact: true })).toBeAttached()
    }
    await expect(page.getByRole('link', { name: 'Email' })).toHaveAttribute('href', `mailto:${PROFILE.email}`)
    await expect(page.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', PROFILE.linkedin)
    const resume = await request.get(PROFILE.resume)
    expect(resume.status()).toBe(200)
    expect(resume.headers()['content-type']).toContain('pdf')
  })

  test('shows the faith section as a single "Coming soon" until it is written', async ({ page }) => {
    await page.goto('./quick/')
    const faith = page.locator('.lab-card').filter({ hasText: 'Faith & what drives me' })
    await expect(faith.getByText('Coming soon', { exact: true })).toHaveCount(1)
    await expect(faith).not.toContainText('worship')
  })

  test('pages through the work carousel with its buttons', async ({ page }) => {
    await page.goto('./quick/')
    const carousel = page.getByRole('region', { name: 'work' })
    await expect(carousel.getByText(`1 / ${WORK.length}`)).toBeVisible()
    await carousel.getByRole('button', { name: 'Next work slide' }).click()
    await expect(carousel.getByText(`2 / ${WORK.length}`)).toBeVisible()
  })

  test('has all its content with JavaScript turned off', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto('./quick/')
    await expect(page.getByRole('heading', { name: 'Heehaw Brawls', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Aven', exact: true })).toBeVisible()
    await context.close()
  })
})

test('the lab page shows the text version when WebGL 2 is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    // Pretend this browser has no WebGL 2, like an old or locked-down one.
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof original
  })
  await page.goto('./')
  await expect(page.locator('#fallback').getByRole('heading', { level: 1 })).toHaveText(PROFILE.name)
  await expect(page.locator('#fallback-reason')).toBeVisible()
  await expect(page.locator('#fallback').getByRole('heading', { name: 'Heehaw Brawls', exact: true })).toBeVisible()
})
