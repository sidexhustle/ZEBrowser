import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const manifest = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8')) as { version: string }

/** Version of the app under test (package.json). */
export const APP_VERSION = manifest.version

/** A stable version newer than the app under test, offered by the local release fixtures. */
export const NEXT_VERSION = (() => {
  const [major, minor, patch] = APP_VERSION.split(/[.+-]/u).map(Number)
  return `${major}.${minor}.${patch + 1}`
})()
