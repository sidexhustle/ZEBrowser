import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/** Only the generated portable folder may be replaced; never the release/dist roots. */
export function assertPackageTarget(output) {
  const portable = join(output, 'ZE Browser')
  if (!existsSync(portable)) return
  if (lstatSync(portable).isSymbolicLink()) throw new Error('The build target is a link. Choose a fresh --output-dir.')
  const allowed = new Set(['app', 'tools', 'Start.bat', 'Update.bat', 'README.txt', 'VERSION.txt'])
  const unexpected = readdirSync(portable).filter((name) => !allowed.has(name) || lstatSync(join(portable, name)).isSymbolicLink())
  if (unexpected.length)
    throw new Error(
      `Build target contains personal or unknown files (${unexpected.join(', ')}). Choose a fresh --output-dir; nothing was deleted.`,
    )
}
