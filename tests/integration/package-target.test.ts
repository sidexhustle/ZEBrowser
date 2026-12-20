import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'

it('refuses a used build target before building and keeps its data and unrelated release files', () => {
  const temp = mkdtempSync(join(tmpdir(), 'ze-package-guard-'))
  const output = join(temp, "Pr\u00fcf \u00d6rdner [test] & 100% ! '$")
  const data = join(output, 'ZE Browser', 'data')
  mkdirSync(data, { recursive: true })
  writeFileSync(join(data, 'application.db'), 'synthetic data: keep me')
  writeFileSync(join(output, 'unrelated.txt'), 'also keep me')
  try {
    const result = spawnSync(process.execPath, [resolve('scripts/package.mjs'), '--output-dir', output], {
      cwd: resolve(import.meta.dirname, '../..'),
      encoding: 'utf8',
      env: { ...process.env, npm_execpath: process.env.npm_execpath ?? 'unused-for-preflight' },
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('personal or unknown files')
    expect(readFileSync(join(data, 'application.db'), 'utf8')).toBe('synthetic data: keep me')
    expect(readFileSync(join(output, 'unrelated.txt'), 'utf8')).toBe('also keep me')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
