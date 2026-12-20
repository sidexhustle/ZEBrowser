import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin, UserConfig } from 'vite'

export const fromRoot = (path: string) => resolve(import.meta.dirname, path)

export const mainAliases = {
  '@core': fromRoot('src/core'),
  '@modules': fromRoot('src/modules'),
  '@infra': fromRoot('src/infrastructure'),
}

/** Content security policy of the built UI (the desktop app also sends it as a header). */
export const UI_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

/**
 * Records which npm packages end up in a build (`third-party-<name>.json` next to the bundle).
 * Packaging turns the list into THIRD-PARTY-NOTICES.txt with every package's licence text.
 */
export function bundledPackages(name: string): Plugin {
  return {
    name: 'ze-bundled-packages',
    apply: 'build',
    generateBundle(_options, bundle) {
      const folders = new Set<string>()
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue
        for (const id of output.moduleIds) {
          const path = id.replace(/^\0/u, '').replaceAll('\\', '/')
          const index = path.lastIndexOf('/node_modules/')
          if (index < 0) continue
          const rest = path.slice(index + '/node_modules/'.length).split('/')
          const packageName = rest[0]?.startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0]
          if (packageName) folders.add(`${path.slice(0, index)}/node_modules/${packageName}`)
        }
      }
      this.emitFile({ type: 'asset', fileName: `third-party-${name}.json`, source: `${JSON.stringify([...folders].sort(), null, 2)}\n` })
    },
  }
}

/** Adds the CSP to index.html in production builds (the dev server needs inline scripts). */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'ze-content-security-policy',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${UI_CONTENT_SECURITY_POLICY}" />`),
  }
}

/**
 * Renderer (React UI) settings shared by the Electron build and the browser mock mode. The target
 * becomes the compile-time constant `__ZE_DESKTOP__`; mock-only modules are excluded from the desktop build.
 */
export function rendererConfig(target: 'desktop' | 'mock'): UserConfig {
  return {
    root: fromRoot('src/renderer'),
    // Relative asset paths: the packaged app loads the UI from disk.
    base: './',
    plugins: [react(), tailwindcss(), contentSecurityPolicy(), ...(target === 'desktop' ? [bundledPackages('renderer')] : [])],
    define: { __ZE_DESKTOP__: JSON.stringify(target === 'desktop') },
    resolve: { alias: { '@': fromRoot('src/renderer'), '@core': fromRoot('src/core') } },
  }
}
