import { expect, test, type Page } from '@playwright/test'
import { enterLab } from './helpers'

/** How opaque the notebook's ink layer is at a point given as fractions of the page (0 = no ink there). */
async function inkAt(page: Page, fractionX: number, fractionY: number): Promise<number> {
  return page.evaluate(
    ([x, y]) => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="notebook-ink"]')!
      return canvas.getContext('2d')!.getImageData(Math.floor(x! * canvas.width), Math.floor(y! * canvas.height), 1, 1).data[3]!
    },
    [fractionX, fractionY],
  )
}

/** Drags across the page from one point to another (fractions of the page), like a mouse stroke. */
async function stroke(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const box = (await page.getByTestId('notebook-ink').boundingBox())!
  await page.mouse.move(box.x + from[0] * box.width, box.y + from[1] * box.height)
  await page.mouse.down()
  await page.mouse.move(box.x + to[0] * box.width, box.y + to[1] * box.height, { steps: 12 })
  await page.mouse.up()
}

async function openNotebook(page: Page): Promise<void> {
  await page.evaluate(() => window.__lab?.openPanel({ kind: 'notebook' }))
  await expect(page.getByTestId('notebook')).toBeVisible()
}

test('draws, undoes, erases and turns pages in the language notebook, and keeps them after a reload', async ({ page }) => {
  await enterLab(page)
  await openNotebook(page)
  const pageLabel = page.getByTestId('notebook-page-label')
  await expect(pageLabel).toHaveText('Page 1 of 1')
  await expect(page.getByTestId('notebook-undo')).toBeDisabled()

  await stroke(page, [0.2, 0.5], [0.6, 0.5])
  expect(await inkAt(page, 0.4, 0.5)).toBeGreaterThan(0)
  await page.getByTestId('notebook-undo').click()
  expect(await inkAt(page, 0.4, 0.5)).toBe(0)

  await stroke(page, [0.2, 0.5], [0.6, 0.5])
  await page.getByTestId('notebook-eraser').click()
  await stroke(page, [0.3, 0.5], [0.5, 0.5])
  expect(await inkAt(page, 0.4, 0.5)).toBe(0)
  expect(await inkAt(page, 0.22, 0.5)).toBeGreaterThan(0)
  await page.getByTestId('notebook-undo').click()
  expect(await inkAt(page, 0.4, 0.5)).toBeGreaterThan(0)

  await page.getByTestId('notebook-new-page').click()
  await expect(pageLabel).toHaveText('Page 2 of 2')
  expect(await inkAt(page, 0.4, 0.5)).toBe(0)
  await page.getByLabel('Or type here').fill('second page')
  await page.getByTestId('notebook-previous').click()
  await expect(pageLabel).toHaveText('Page 1 of 2')
  expect(await inkAt(page, 0.4, 0.5)).toBeGreaterThan(0)

  await page.reload()
  await enterLab(page)
  await openNotebook(page)
  await expect(pageLabel).toHaveText('Page 1 of 2')
  expect(await inkAt(page, 0.4, 0.5)).toBeGreaterThan(0)
  await page.getByTestId('notebook-next').click()
  await expect(page.getByLabel('Or type here')).toHaveValue('second page')
})

test('keeps a drawing saved by the first version of the notebook', async ({ page }) => {
  await enterLab(page)
  // The first version stored one page per language: a PNG of the whole page plus the typed text.
  await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 560
    const context = canvas.getContext('2d')!
    context.fillStyle = '#d1453b'
    context.fillRect(0, 0, 900, 560)
    localStorage.setItem('jerry-lab:notebook:Chinese', JSON.stringify({ drawing: canvas.toDataURL('image/png'), text: '你好' }))
  })
  await page.reload()
  await enterLab(page)
  await openNotebook(page)
  await page.getByRole('tab', { name: /中文/ }).click()
  await expect(page.getByLabel('Or type here')).toHaveValue('你好')
  await expect.poll(() => inkAt(page, 0.5, 0.5)).toBeGreaterThan(0)
  expect(await page.evaluate(() => localStorage.getItem('jerry-lab:notebook:Chinese'))).toBeNull()
})
