import { z } from 'zod'

export const RELEASE_REPOSITORY = 'sidexhustle/ZEBrowser'
export const MAX_RELEASE_BYTES = 1024 * 1024 * 1024
const VERSION =
  /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/u

export class ReleaseValidationError extends Error {}

/** GitHub's download CDN hosts that release assets redirect to. */
export const RELEASE_CDN_HOSTS: ReadonlySet<string> = new Set([
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
  'github-releases.githubusercontent.com',
])

export const LATEST_RELEASE_API_URL = `https://api.github.com/repos/${RELEASE_REPOSITORY}/releases/latest`

/**
 * Addresses the updater may contact — the first request and every redirect hop: HTTPS only, no
 * credentials or ports, the fixed release API, this repository's release downloads, GitHub's CDN.
 */
export function isTrustedUpdateUrl(url: URL): boolean {
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false
  if (url.hostname === 'api.github.com') return url.toString() === LATEST_RELEASE_API_URL
  if (url.hostname === 'github.com') return url.pathname.startsWith(`/${RELEASE_REPOSITORY}/releases/download/`)
  return RELEASE_CDN_HOSTS.has(url.hostname)
}

export function parseVersion(value: string) {
  const match = value.length <= 128 ? VERSION.exec(value) : null
  if (!match || match[4]?.split('.').some((part) => /^\d+$/u.test(part) && part.length > 1 && part.startsWith('0'))) {
    throw new ReleaseValidationError('The release version is not supported.')
  }
  return { numbers: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease: match[4]?.split('.') ?? [] }
}

export function compareVersions(left: string, right: string): number {
  const a = parseVersion(left),
    b = parseVersion(right)
  for (let index = 0; index < 3; index += 1) {
    if (a.numbers[index] !== b.numbers[index]) return a.numbers[index] > b.numbers[index] ? 1 : -1
  }
  if (a.prerelease.length === 0 || b.prerelease.length === 0) {
    return a.prerelease.length === b.prerelease.length ? 0 : a.prerelease.length === 0 ? 1 : -1
  }
  for (let index = 0; index < Math.max(a.prerelease.length, b.prerelease.length); index += 1) {
    const x = a.prerelease[index],
      y = b.prerelease[index]
    if (x === undefined || y === undefined) return x === y ? 0 : x === undefined ? -1 : 1
    if (x === y) continue
    const nx = /^\d+$/u.test(x),
      ny = /^\d+$/u.test(y)
    if (nx && ny) return BigInt(x) > BigInt(y) ? 1 : -1
    if (nx !== ny) return nx ? -1 : 1
    return x > y ? 1 : -1
  }
  return 0
}

const versionSchema = z
  .string()
  .max(128)
  .refine((value) => {
    try {
      parseVersion(value)
      return true
    } catch {
      return false
    }
  }, 'Unsupported release version')

export function releaseFileNames(version: string) {
  parseVersion(version)
  return { zip: `ZE-Browser-${version}-portable-win-x64.zip`, manifest: `ZE-Browser-${version}-release.json` }
}

export const releaseManifestSchema = z
  .object({
    format: z.literal('ze-browser-release'),
    formatVersion: z.literal(1),
    version: versionSchema,
    platform: z.literal('win32'),
    architecture: z.literal('x64'),
    asset: z
      .object({
        name: z.string().max(200),
        size: z.number().int().positive().max(MAX_RELEASE_BYTES),
        sha256: z.string().regex(/^[a-f0-9]{64}$/u),
      })
      .strict(),
    source: z
      .object({
        commit: z
          .string()
          .regex(/^[a-f0-9]{40}$/u)
          .nullable(),
        dirty: z.boolean(),
      })
      .strict(),
  })
  .strict()
  .refine((manifest) => manifest.asset.name === `ZE-Browser-${manifest.version}-portable-win-x64.zip`, 'Artifact name and version differ')
export type ReleaseManifest = z.infer<typeof releaseManifestSchema>

const assetSchema = z.object({
  name: z.string().max(200),
  size: z.number().int().positive().max(MAX_RELEASE_BYTES),
  browser_download_url: z.string().url().max(2048),
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
})
const githubReleaseSchema = z.object({
  tag_name: z.string().max(129),
  draft: z.boolean(),
  prerelease: z.boolean(),
  html_url: z.string().url().max(2048),
  assets: z.array(assetSchema).max(100),
})
export interface ReleaseAsset {
  name: string
  size: number
  url: string
  sha256: string
}
export interface PublishedRelease {
  version: string
  tag: string
  notesUrl: string
  zip: ReleaseAsset
  manifest: ReleaseAsset
}

export function parsePublishedRelease(value: unknown): PublishedRelease {
  const parsed = githubReleaseSchema.safeParse(value)
  if (!parsed.success) throw new ReleaseValidationError('GitHub returned incomplete or invalid release information.')
  const release = parsed.data
  const version = release.tag_name.startsWith('v') ? release.tag_name.slice(1) : release.tag_name
  if (release.draft || release.prerelease || parseVersion(version).prerelease.length > 0) {
    throw new ReleaseValidationError('This is not a published stable release.')
  }
  const names = releaseFileNames(version)
  const base = `https://github.com/${RELEASE_REPOSITORY}/releases`
  if (release.html_url !== `${base}/tag/${release.tag_name}`)
    throw new ReleaseValidationError('The release is not from the official repository.')
  const take = (name: string): ReleaseAsset => {
    const matches = release.assets.filter((asset) => asset.name === name)
    const asset = matches.length === 1 ? matches[0] : undefined
    if (!asset || asset.browser_download_url !== `${base}/download/${release.tag_name}/${name}`) {
      throw new ReleaseValidationError('The release has no trusted compatible Windows artifact.')
    }
    return { name, size: asset.size, url: asset.browser_download_url, sha256: asset.digest.slice(7) }
  }
  return { version, tag: release.tag_name, notesUrl: release.html_url, zip: take(names.zip), manifest: take(names.manifest) }
}

export function validateReleaseManifest(value: unknown, release: PublishedRelease): ReleaseManifest {
  const parsed = releaseManifestSchema.safeParse(value)
  if (
    !parsed.success ||
    parsed.data.version !== release.version ||
    parsed.data.asset.name !== release.zip.name ||
    parsed.data.asset.size !== release.zip.size ||
    parsed.data.asset.sha256 !== release.zip.sha256
  ) {
    throw new ReleaseValidationError('The release manifest does not match the Windows download.')
  }
  return parsed.data
}

export function assertPublicationReady(manifest: ReleaseManifest): void {
  if (parseVersion(manifest.version).prerelease.length > 0 || !manifest.source.commit || manifest.source.dirty) {
    throw new ReleaseValidationError('Publishing requires a stable version built from a clean approved Git commit.')
  }
}
