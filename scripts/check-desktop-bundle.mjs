// Fails when browser mock-mode code (synthetic accounts, simulated websites) reaches the desktop UI
// bundle. The ids of the synthetic accounts exist only in src/renderer/mocks/datasets.ts.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function mockMarkers() {
  const source = readFileSync(resolve('src/renderer/mocks/datasets.ts'), 'utf8')
  const ids = [...source.matchAll(/\bid: '((?:so|fo|ig|li)-[a-z-]+)'/gu)].map((match) => match[1])
  // Guards against a vacuous check after the dataset changes shape.
  if (ids.length < 8) throw new Error(`Expected synthetic account ids in datasets.ts, found ${ids.length}.`)
  return ids
}

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })
}

export function assertDesktopBundleHasNoMockCode(rendererDir = resolve('out/renderer')) {
  const markers = mockMarkers()
  const leaked = files(rendererDir).flatMap((file) => {
    const text = readFileSync(file, 'utf8')
    // Minifiers may emit string literals with any quote character, including template backticks.
    return markers
      .filter((marker) => ['"', "'", '`'].some((quote) => text.includes(`${quote}${marker}${quote}`)))
      .map((marker) => `${file}: ${marker}`)
  })
  if (leaked.length > 0) throw new Error(`Mock-mode code reached the desktop UI bundle:\n${leaked.join('\n')}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  assertDesktopBundleHasNoMockCode(process.argv[2] ? resolve(process.argv[2]) : undefined)
  console.log('The desktop UI bundle contains no mock-mode code.')
}
