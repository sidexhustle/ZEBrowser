import { defineConfig } from '@playwright/test'

/**
 * End-to-end tests of the real desktop app (`npm run test:e2e`, builds first). Runs serially:
 * each test starts its own app instance with a disposable data folder and drives real
 * WebContentsViews against the local test site (tests/test-site).
 */
export default defineConfig({
  testDir: './tests',
  testMatch: ['**/e2e/**/*.spec.ts', '**/security/**/*.spec.ts'],
  outputDir: './test-results/e2e',
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: 0,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
})
