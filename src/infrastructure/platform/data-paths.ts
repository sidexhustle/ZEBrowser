import { accessSync, constants, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/**
 * Where ZE Browser keeps personal data. Application files and personal data are always separate:
 *
 *   portable (packaged app)   <portable folder>/data      next to <portable folder>/app/ZE Browser.exe
 *   development (npm run dev) <repository>/.local/dev-data
 *   custom (tests, advanced)  --data-dir=<path> or ZE_DATA_DIR=<path>
 */
export type DataProfile = 'portable' | 'development' | 'custom'

export interface DataPaths {
  profile: DataProfile
  root: string
  /** SQLite database with groups, accounts, tabs and settings. */
  database: string
  /** Chromium user data: every account's login session lives in browser/Partitions/<account id>. */
  browser: string
  logs: string
  /** Automatic copies made before database upgrades and configuration imports. */
  backups: string
  /** Cached adblock filter lists. */
  adblock: string
}

export interface DataRootInput {
  argv: readonly string[]
  env: Readonly<Record<string, string | undefined>>
  isPackaged: boolean
  /** Path of the running executable (process.execPath). */
  exePath: string
  /** app.getAppPath(): the project folder during development. */
  appPath: string
}

export function resolveDataRoot(input: DataRootInput): { root: string; profile: DataProfile } {
  const flag = input.argv.find((arg) => arg.startsWith('--data-dir='))?.slice('--data-dir='.length)
  const custom = flag || input.env.ZE_DATA_DIR
  if (custom) return { root: resolve(custom), profile: 'custom' }
  if (input.isPackaged) return { root: resolve(dirname(input.exePath), '..', 'data'), profile: 'portable' }
  return { root: resolve(input.appPath, '.local', 'dev-data'), profile: 'development' }
}

export class DataFolderError extends Error {
  override readonly name = 'DataFolderError'
}

/** Creates the data folders, verifies they are writable and returns their canonical paths. */
export function prepareDataPaths(root: string, profile: DataProfile): DataPaths {
  try {
    mkdirSync(root, { recursive: true })
    const canonical = realpathSync.native(root)
    const probe = join(canonical, `.write-test-${process.pid}`)
    writeFileSync(probe, 'ok')
    rmSync(probe, { force: true })
    const paths: DataPaths = {
      profile,
      root: canonical,
      database: join(canonical, 'application.db'),
      browser: join(canonical, 'browser'),
      logs: join(canonical, 'logs'),
      backups: join(canonical, 'backups'),
      adblock: join(canonical, 'adblock'),
    }
    for (const folder of [paths.browser, paths.logs, paths.backups, paths.adblock]) mkdirSync(folder, { recursive: true })
    accessSync(paths.browser, constants.W_OK)
    return paths
  } catch (error) {
    throw new DataFolderError(
      `ZE Browser cannot write to its data folder:\n${root}\n\nMove the ZE Browser folder to a location where you can create files (for example Documents or a USB drive).`,
      { cause: error },
    )
  }
}
