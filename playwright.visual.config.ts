import { defineConfig } from '@playwright/test'

/**
 * Screenshots of the real desktop app for visual review (`npm run capture:desktop`, builds first).
 * Output: docs/screenshots/desktop-*.png. Uses synthetic accounts; only the local test site loads.
 */
export default defineConfig({
  testDir: './tests/visual',
  testMatch: '**/*.capture.ts',
  outputDir: './test-results/visual',
  workers: 1,
  timeout: 180_000,
  reporter: [['list']],
})
