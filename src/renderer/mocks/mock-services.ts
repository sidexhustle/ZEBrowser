import type { BrowserEngine, ConfigStore, FileService, PageLoadResult, Services, StoredWorkspace } from './contracts'
import { hostOf } from '@core/domain/navigation'
import { CRASH_HOST, isAudibleUrl, titleForUrl, UNAVAILABLE_HOST } from './page-catalog'

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Simulated engine: no real web content; produces mock page results with realistic latency. */
export class MockBrowserEngine implements BrowserEngine {
  async loadPage(_accountId: string, url: string, options: { adblock: boolean }): Promise<PageLoadResult> {
    await delay(220 + Math.random() * 380)
    const host = hostOf(url)
    if (host === UNAVAILABLE_HOST || host.endsWith('.invalid')) {
      return { state: 'unavailable', title: host }
    }
    if (host === CRASH_HOST) return { state: 'crashed', title: 'Page crashed' }
    return {
      state: 'ready',
      title: titleForUrl(url),
      audible: isAudibleUrl(url),
      blocked: options.adblock ? 3 + Math.floor(Math.random() * 18) : 0,
    }
  }

  async wakeAccount(): Promise<void> {
    await delay(700)
  }

  sleepAccount(): void {}

  deleteAccountData(): void {}
}

const STORAGE_KEY = 'ze-browser:workspace:v1'

/** Configuration in localStorage (the desktop app will use a file in the user profile). */
export class LocalConfigStore implements ConfigStore {
  load(): StoredWorkspace | null {
    try {
      const text = localStorage.getItem(STORAGE_KEY)
      return text ? (JSON.parse(text) as StoredWorkspace) : null
    } catch {
      return null
    }
  }

  save(data: StoredWorkspace): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  }

  clear(): void {
    localStorage.removeItem(STORAGE_KEY)
  }
}

/** Browser download/upload; the desktop app will use native save/open dialogs. */
export class BrowserFileService implements FileService {
  saveText(suggestedName: string, text: string): Promise<boolean> {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = suggestedName
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return Promise.resolve(true)
  }

  openText(accept: string): Promise<{ name: string; text: string } | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = accept
      input.onchange = async () => {
        const file = input.files?.[0]
        resolve(file ? { name: file.name, text: await file.text() } : null)
      }
      input.addEventListener('cancel', () => resolve(null))
      input.click()
    })
  }
}

export function createMockServices(): Services {
  return { engine: new MockBrowserEngine(), config: new LocalConfigStore(), files: new BrowserFileService() }
}
