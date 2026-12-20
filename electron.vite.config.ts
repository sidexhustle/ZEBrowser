import { defineConfig } from 'electron-vite'
import { bundledPackages, fromRoot, mainAliases, rendererConfig } from './vite.shared.ts'

/**
 * Build of the desktop app: main process (src/bootstrap/main.ts and everything it imports),
 * preload bridge and React UI. All libraries are bundled, so the packaged app needs no node_modules.
 */
export default defineConfig({
  main: {
    plugins: [bundledPackages('main')],
    resolve: { alias: mainAliases },
    build: {
      outDir: fromRoot('out/main'),
      rolldownOptions: { input: { index: fromRoot('src/bootstrap/main.ts') } },
    },
  },
  preload: {
    plugins: [bundledPackages('preload')],
    resolve: { alias: { '@core': fromRoot('src/core') } },
    build: {
      outDir: fromRoot('out/preload'),
      // Sandboxed preload scripts must be CommonJS.
      rolldownOptions: {
        input: {
          index: fromRoot('src/preload/index.ts'),
          notifications: fromRoot('src/preload/notifications.ts'),
          logins: fromRoot('src/preload/logins.ts'),
        },
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    ...rendererConfig('desktop'),
    build: {
      outDir: fromRoot('out/renderer'),
      rolldownOptions: { input: fromRoot('src/renderer/index.html') },
    },
  },
})
