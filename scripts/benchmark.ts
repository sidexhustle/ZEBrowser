// `npm run test:performance`: repeatable local performance measurements of the real desktop app
// with synthetic accounts on the local test site. Results: docs/benchmarks/<date>-<cpu>.md and
// .json. Numbers depend on the machine; compare runs on the same computer only.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, release, totalmem } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { startTestSite } from '../tests/test-site/server.ts'

const ROOT = resolve(import.meta.dirname, '..')
const ACCOUNTS = 30
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
const p95 = (values: number[]) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * 0.95))]

function seed(dataDir: string, origin: string) {
  mkdirSync(dataDir, { recursive: true })
  const db = new DatabaseSync(join(dataDir, 'application.db'))
  db.exec(
    readFileSync(join(ROOT, 'src/infrastructure/persistence/migrations/0000_initial.sql'), 'utf8').replaceAll(
      '--> statement-breakpoint',
      '',
    ),
  )
  db.exec('PRAGMA user_version = 1')
  db.prepare("INSERT INTO groups (id, position, name, collapsed) VALUES ('grp-bench', 0, 'Benchmark', 0)").run()
  const account = db.prepare(
    "INSERT INTO accounts (id, group_id, position, name, home_url, site_id, color, avatar, icon, never_sleep, notifications) VALUES (?, 'grp-bench', ?, ?, ?, 'custom:127.0.0.1', 'blue', '{\"kind\":\"initials\"}', NULL, 0, 'all')",
  )
  for (let index = 1; index <= ACCOUNTS; index += 1)
    account.run(`acc-${index}`, index - 1, `Account ${String(index).padStart(2, '0')}`, `${origin}/heavy?acct=${index}`)
  db.prepare("INSERT INTO meta (key, value) VALUES ('initialized', '1'), ('lastAccountId', 'acc-1')").run()
  db.close()
}

async function memoryMb(app: ElectronApplication): Promise<number> {
  const kb = await app.evaluate(({ app: electronApp }) =>
    electronApp.getAppMetrics().reduce((sum, metric) => sum + metric.memory.workingSetSize, 0),
  )
  return Math.round(kb / 1024)
}

async function cpuPercent(app: ElectronApplication, seconds: number): Promise<number> {
  await app.evaluate(({ app: electronApp }) => electronApp.getAppMetrics())
  await sleep(seconds * 1000)
  const values = await app.evaluate(({ app: electronApp }) => electronApp.getAppMetrics().map((metric) => metric.cpu.percentCPUUsage))
  return Math.round(values.reduce((sum, value) => sum + value, 0) * 10) / 10
}

async function visibleMarker(app: ElectronApplication): Promise<string> {
  return app.evaluate(({ BrowserWindow }) => {
    const view = BrowserWindow.getAllWindows()[0]?.contentView.children.find((child) => child.getVisible()) as
      Electron.WebContentsView | undefined
    return view ? view.webContents.getURL() : ''
  })
}

async function select(app: ElectronApplication, ui: Page, index: number, waitForPage: boolean): Promise<number> {
  const started = performance.now()
  await ui.locator('[data-account-id]', { hasText: `Account ${String(index).padStart(2, '0')}` }).click()
  for (;;) {
    const url = await visibleMarker(app)
    if (url.includes(`acct=${index}`)) {
      if (!waitForPage) break
      const ready = await app.evaluate(({ webContents }, marker) => {
        const contents = webContents.getAllWebContents().find((item) => item.getURL().includes(marker))
        return contents
          ? contents.executeJavaScript('document.body?.dataset.ready === "1"').then((value: unknown) => value === true)
          : false
      }, `acct=${index}`)
      if (ready) break
    }
    await sleep(2)
  }
  return performance.now() - started
}

