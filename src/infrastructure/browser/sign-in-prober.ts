/// <reference lib="dom" />
import { BrowserWindow, type WebContents } from 'electron'
import { isWebUrl } from '@core/domain/navigation'
import { readSignIn, SIGN_IN_LABEL, SIGN_OUT_LABEL, type SignInFinding, type SignInSignals } from '@core/domain/sign-in'
import type { AccountId } from '@core/domain/types'
import type { SignInProbe } from '@modules/sign-in/sign-in-check'
import type { AccountSessions } from './account-sessions'

const POLL_MS = 500
/** A page that still loads after this long is stopped, so what it already shows can be read. */
const STOP_LOADING_MS = 20_000
const TIMEOUT_MS = 30_000
/** Longest wait for one look at the page (Electron waits for the page to finish loading). */
const LOOK_TIMEOUT_MS = 2000
/** An isolated world of its own: website scripts can neither see nor change what is read. */
const ISOLATED_WORLD = 1114

const unknown = (reason: string): SignInFinding => ({ status: 'unknown', reason })
const TOO_SLOW = unknown('The website took too long to load.')
const CLOSED = unknown('The page was closed during the check.')

/** Runs inside the page (sent as source code), so it may use nothing from this file. It only reads. */
function collectSignals(signInSource: string, signOutSource: string): SignInSignals {
  const signIn = new RegExp(signInSource, 'iu')
  const signOut = new RegExp(signOutSource, 'iu')
  const visible = (element: Element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const roots: (Document | ShadowRoot)[] = [document]
  for (const root of roots) {
    for (const element of root.querySelectorAll('*')) if (element.shadowRoot && roots.length < 200) roots.push(element.shadowRoot)
  }
  const all = <T extends Element>(selector: string) => roots.flatMap((root) => [...root.querySelectorAll<T>(selector)])
  const labels = (element: Element) =>
    [element.textContent, element.getAttribute('aria-label'), element.getAttribute('title'), element.getAttribute('value')].map((text) =>
      (text ?? '').slice(0, 200).replace(/\s+/gu, ' ').trim(),
    )
  const controls = all(
    'a[href], button, summary, input[type="submit"], input[type="button"], [role="button"], [role="link"], [role="menuitem"]',
  )
  const labelled = (pattern: RegExp) => controls.filter((element) => labels(element).some((text) => pattern.test(text)))
  const signOuts = labelled(signOut)
  const frames = all<HTMLIFrameElement>('iframe[src]').filter((frame) => {
    const box = frame.getBoundingClientRect()
    return visible(frame) && box.width >= 200 && box.height >= 150 && /\/(?:log-?in|sign-?in)(?:[/?#.]|$)/iu.test(frame.src)
  })
  return {
    passwordForm: all<HTMLInputElement>('input[type="password"]').filter((field) => !field.disabled && visible(field)).length === 1,
    signInControl: frames.length > 0 || labelled(signIn).some(visible),
    signOutControl: signOuts.some(visible) ? 'visible' : signOuts.length > 0 ? 'hidden' : 'none',
    hasContent: (document.body?.innerText ?? '').trim().length >= 20,
  }
}
const COLLECT = `(${collectSignals.toString()})(${JSON.stringify(SIGN_IN_LABEL)}, ${JSON.stringify(SIGN_OUT_LABEL)})`

/** The page decides what it shows, so only the expected values are taken from the answer. */
function readSignals(value: unknown): SignInSignals | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  return {
    passwordForm: raw.passwordForm === true,
    signInControl: raw.signInControl === true,
    signOutControl: raw.signOutControl === 'visible' || raw.signOutControl === 'hidden' ? raw.signOutControl : 'none',
    hasContent: raw.hasContent === true,
  }
}

/**
 * Looks at an account's website for the sign-in check: at its open page if it has one (some
 * websites disconnect a page when the account opens a second one), otherwise at its home page in a
 * hidden window that closes afterwards. Nothing is typed, clicked or sent, and a hidden page can
 * ask no questions, save no files, open no windows and play no sound.
 */
export class SignInProber implements SignInProbe {
  /** Hidden pages by web contents id, with a way to end their check. */
  private readonly hidden = new Map<number, { window: BrowserWindow; end: (finding: SignInFinding) => void }>()

  constructor(
    private readonly deps: {
      sessions: AccountSessions
      /** A loaded page of the account on this website, if one is open. */
      openPage: (accountId: AccountId, homeUrl: string) => { contents: WebContents; httpStatus: number } | undefined
      pageReset: (contentsId: number) => void
      pageGone: (contentsId: number) => void
    },
  ) {}

  /** A hidden page of the check (it gets no permissions, downloads or notifications). */
  owns(contents: WebContents): boolean {
    return this.hidden.has(contents.id)
  }

  /** A hidden page tried to download a file instead of showing a page. */
  downloadRefused(contents: WebContents): void {
    this.hidden.get(contents.id)?.end(unknown('The website address downloads a file instead of showing a page.'))
  }

  async probe(accountId: AccountId, homeUrl: string, signal: AbortSignal): Promise<SignInFinding> {
    if (signal.aborted) return CLOSED
    if (!isWebUrl(homeUrl)) return unknown('The website address is not valid.')
    const open = this.deps.openPage(accountId, homeUrl)
    return open ? this.observe(open.contents, homeUrl, signal, null, open.httpStatus) : this.observeHidden(accountId, homeUrl, signal)
  }

  private async observeHidden(accountId: AccountId, homeUrl: string, signal: AbortSignal): Promise<SignInFinding> {
    const window = new BrowserWindow({
      show: false,
      width: 1280,
      height: 800,
      skipTaskbar: true,
      focusable: false,
      title: 'ZE Browser sign-in check',
      webPreferences: {
        session: this.deps.sessions.get(accountId),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        devTools: false,
        disableDialogs: true,
        backgroundThrottling: false,
        // A sign-in page may ask for a passkey as soon as it loads, which opens a Windows dialog.
        disableBlinkFeatures: 'WebAuth',
      },
    })
    const contents = window.webContents
    const { id } = contents
    const close = () => {
      if (!this.hidden.delete(id)) return
      this.deps.pageGone(id)
      // Not close(): the page must not be able to delay it.
      if (!window.isDestroyed()) window.destroy()
    }
    contents.setAudioMuted(true)
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => {
      if (!isWebUrl(event.url)) event.preventDefault()
    })
    contents.on('did-navigate', () => this.deps.pageReset(id))
    signal.addEventListener('abort', close, { once: true })
    try {
      const ended = new Promise<SignInFinding>((end) => this.hidden.set(id, { window, end }))
      const observed = this.observe(contents, homeUrl, signal, ended)
      contents.loadURL(homeUrl).catch(() => {
        // Reported through 'did-fail-load'.
      })
      return await observed
    } finally {
      signal.removeEventListener('abort', close)
      close()
    }
  }

  /** Looks at the page until it has said the same for long enough. `ended`: a hidden page finished early. */
  private observe(
    contents: WebContents,
    homeUrl: string,
    signal: AbortSignal,
    ended: Promise<SignInFinding> | null,
    httpStatus = 0,
  ): Promise<SignInFinding> {
    return new Promise((resolve) => {
      const started = Date.now()
      let settled = false
      let stopped = false
      let status = httpStatus
      let documents = 0
      let last: { key: string; since: number; finding: SignInFinding; evidence: boolean } | null = null
      let timer: NodeJS.Timeout | null = null

      const finish = (finding: SignInFinding) => {
        if (settled) return
        settled = true
        if (timer) clearTimeout(timer)
        signal.removeEventListener('abort', closed)
        if (!contents.isDestroyed()) {
          contents.removeListener('did-navigate', navigated)
          contents.removeListener('did-fail-load', failed)
          contents.removeListener('render-process-gone', crashed)
          contents.removeListener('destroyed', closed)
        }
        resolve(finding)
      }
      const navigated = (_event: unknown, _url: string, code: number) => {
        documents += 1
        status = code
      }
      const failed = (_event: unknown, code: number, _description: string, _url: string, isMainFrame: boolean) => {
        // -3: replaced by another navigation, or stopped here.
        if (isMainFrame && code !== -3) finish(unknown('The website could not be loaded.'))
      }
      const crashed = () => finish(unknown('The page crashed.'))
      const closed = () => finish(CLOSED)
      contents.on('did-navigate', navigated)
      contents.on('did-fail-load', failed)
      contents.on('render-process-gone', crashed)
      contents.on('destroyed', closed)
      signal.addEventListener('abort', closed, { once: true })
      void ended?.then(finish)

      /** Not asking to sign in means nothing when the website answered with an error or was cut short. */
      const conclude = (finding: SignInFinding, evidence: boolean): SignInFinding => {
        if (evidence || finding.status !== 'no-request') return finding
        if (status === 401) return { status: 'signed-out' }
        if (status >= 400) return unknown(`The website answered with an error (${status}).`)
        return stopped ? TOO_SLOW : finding
      }

      let pending: Promise<SignInSignals | null> | null = null
      const look = async () => {
        // A look can outlast its turn while the page loads; it is awaited again, never doubled.
        pending ??= contents
          .executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [{ code: COLLECT }])
          .then(readSignals)
          // The page was replaced while it was read.
          .catch(() => null)
          .finally(() => (pending = null))
        const signals = await Promise.race([pending, new Promise<null>((next) => setTimeout(() => next(null), LOOK_TIMEOUT_MS))])
        if (settled) return
        const now = Date.now()
        const reading = signals && readSignIn(signals, contents.getURL(), homeUrl)
        if (!reading) last = null
        else {
          const key = `${documents} ${reading.finding.status} ${reading.evidence} ${reading.settleMs}`
          if (last?.key !== key) last = { key, since: now, finding: reading.finding, evidence: reading.evidence }
          if (now - last.since >= reading.settleMs) return finish(conclude(last.finding, last.evidence))
        }
        if (now - started >= TIMEOUT_MS) return finish(last?.evidence ? last.finding : TOO_SLOW)
        if (ended && !stopped && now - started >= STOP_LOADING_MS && contents.isLoadingMainFrame()) {
          stopped = true
          contents.stop()
        }
        timer = setTimeout(() => void look(), POLL_MS)
      }
      timer = setTimeout(() => void look(), 0)
    })
  }

  dispose(): void {
    for (const { end } of [...this.hidden.values()]) end(CLOSED)
    for (const { window } of this.hidden.values()) if (!window.isDestroyed()) window.destroy()
  }
}
