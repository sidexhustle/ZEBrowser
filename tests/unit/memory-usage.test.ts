import { describe, expect, it } from 'vitest'
import { memoryUsage } from '@modules/performance/memory-usage'

describe('memoryUsage', () => {
  it('attributes page and frame processes to their account and the rest to shared processes', () => {
    const usage = memoryUsage(
      [
        { pid: 1, kilobytes: 100 * 1024 }, // browser process
        { pid: 2, kilobytes: 50 * 1024 }, // GPU
        { pid: 10, kilobytes: 200 * 1024 }, // account A page
        { pid: 11, kilobytes: 30 * 1024 }, // account A cross-site frame
        { pid: 20, kilobytes: 120 * 1024 }, // account B page
      ],
      [
        { accountId: 'a', pid: 10 },
        { accountId: 'a', pid: 10 }, // two frames in the same process count once
        { accountId: 'a', pid: 11 },
        { accountId: 'b', pid: 20 },
        { accountId: 'b', pid: 99 }, // a process that already ended is ignored
      ],
    )
    expect(usage.accounts).toEqual([
      { accountId: 'a', megabytes: 230, processes: 2 },
      { accountId: 'b', megabytes: 120, processes: 1 },
    ])
    expect(usage.sharedMegabytes).toBe(150)
    expect(usage.totalMegabytes).toBe(500)
  })

  it('reports everything as shared when no account is awake', () => {
    const usage = memoryUsage([{ pid: 1, kilobytes: 2048 }], [])
    expect(usage).toEqual({ accounts: [], sharedMegabytes: 2, totalMegabytes: 2 })
  })
})
