import { defineConfig } from 'vitest/config'
import { fromRoot } from './vite.shared.ts'

const alias = {
  '@core': fromRoot('src/core'),
  '@modules': fromRoot('src/modules'),
  '@infra': fromRoot('src/infrastructure'),
  '@': fromRoot('src/renderer'),
}
// Renderer helpers under test run outside both UI builds.
const define = { __ZE_DESKTOP__: 'false' }

/**
 * Unit tests: pure logic (core, modules, renderer helpers) — fast, no I/O.
 * Integration tests: real SQLite databases and files in disposable folders.
 */
export default defineConfig({
  test: {
    projects: [
      { define, resolve: { alias }, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'], environment: 'node' } },
      {
        define,
        resolve: { alias },
        test: { name: 'integration', include: ['tests/integration/**/*.test.ts'], environment: 'node', testTimeout: 30_000 },
      },
    ],
  },
})
