import { defineConfig } from 'vite'
import { fromRoot, rendererConfig } from './vite.shared.ts'

/**
 * Browser-only "mock mode": the UI with synthetic accounts and simulated websites, for
 * UI review and UI tests (`npm run dev:ui`, `npm run test:ui`). Never part of the desktop app.
 */
export default defineConfig({
  ...rendererConfig('mock'),
  server: { port: 5173, host: '127.0.0.1' },
  preview: { port: 5199, host: '127.0.0.1', strictPort: true },
  build: { outDir: fromRoot('out/mock-ui'), emptyOutDir: true },
})
