// `npm run verify`: every automated check, in order, with a summary at the end.
// `npm run verify:release` additionally builds the portable app and smoke-tests it.
import { spawnSync } from 'node:child_process'

const release = process.argv.includes('--release')
const steps = [
  ...(release ? [['Personal-data guard', 'node scripts/check-package-target.mjs']] : []),
  ...(release
    ? [['PowerShell syntax', 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/check-powershell.ps1']]
    : []),
  ['Formatting', 'npx prettier --check .'],
  ['Lint and architecture boundaries', 'npm run lint'],
  ['Type check', 'npm run typecheck'],
  ['Unit tests', 'npm run test'],
  ['Integration tests', 'npm run test:integration'],
  ['End-to-end tests (desktop app)', 'npm run test:e2e'],
  ['UI tests (browser mock mode)', 'npm run test:ui'],
  ...(release ? [['Portable package + smoke test', 'npm run package -- --smoke-test']] : []),
]

const results = []
for (const [name, command] of steps) {
  console.log(`\n=== ${name}: ${command}`)
  const started = Date.now()
  const { status } = spawnSync(command, { stdio: 'inherit', shell: true })
  results.push({ name, ok: status === 0, seconds: Math.round((Date.now() - started) / 1000) })
  if (status !== 0) break
}
console.log('\nVerification summary')
for (const { name, ok, seconds } of results) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name} (${seconds}s)`)
for (const [name] of steps.slice(results.length)) console.log(`  SKIP  ${name} (an earlier step failed)`)
process.exit(results.every((result) => result.ok) && results.length === steps.length ? 0 : 1)
