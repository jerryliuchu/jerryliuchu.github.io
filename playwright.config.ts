import { defineConfig, devices } from '@playwright/test'

const PORT = 4175

/**
 * End-to-end tests in Google Chrome against a production build compiled with the test hooks (window.__lab). WebGL
 * runs on SwiftShader (software), so frame rates here say nothing about real devices; the tests check behavior and the
 * draw-call and triangle budgets instead.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    channel: 'chrome',
    trace: 'retain-on-failure',
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: `npm run build:e2e && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } }, testIgnore: /mobile\.spec/ },
    {
      name: 'phone',
      testMatch: /mobile\.spec/,
      use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', channel: 'chrome' },
    },
  ],
})
