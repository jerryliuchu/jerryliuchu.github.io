/* global window, document */
// Screenshots of the built site, for checking the look and for the Open Graph image.
//
//   node scripts/capture.mjs <url> <out-dir> [scenario]
//
// Scenarios: start (the start screen), walk (enter and walk into the atrium). These need a build with
// VITE_TEST_HOOKS=1 (`npm run build:e2e`): tour (every tour stop), views (every named view), panels (every panel), and
// og (1200×630 candidates for the link-preview image, without the HUD; copy the chosen one to public/og.jpg).
//
// Rendering uses software WebGL, like CI. Set CAPTURE_GPU=1 to use this Mac's GPU instead, for nicer images, and
// CAPTURE_THEME=dark for the dark theme.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [url = 'http://127.0.0.1:4173/', outDir = 'test-results/capture', scenario = 'walk'] = process.argv.slice(2)
await mkdir(outDir, { recursive: true })

const browser = await chromium.launch({
  channel: 'chrome',
  args:
    process.env.CAPTURE_GPU === '1'
      ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
      : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
const viewport = scenario === 'og' ? { width: 1200, height: 630 } : { width: 1280, height: 800 }
const page = await browser.newPage({ viewport })
// CAPTURE_THEME=dark captures the dark theme (the visitor's stored choice, as the site's boot script reads it).
if (process.env.CAPTURE_THEME === 'dark') {
  await page.addInitScript(() => localStorage.setItem('jerry-lab:theme', JSON.stringify('dark')))
}
page.on('console', (message) => {
  if (process.env.CAPTURE_VERBOSE === '1' || message.type() === 'error' || message.type() === 'warning') {
    console.log(`[browser ${message.type()}] ${message.text()}`)
  }
})
page.on('pageerror', (error) => console.log(`[page error] ${error.message}`))

await page.goto(url)
const enter = page.getByTestId('enter-lab')
await enter.waitFor()
await page.waitForFunction(() => !document.querySelector('[data-testid="enter-lab"]')?.hasAttribute('disabled'), null, { timeout: 30_000 })
await page.waitForTimeout(1500)
await page.screenshot({ path: join(outDir, `${scenario}-start.png`) })

if (scenario === 'start') {
  await browser.close()
  process.exit(0)
}

await enter.click()
await page.waitForTimeout(800)
if (scenario === 'walk') {
  await page.screenshot({ path: join(outDir, 'walk-0-spawn.png') })
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(2200)
  await page.keyboard.up('KeyW')
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(outDir, 'walk-1-atrium.png') })
}

if (scenario === 'tour') {
  const stops = await page.evaluate(() => window.__lab?.tourStopCount() ?? 0)
  for (let stop = 0; stop < stops; stop++) {
    await page.evaluate((index) => window.__lab?.visitTourStop(index, { openPanel: false }), stop)
    await page.waitForTimeout(900)
    await page.screenshot({ path: join(outDir, `tour-${stop}.png`) })
  }
}

if (scenario === 'og') {
  // Hide every HTML overlay (HUD, toasts, controls) so only the 3D view shows.
  await page.addStyleTag({ content: '#app > div > *:not(:has(canvas)) { visibility: hidden !important; }' })
  for (const view of ['atrium', 'atrium-high', 'lobby', 'work', 'projects', 'hobbies', 'about']) {
    await page.evaluate((name) => window.__lab?.goToView(name), view)
    await page.waitForTimeout(1200)
    await page.screenshot({ path: join(outDir, `og-${view}.jpg`), type: 'jpeg', quality: 85 })
  }
}

if (scenario === 'views') {
  const views = await page.evaluate(() => window.__lab?.viewNames() ?? [])
  for (const view of views) {
    await page.evaluate((name) => window.__lab?.goToView(name), view)
    await page.waitForTimeout(700)
    await page.screenshot({ path: join(outDir, `view-${view}.png`) })
  }
}

if (scenario === 'panels') {
  const panels = [
    ['welcome', { kind: 'info', topic: 'welcome' }],
    ['slides-work', { kind: 'slides', deck: 'work' }],
    ['slides-projects', { kind: 'slides', deck: 'projects' }],
    ['pause', { kind: 'pause' }],
    ['notebook', { kind: 'notebook' }],
    ['about', { kind: 'info', topic: 'about' }],
    ['education', { kind: 'info', topic: 'course:2' }],
    ['station', { kind: 'info', topic: 'station:climbing' }],
  ]
  await page.evaluate(() => window.__lab?.goToView('atrium'))
  await page.evaluate(() => window.__lab?.openMap())
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(outDir, 'panel-map.png') })
  await page.keyboard.press('Escape')
  for (const [name, overlay] of panels) {
    await page.evaluate((value) => window.__lab?.openPanel(value), overlay)
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(outDir, `panel-${name}.png`) })
  }
}

await browser.close()
