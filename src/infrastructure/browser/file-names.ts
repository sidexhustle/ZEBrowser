import { existsSync } from 'node:fs'
import { basename, extname, join } from 'node:path'

/** Safe, unused file path in `folder`: "report.pdf" → "report (1).pdf" when the name is taken. */
export function uniquePath(folder: string, fileName: string, exists: (path: string) => boolean = existsSync): string {
  const safe =
    basename(fileName.replace(/\\/gu, '/'))
      .replace(/[<>:"/\\|?*\p{Cc}]/gu, '_')
      .replace(/^[. ]+|[. ]+$/gu, '')
      .trim() || 'download'
  const extension = extname(safe)
  const stem = safe.slice(0, safe.length - extension.length)
  let candidate = join(folder, safe)
  for (let counter = 1; exists(candidate); counter += 1) candidate = join(folder, `${stem} (${counter})${extension}`)
  return candidate
}
