import { expect, test } from '@playwright/test'

// A page Playwright serves through page.route counts as public, and Chrome won't let a public page frame localhost. On
// the real site both origins are public, so the check is turned off here (alongside the usual software-WebGL flags).
test.use({
  launchOptions: {
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-features=LocalNetworkAccessChecks'],
  },
})

test('shows an "open in its own tab" link instead of running inside another site', async ({ page }) => {
  // 127.0.0.1 and localhost are different origins, so this frames the site the way another website would.
  const framer = 'http://127.0.0.1:4175/framer-test.html'
  await page.route(framer, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><iframe src="http://localhost:4175/quick/" width="900" height="600"></iframe>' }),
  )
  await page.goto(framer)
  const framed = page.frameLocator('iframe')
  await expect(framed.getByRole('link', { name: 'Open in its own tab' })).toBeVisible()
  await expect(framed.getByRole('heading', { level: 1 })).toBeHidden()
})
