import { defineConfig } from '@playwright/test'

const PORT = 5199

/**
 * UI tests of the browser mock mode (synthetic accounts, simulated websites) in the installed
 * Microsoft Edge — the approved v0.1 prototype behaviour. `npm run test:ui`.
 */
export default defineConfig({
  testDir: './tests/ui',
  outputDir: './test-results/ui',
  workers: 2,
  // Screenshot capture rewrites docs/screenshots; it runs only through `npm run capture:screens`.
  grepInvert: /@capture/u,
  reporter: [['list']],
  use: { channel: 'msedge', baseURL: `http://127.0.0.1:${PORT}` },
  webServer: {
    command: 'npx vite build -c vite.mock.config.ts --logLevel warn && npx vite preview -c vite.mock.config.ts',
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
