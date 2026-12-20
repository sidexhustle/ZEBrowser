import { defineConfig } from '@playwright/test'
import base from './playwright.ui.config'

/** `npm run capture:screens`: regenerates the mock-mode screenshots in docs/screenshots. */
export default defineConfig({ ...base, grep: /@capture/u, grepInvert: undefined })
