import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertPublicationReady, releaseFileNames, releaseManifestSchema } from '../src/core/domain/releases.ts'

export async function hashFile(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

function sourceState() {
  try {
    const dirty =
      execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().length > 0
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return { commit: dirty ? null : commit, dirty }
  } catch {
    // Source ZIPs can still be built, but cannot claim to be a clean publishable Git revision.
    return { commit: null, dirty: true }
  }
}

export async function writeReleaseArtifacts(output, version) {
  const names = releaseFileNames(version)
  const zip = join(output, names.zip)
  const manifest = releaseManifestSchema.parse({
    format: 'ze-browser-release',
    formatVersion: 1,
    version,
    platform: 'win32',
    architecture: 'x64',
    asset: { name: names.zip, size: statSync(zip).size, sha256: await hashFile(zip) },
    source: sourceState(),
  })
  const file = join(output, names.manifest)
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`)
  writeFileSync(join(output, 'SHA256SUMS'), `${manifest.asset.sha256} *${names.zip}\n${await hashFile(file)} *${names.manifest}\n`)
  return manifest
}

export async function verifyReleaseArtifacts(output, version, publication = false) {
  const names = releaseFileNames(version)
  const file = join(output, names.manifest)
  if (statSync(file).size > 16 * 1024) throw new Error('Release manifest is too large.')
  const manifest = releaseManifestSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
  if (manifest.version !== version) throw new Error('Package and manifest versions differ.')
  const zip = join(output, names.zip)
  if (manifest.asset.size !== statSync(zip).size || manifest.asset.sha256 !== (await hashFile(zip)))
    throw new Error('Portable ZIP checksum or size differs.')
  const expected = `${manifest.asset.sha256} *${names.zip}\n${await hashFile(file)} *${names.manifest}\n`
  if (readFileSync(join(output, 'SHA256SUMS'), 'utf8') !== expected) throw new Error('SHA256SUMS does not match the release artifacts.')
  if (publication) assertPublicationReady(manifest)
  return manifest
}
