// Writes the licence notices of every npm package bundled into the desktop app. The packages are
// recorded at build time by the `bundledPackages` plugin (vite.shared.ts) as out/*/third-party-*.json.
// Electron's and Chromium's own licences are added by electron-builder (LICENSE.electron.txt,
// LICENSES.chromium.html in app\).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const LICENSE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/iu

function bundledFolders(outDir) {
  const folders = new Set()
  for (const target of ['main', 'preload', 'renderer']) {
    const list = join(outDir, target, `third-party-${target}.json`)
    if (!existsSync(list)) throw new Error(`Missing ${list}: build with electron-vite first.`)
    for (const folder of JSON.parse(readFileSync(list, 'utf8'))) folders.add(folder)
  }
  return [...folders]
}

/** npm repository fields come as URLs or shorthands ("owner/repo", "github:owner/repo", ssh). */
function sourceAddress(repository, manifest) {
  const value = (repository ?? '').trim()
  if (/^(github:)?[\w.-]+\/[\w.-]+$/u.test(value)) return `https://github.com/${value.replace(/^github:/u, '')}`
  const url = value
    .replace(/^git\+/u, '')
    .replace(/^(ssh:\/\/)?git@github\.com[:/]/u, 'https://github.com/')
    .replace(/^git:\/\//u, 'https://')
    .replace(/\.git$/u, '')
  return url.startsWith('https://') ? url : (manifest.homepage ?? `https://www.npmjs.com/package/${manifest.name}`)
}

function describe(folder) {
  const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
  const licenceFiles = readdirSync(folder)
    .filter((name) => LICENSE_FILE.test(name))
    .sort()
  const texts = licenceFiles.map((name) => readFileSync(join(folder, name), 'utf8').trim())
  const licence = typeof manifest.license === 'string' ? manifest.license : (manifest.license?.type ?? 'see package')
  const repository = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url
  return { name: manifest.name, version: manifest.version, licence, source: sourceAddress(repository, manifest), texts }
}

/** Returns the number of packages listed. */
export function writeThirdPartyNotices(destination, outDir = resolve('out')) {
  const packages = bundledFolders(outDir)
    .map(describe)
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
  const unique = packages.filter(
    (item, index) => index === 0 || item.name !== packages[index - 1].name || item.version !== packages[index - 1].version,
  )
  const sections = unique.map((item) =>
    [
      `${item.name} ${item.version} — ${item.licence}`,
      `Source: ${item.source}`,
      '-'.repeat(72),
      item.texts.length > 0 ? item.texts.join('\n\n') : '(The package ships no separate licence file.)',
    ].join('\n'),
  )
  writeFileSync(
    destination,
    [
      'ZE Browser — third-party software',
      '=================================',
      '',
      'ZE Browser includes the following open-source packages, unmodified. Their source code is',
      'available at the address shown for each package. Electron and Chromium licences are in',
      'LICENSE.electron.txt and LICENSES.chromium.html in this folder. ZE Browser itself is',
      'licensed under the MIT License (LICENSE.txt).',
      '',
      ...sections.flatMap((section) => [section, '', '']),
    ].join('\n'),
  )
  return unique.length
}
