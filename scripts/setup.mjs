// `npm run setup`: installs the locked dependencies and the Electron runtime (downloaded on
// demand by Electron 45+). Run with Windows Node.js; from WSL use scripts/win-npm.sh.
import { execSync } from 'node:child_process'

if (process.platform !== 'win32') {
  console.error('ZE Browser is developed with Windows Node.js (the app is a Windows program).')
  console.error('From WSL run:  scripts/win-npm.sh run setup')
  process.exit(1)
}
const run = (command) => execSync(command, { stdio: 'inherit' })
run('npm ci --no-audit --no-fund')
run('node node_modules/electron/install.js')
console.log('\nSetup complete. Next: npm run dev (desktop app) or npm run dev:ui (UI with sample data in the browser).')