async function main() {
  const site = await startTestSite()
  mkdirSync(join(ROOT, '.local'), { recursive: true })
  const dataDir = mkdtempSync(join(ROOT, '.local', 'bench-'))
  seed(dataDir, site.origin)
  const results: Record<string, number | string> = {}
  let app: ElectronApplication | null = null
  try {
    const launched = performance.now()
    app = await electron.launch({
      args: [ROOT],
      cwd: ROOT,
      env: { ...process.env, ZE_DATA_DIR: dataDir, ZE_TEST: '1', ZE_ADBLOCK_LISTS: site.url('/filters.txt') },
    })
    const ui = await app.firstWindow()
    await ui.locator('[data-account-id][aria-current="page"]').waitFor()
    for (;;) {
      if ((await visibleMarker(app)).includes('acct=1')) break
      await sleep(10)
    }
    results['Start-up to first page shown, 30 accounts configured (ms)'] = Math.round(performance.now() - launched)
    await sleep(3000)
    results['Memory after start, 1 of 30 accounts awake (MB)'] = await memoryMb(app)

    const wake: number[] = []
    for (let index = 2; index <= 12; index += 1) wake.push(await select(app, ui, index, true))
    results['Wake a sleeping account until its page is ready, median (ms)'] = Math.round(median(wake))
    await sleep(3000)
    results['Memory with 12 accounts awake (MB)'] = await memoryMb(app)
    results['Idle CPU with 12 accounts awake, all processes (% of one core, 10 s)'] = await cpuPercent(app, 10)

    const warm: number[] = []
    for (let round = 0; round < 60; round += 1) warm.push(await select(app, ui, (round % 12) + 1, false))
    results['Switch between awake accounts, click to page shown, median (ms)'] = Math.round(median(warm))
    results['Switch between awake accounts, 95th percentile (ms)'] = Math.round(p95(warm))
    results['Memory after 60 switches (MB)'] = await memoryMb(app)

    for (let index = 13; index <= ACCOUNTS; index += 1) await select(app, ui, index, true)
    await sleep(3000)
    results['Memory with all 30 accounts awake (MB)'] = await memoryMb(app)

    await select(app, ui, 1, false)
    await ui.evaluate(() =>
      (window as unknown as { ze: { invoke: (c: string, p: unknown) => Promise<unknown> } }).ze.invoke('account:sleepAllBackground', {}),
    )
    await sleep(4000)
    results['Memory after putting 29 background accounts to sleep (MB)'] = await memoryMb(app)

    const cycles: number[] = []
    for (let round = 0; round < 5; round += 1) {
      for (let index = 2; index <= 6; index += 1) cycles.push(await select(app, ui, index, true))
      await select(app, ui, 1, false)
      await ui.evaluate(() =>
        (window as unknown as { ze: { invoke: (c: string, p: unknown) => Promise<unknown> } }).ze.invoke('account:sleepAllBackground', {}),
      )
      await sleep(1500)
    }
    results['Sleep/wake cycles: 25 wakes, median wake (ms)'] = Math.round(median(cycles))
    await sleep(3000)
    results['Memory after 5 sleep/wake cycles of 5 accounts (MB)'] = await memoryMb(app)

    const crashStart = performance.now()
    await app.evaluate(({ webContents }) =>
      webContents
        .getAllWebContents()
        .find((item) => item.getURL().includes('acct=1'))
        ?.forcefullyCrashRenderer(),
    )
    await ui.getByTestId('state-crashed').waitFor()
    await ui.getByRole('button', { name: 'Reload page' }).click()
    for (;;) {
      const ready = await app.evaluate(({ webContents }) => {
        const contents = webContents.getAllWebContents().find((item) => item.getURL().includes('acct=1') && !item.isCrashed())
        return contents
          ? contents
              .executeJavaScript('document.body?.dataset.ready === "1"')
              .then((value: unknown) => value === true)
              .catch(() => false)
          : false
      })
      if (ready) break
      await sleep(10)
    }
    results['Crash: detect, show recovery page, reload until ready (ms)'] = Math.round(performance.now() - crashStart)

    for (let index = 2; index <= 6; index += 1) await select(app, ui, index, true)
    await sleep(2000)
    const before = await memoryMb(app)
    for (let index = 2; index <= 6; index += 1) {
      await ui.evaluate(
        (id) =>
          (window as unknown as { ze: { invoke: (c: string, p: unknown) => Promise<unknown> } }).ze.invoke('account:delete', {
            accountId: id,
          }),
        `acc-${index}`,
      )
    }
    await sleep(4000)
    results['Memory released by deleting 5 awake accounts (MB)'] = before - (await memoryMb(app))
  } finally {
    await app?.close().catch(() => {})
    await site.close()
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
  }

  const cpu = cpus()[0]?.model.trim() ?? 'unknown CPU'
  const environment = {
    date: new Date().toISOString(),
    cpu,
    cores: cpus().length,
    memoryGb: Math.round(totalmem() / 1024 ** 3),
    windows: release(),
    electron: '45.8.2',
    note: 'Synthetic local pages (3000 DOM nodes, live title); test mode disables background throttling. Compare runs on the same machine only.',
  }
  const folder = join(ROOT, 'docs', 'benchmarks')
  mkdirSync(folder, { recursive: true })
  const name = `${environment.date.slice(0, 10)}-${cpu
    .replace(/[^a-z0-9]+/giu, '-')
    .toLowerCase()
    .slice(0, 40)}`
  writeFileSync(join(folder, `${name}.json`), `${JSON.stringify({ environment, results }, null, 2)}\n`)
  const table = Object.entries(results)
    .map(([key, value]) => `| ${key} | ${value} |`)
    .join('\n')
  writeFileSync(
    join(folder, `${name}.md`),
    `# Benchmark ${environment.date.slice(0, 10)}\n\n- CPU: ${cpu} (${environment.cores} logical cores), ${environment.memoryGb} GB RAM\n- Windows ${environment.windows}, Electron ${environment.electron}\n- ${environment.note}\n\n| Measurement | Result |\n|---|---|\n${table}\n`,
  )
  console.log(table)
  console.log(`\nSaved docs/benchmarks/${name}.md`)
}

await main()
