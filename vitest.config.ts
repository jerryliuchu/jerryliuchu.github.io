import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // The physics and game tests simulate thousands of honest and cheating runs; on a busy CI machine some take
    // several seconds, which is fine for a check that runs once per build.
    testTimeout: 30_000,
  },
})
