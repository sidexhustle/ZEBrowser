import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { shell } from 'electron'

/** The ZE Browser icon as a file next to Start.bat, for shortcuts the user makes. */
export const PORTABLE_ICON = 'ZE Browser.ico'
export const DESKTOP_SHORTCUT = 'ZE Browser.lnk'

/** A problem with a shortcut that the user should read. */
export class ShortcutError extends Error {}

/**
 * Places `ZE Browser.ico` next to Start.bat (copied from the program folder, only when missing or
 * different). It ships inside the program folder because the updaters of 1.0–1.2 refuse update
 * archives with unknown files next to Start.bat.
 */
export function placePortableIcon(resourcesDir: string, portableRoot: string): boolean {
  const source = join(resourcesDir, PORTABLE_ICON)
  const target = join(portableRoot, PORTABLE_ICON)
  if (!existsSync(source)) return false
  if (existsSync(target) && readFileSync(target).equals(readFileSync(source))) return false
  copyFileSync(source, target)
  return true
}

/**
 * A desktop shortcut that starts this copy of ZE Browser directly, with its icon and its Windows
 * app identity (so a pinned taskbar button belongs to the running window). Creating it again
 * replaces it, e.g. after the folder was moved.
 */
export function createDesktopShortcut(options: { desktopDir: string; executable: string; appId: string }): { fileName: string } {
  if (process.platform !== 'win32') throw new ShortcutError('Desktop shortcuts are available on Windows only.')
  const path = join(options.desktopDir, DESKTOP_SHORTCUT)
  const created = shell.writeShortcutLink(path, existsSync(path) ? 'replace' : 'create', {
    target: options.executable,
    cwd: dirname(options.executable),
    description: 'ZE Browser — many accounts, one click away',
    icon: options.executable,
    iconIndex: 0,
    appUserModelId: options.appId,
  })
  if (!created) throw new ShortcutError('Windows could not create the shortcut on your desktop.')
  return { fileName: DESKTOP_SHORTCUT }
}
