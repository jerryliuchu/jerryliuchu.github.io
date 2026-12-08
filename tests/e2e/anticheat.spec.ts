import { expect, test, type CDPSession, type Page } from '@playwright/test'
import { enterLab, goToView, labState } from './helpers'

/**
 * The cheats a visitor with DevTools can actually try, run against the real build: edited saved data, a conditional
 * breakpoint that keeps launching the player upward, and a sped-up or slowed-down clock. The game must shrug off the
 * first and notice the others, and an honest visit must never be flagged.
 */

/** Everything a page's Content Security Policy blocked, gathered from the moment the page starts. */
async function recordPolicyViolations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const violations: string[] = []
    Object.assign(window, { __policyViolations: violations })
    document.addEventListener('securitypolicyviolation', (event) => violations.push(`${event.violatedDirective} ${event.blockedURI}`))
  })
}

async function policyViolations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __policyViolations?: string[] }).__policyViolations ?? [])
}

/** Scales the page's clock by `factor` before any of its scripts run, like a console or userscript speed hack. */
async function scaleClock(page: Page, factor: number): Promise<void> {
  await page.addInitScript((scale) => {
    const realNow = performance.now.bind(performance)
    const origin = realNow()
    performance.now = () => origin + (realNow() - origin) * scale
  }, factor)
}

/** The highest the player's feet get while `seconds` pass, sampled a few times a second. */
async function highestFeetDuring(page: Page, seconds: number): Promise<number> {
  let highest = Number.NEGATIVE_INFINITY
  const end = Date.now() + seconds * 1000
  while (Date.now() < end) {
    highest = Math.max(highest, (await labState(page)).position.y)
    await page.waitForTimeout(100)
  }
  return highest
}

/**
 * A DevTools breakpoint whose condition writes the player's upward speed and returns false, so the game never pauses:
 * the classic fly hack. It sits where the player controller ages its jump buffer, at the end of every physics step.
 */
async function setFlyBreakpoint(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page)
  const scripts: { scriptId: string; url: string }[] = []
  cdp.on('Debugger.scriptParsed', (event) => scripts.push({ scriptId: event.scriptId, url: event.url }))
  await cdp.send('Debugger.enable')
  const lab = scripts.find((script) => /\/assets\/LabRoot-[^/]+\.js$/.test(script.url))
  if (lab === undefined) {
    throw new Error('the lab chunk was not loaded')
  }
  const { scriptSource } = await cdp.send('Debugger.getScriptSource', { scriptId: lab.scriptId })
  const index = jumpCheckIndex(scriptSource)
  const before = scriptSource.slice(0, index)
  const lineNumber = before.split('\n').length - 1
  const columnNumber = index - (before.lastIndexOf('\n') + 1)
  await cdp.send('Debugger.setBreakpoint', { location: { scriptId: lab.scriptId, lineNumber, columnNumber }, condition: '(this.velocity.y = 8, false)' })
  return cdp
}

/** Where the minified player step adds the step's time to the time since a jump was asked for. */
function jumpCheckIndex(source: string): number {
  const match = /this\.timeSinceJumpRequest\+=/.exec(source)
  if (match === null) {
    throw new Error('could not find the player step in the lab chunk')
  }
  return match.index
}

test('an honest visit is never flagged, and every page runs within its security policy', async ({ page }) => {
  await recordPolicyViolations(page)
  await enterLab(page)
  await page.keyboard.down('KeyW')
  await page.keyboard.down('ShiftLeft')
  await page.waitForTimeout(800)
  await page.keyboard.press('Space')
  await page.waitForTimeout(800)
  await page.keyboard.up('ShiftLeft')
  await page.keyboard.up('KeyW')
  await page.keyboard.press('Tab')
  await page.getByRole('button', { name: 'Go to Training Facility' }).click()
  await expect.poll(async () => (await labState(page)).zone, { timeout: 5_000 }).toBe('wing:hobbies')
  await goToView(page, 'climbing')
  await page.keyboard.press('Space')
  // Long enough for the clock check to compare several seconds of frames with the wall clock.
  await page.waitForTimeout(5_000)
  const state = await labState(page)
  expect(state.tampered).toBe(false)
  expect(await policyViolations(page)).toEqual([])

  await page.goto('./quick/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await policyViolations(page)).toEqual([])
})

test('ignores impossible records and duplicate cores planted in storage, and keeps the real ones', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('jerry-lab:bests', JSON.stringify({ basketball: 1e308, 'course:catwalks': -5, curl: 12 }))
    localStorage.setItem('jerry-lab:collected', JSON.stringify(Array.from({ length: 8 }, () => 'core:atrium')))
  })
  await enterLab(page)
  await expect(page.getByTestId('core-counter')).toHaveText('1 / 8')
  await page.evaluate(() => window.__lab?.openPanel({ kind: 'info', topic: 'station:basketball' }))
  await expect(page.getByText('Make streak: —')).toBeVisible()
  await expect(page.getByText('1.7976931348623157e+308')).toHaveCount(0)
  await page.evaluate(() => window.__lab?.openPanel({ kind: 'info', topic: 'station:lifting' }))
  await expect(page.getByText('Curls in 30 s: 12 reps')).toBeVisible()
  await page.evaluate(() => window.__lab?.openPanel({ kind: 'info', topic: 'station:running' }))
  await expect(page.getByText('Atrium lap: —')).toBeVisible()
})

test('a breakpoint that keeps launching the player upward is undone, and records stop counting', async ({ page }) => {
  await enterLab(page)
  expect((await labState(page)).grounded).toBe(true)
  const cdp = await setFlyBreakpoint(page)
  try {
    // Without the referee the player would rise about 8 m a second, to the ceiling.
    const highest = await highestFeetDuring(page, 2.5)
    expect(highest).toBeLessThan(1.5)
  } finally {
    await cdp.send('Debugger.disable')
  }
  const state = await labState(page)
  expect(state.tampered).toBe(true)
  await expect(page.getByText(/Anti-cheat/)).toBeVisible()
})

test('a sped-up clock is noticed, and records stop counting', async ({ page }) => {
  await scaleClock(page, 4)
  await enterLab(page)
  await expect.poll(async () => (await labState(page)).tampered, { timeout: 15_000 }).toBe(true)
  await expect(page.getByText(/Anti-cheat/)).toBeVisible()
})

test('a slowed-down clock (slow motion for the timing games) is noticed too', async ({ page }) => {
  await scaleClock(page, 0.25)
  await enterLab(page)
  await expect.poll(async () => (await labState(page)).tampered, { timeout: 20_000 }).toBe(true)
})
