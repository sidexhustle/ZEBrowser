import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { verifyReleaseArtifacts } from './release-artifacts.mjs'

const args = process.argv.slice(2)
const outputIndex = args.indexOf('--output-dir')
const output = resolve(outputIndex >= 0 ? args[outputIndex + 1] : 'release/verified')
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const manifest = await verifyReleaseArtifacts(output, version, args.includes('--for-publication'))
console.log(`Verified ${manifest.asset.name}: ${manifest.asset.size} bytes, SHA-256 ${manifest.asset.sha256}`)
if (manifest.source.dirty) console.log('Development build: not eligible for publication until built from a clean approved commit.')
