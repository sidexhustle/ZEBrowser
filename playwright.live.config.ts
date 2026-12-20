import { defineConfig } from '@playwright/test'

/**
 * Post-publication check against the real GitHub Releases (`npm run release:check-live`, builds
 * first; Windows). Not part of `verify`: it needs the internet and a published release.
 */
export default defineConfig({
  testDir: './tests/live',
  testMatch: '**/*.check.ts',
  outputDir: './test-results/live',
  workers: 1,
  timeout: 900_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
})
