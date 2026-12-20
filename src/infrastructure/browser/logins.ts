import { randomUUID } from 'node:crypto'
import { ipcMain, webContents as allWebContents, type IpcMainEvent, type Session, type WebContents } from 'electron'
import { z } from 'zod'
import { LOGIN_LIMITS, loginOrigin } from '@core/domain/logins'
import { hostOf } from '@core/domain/navigation'
import type { PromptInfo } from '@core/ipc/contract'
import { LOGIN_CHANNELS, type LoginFillRequest } from '@core/ipc/login-channels'
import { LoginError, type LoginStore } from '../persistence/login-store'
import type { Logger } from '../platform/logger'

type SaveLoginPrompt = Extract<PromptInfo, { kind: 'save-login' }>

interface RegisteredPage {
  accountId: string
  origin: string
  token: string
}

interface PendingPrompt {
  info: SaveLoginPrompt
  password: string
  contentsId: number
  timer: NodeJS.Timeout
}

const PROMPT_TTL_MS = 5 * 60 * 1000
const REPLY_TIMEOUT_MS = 3000
const PROMPTS_PER_PAGE = 3

const token = z.string().min(1).max(64)
const formSchema = z.object({ token, present: z.boolean() }).strict()
const submittedSchema = z
  .object({ token, username: z.string().max(LOGIN_LIMITS.username), password: z.string().min(1).max(LOGIN_LIMITS.password) })
  .strict()
const replySchema = z
  .object({
    token,
    requestId: z.string().min(1).max(64),
    ok: z.boolean(),
    username: z.string().max(LOGIN_LIMITS.username).optional(),
    password: z.string().max(LOGIN_LIMITS.password).optional(),
  })
  .strict()
type Reply = z.infer<typeof replySchema>

/**
 * Saved passwords in website pages: registers the login preload of every account page, offers to
 * save a password after a sign-in, and fills or reads a sign-in form only when the user asks in
 * the app's toolbar. Pages are trusted only for their own account and exact HTTPS origin; a page
 * never receives a password of another account or website, and nothing is exposed to page scripts.
 */
export class LoginController {
  private readonly sessions = new Map<Session, string>()
  private readonly pages = new Map<number, RegisteredPage>()
  private readonly forms = new Set<number>()
  private readonly prompts = new Map<string, PendingPrompt>()
  private readonly replies = new Map<
    string,
    { contentsId: number; token: string; resolve: (reply: Reply | null) => void; timer: NodeJS.Timeout }
  >()

  constructor(
    private readonly deps: {
      store: LoginStore
      preload: string
      /** Automated tests only: the local test site runs on loopback HTTP. */
      allowLoopbackHttp: boolean
      offerToSave: () => boolean
      /** The account must be saved before a password referencing it is written. */
      beforeSave: () => void
      newPromptId: () => string
      tabOf: (contents: WebContents) => string | undefined
      /** The tab a question from these web contents belongs to (also for its sign-in popups). */
      questionTabOf: (contents: WebContents) => string | undefined
      log: Logger
      onChange: () => void
    },
  ) {
    ipcMain.on(LOGIN_CHANNELS.ready, this.ready)
    ipcMain.on(LOGIN_CHANNELS.form, this.form)
    ipcMain.on(LOGIN_CHANNELS.submitted, this.submitted)
    ipcMain.on(LOGIN_CHANNELS.reply, this.reply)
  }

  configure(ses: Session, accountId: string): void {
    this.sessions.set(ses, accountId)
    // The handshake refuses everything but the main frame of HTTPS pages (and loopback HTTP in tests).
    ses.registerPreloadScript({ type: 'frame', filePath: this.deps.preload, matches: ['https://*/*', 'http://*/*'] })
  }

  dispose(): void {
    for (const prompt of this.prompts.values()) clearTimeout(prompt.timer)
    this.prompts.clear()
    ipcMain.removeListener(LOGIN_CHANNELS.ready, this.ready)
    ipcMain.removeListener(LOGIN_CHANNELS.form, this.form)
    ipcMain.removeListener(LOGIN_CHANNELS.submitted, this.submitted)
    ipcMain.removeListener(LOGIN_CHANNELS.reply, this.reply)
  }

  /** Tabs whose page currently shows a sign-in form (the toolbar then offers saved passwords). */
  formTabs(): string[] {
    const tabs: string[] = []
    for (const id of this.forms) {
      const contents = allWebContents.fromId(id)
      const tabId = contents && !contents.isDestroyed() ? this.deps.tabOf(contents) : undefined
      if (tabId) tabs.push(tabId)
    }
    return tabs
  }

  promptList(): PromptInfo[] {
    return [...this.prompts.values()].map((prompt) => prompt.info)
  }

  owns(promptId: string): boolean {
    return this.prompts.has(promptId)
  }

  /** Answer to "Save password?": the password is written only after an explicit Save. */
  respond(promptId: string, save: boolean): void {
    const prompt = this.prompts.get(promptId)
    if (!prompt) return
    this.dropPrompt(promptId)
    this.deps.onChange()
    if (!save) return
    this.deps.beforeSave()
    const { accountId, origin, username } = prompt.info
    this.deps.store.save({ accountId, origin, username, password: prompt.password })
    // Older questions about the same login (other attempts or pages) are outdated now.
    this.dropPromptsFor(accountId, origin, username)
    this.deps.log.info(`saved a password for ${origin}`)
    this.deps.onChange()
  }

  /** Fills a saved login into the page's sign-in form (explicit toolbar action). */
  async fill(contents: WebContents, accountId: string, loginId: string): Promise<{ status: 'filled' | 'no-form' }> {
    const login = this.deps.store.get(loginId)
    if (!login || login.accountId !== accountId) throw new LoginError('This saved password does not belong to this account.')
    const page = this.registered(contents, accountId)
    if (!page || page.origin !== login.origin)
      throw new LoginError(`This page is not ${hostOf(login.origin)}, so the password was not filled.`)
    const password = this.deps.store.password(login.id)
    const request: Omit<LoginFillRequest, 'requestId'> = { origin: login.origin, username: login.username, password }
    const reply = await this.request(contents, page, LOGIN_CHANNELS.fill, request)
    return { status: reply?.ok ? 'filled' : 'no-form' }
  }

  /** Saves what is typed in the page's sign-in form (explicit toolbar action). */
  async saveFromPage(
    contents: WebContents,
    accountId: string,
  ): Promise<{ status: 'saved' | 'updated' | 'unchanged' | 'no-password'; username?: string }> {
    const page = this.registered(contents, accountId)
    if (!page) throw new LoginError('Passwords can be saved only on secure (HTTPS) websites.')
    if (!this.deps.store.canStore()) throw new LoginError('Windows cannot encrypt passwords for this user, so passwords are not saved.')
    const reply = await this.request(contents, page, LOGIN_CHANNELS.collect, {})
    if (!reply?.ok || !reply.password) return { status: 'no-password' }
    const username = (reply.username ?? '').trim()
    this.deps.beforeSave()
    const status = this.deps.store.save({ accountId, origin: page.origin, username, password: reply.password })
    this.dropPromptsFor(accountId, page.origin, username)
    this.deps.onChange()
    return { status, username }
  }

  /** The password of a saved login, for Show and Copy in the app's own Settings and toolbar. */
  reveal(loginId: string): string {
    const login = this.deps.store.get(loginId)
    if (!login) throw new LoginError('This saved password no longer exists.')
    const password = this.deps.store.password(loginId)
    this.deps.log.info(`a saved password was shown or copied for ${login.origin}`)
    return password
  }

  delete(loginId: string): void {
    this.deps.store.delete(loginId)
    this.deps.onChange()
  }

  /** The page started another document: its sign-in form is gone (prompts stay for the sign-in). */
  pageReset(contentsId: number): void {
    if (this.forms.delete(contentsId)) this.deps.onChange()
  }

  pageGone(contentsId: number): void {
    this.pages.delete(contentsId)
    this.forms.delete(contentsId)
    for (const [id, prompt] of this.prompts) if (prompt.contentsId === contentsId) this.dropPrompt(id)
    for (const [requestId, pending] of this.replies) {
      if (pending.contentsId !== contentsId) continue
      clearTimeout(pending.timer)
      this.replies.delete(requestId)
      pending.resolve(null)
    }
  }

  forgetAccount(accountId: string): void {
    for (const [id, prompt] of this.prompts) if (prompt.info.accountId === accountId) this.dropPrompt(id)
    this.deps.store.forgetAccount(accountId)
  }

  /** Removes every pending question about one login (account, website and username), on all pages. */
  private dropPromptsFor(accountId: string, origin: string, username: string): void {
    for (const [id, prompt] of this.prompts) {
      if (prompt.info.accountId === accountId && prompt.info.origin === origin && prompt.info.username === username) this.dropPrompt(id)
    }
  }

  private dropPrompt(id: string): void {
    const prompt = this.prompts.get(id)
    if (!prompt) return
    clearTimeout(prompt.timer)
    this.prompts.delete(id)
  }

  /** The page's registered document, if it is still the main frame on that exact origin. */
  private registered(contents: WebContents, accountId: string): RegisteredPage | null {
    const page = this.pages.get(contents.id)
    if (!page || contents.isDestroyed() || page.accountId !== accountId || this.sessions.get(contents.session) !== accountId) return null
    const frame = contents.mainFrame
    const origin = loginOrigin(frame.url, this.deps.allowLoopbackHttp)
    return origin === page.origin && frame.origin === page.origin ? page : null
  }

  private request(contents: WebContents, page: RegisteredPage, channel: string, payload: object): Promise<Reply | null> {
    const requestId = randomUUID()
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.replies.delete(requestId)
        resolve(null)
      }, REPLY_TIMEOUT_MS)
      this.replies.set(requestId, { contentsId: contents.id, token: page.token, resolve, timer })
      contents.mainFrame.send(channel, { requestId, ...payload })
    })
  }

  /** A message from a registered document: same page, main frame, token and exact origin. */
  private sender(event: IpcMainEvent, value: string): RegisteredPage | null {
    const page = this.pages.get(event.sender.id)
    const frame = event.senderFrame
    if (!page || page.token !== value || !frame || frame !== event.sender.mainFrame) return null
    if (this.sessions.get(event.sender.session) !== page.accountId) return null
    const origin = loginOrigin(frame.url, this.deps.allowLoopbackHttp)
    return origin === page.origin && frame.origin === page.origin ? page : null
  }

  private readonly ready = (event: IpcMainEvent) => {
    const accountId = this.sessions.get(event.sender.session)
    const frame = event.senderFrame
    const origin = frame ? loginOrigin(frame.url, this.deps.allowLoopbackHttp) : null
    if (!accountId || !frame || frame !== event.sender.mainFrame || !origin || frame.origin !== origin) {
      // Other frames, insecure pages and non-account sessions get nothing.
      event.returnValue = null
      return
    }
    const page: RegisteredPage = { accountId, origin, token: randomUUID() }
    this.pages.set(event.sender.id, page)
    this.forms.delete(event.sender.id)
    event.returnValue = page.token
  }

  private readonly form = (event: IpcMainEvent, value: unknown) => {
    const parsed = formSchema.safeParse(value)
    if (!parsed.success || !this.sender(event, parsed.data.token)) return
    const had = this.forms.has(event.sender.id)
    if (parsed.data.present) this.forms.add(event.sender.id)
    else this.forms.delete(event.sender.id)
    if (had !== parsed.data.present) this.deps.onChange()
  }

  private readonly submitted = (event: IpcMainEvent, value: unknown) => {
    const parsed = submittedSchema.safeParse(value)
    const page = parsed.success ? this.sender(event, parsed.data.token) : null
    if (!parsed.success || !page || !this.deps.offerToSave() || !this.deps.store.canStore()) return
    const username = parsed.data.username.trim()
    // A newer sign-in replaces older questions about the same login (e.g. a mistyped attempt).
    const before = this.prompts.size
    this.dropPromptsFor(page.accountId, page.origin, username)
    const existing = this.deps.store.find(page.accountId, page.origin, username)
    try {
      if (existing?.readable && this.deps.store.password(existing.id) === parsed.data.password) {
        if (this.prompts.size !== before) this.deps.onChange()
        return
      }
    } catch {
      // Unreadable here: offer to save it again.
    }
    // A page cannot pile up questions.
    const remaining = [...this.prompts.entries()].filter(([, prompt]) => prompt.contentsId === event.sender.id)
    for (const [id] of remaining.slice(0, Math.max(0, remaining.length - (PROMPTS_PER_PAGE - 1)))) this.dropPrompt(id)
    const tabId = this.deps.questionTabOf(event.sender)
    const info: SaveLoginPrompt = {
      id: this.deps.newPromptId(),
      kind: 'save-login',
      accountId: page.accountId,
      origin: page.origin,
      username,
      update: existing !== undefined,
      ...(tabId ? { tabId } : {}),
    }
    const timer = setTimeout(() => {
      this.dropPrompt(info.id)
      this.deps.onChange()
    }, PROMPT_TTL_MS)
    this.prompts.set(info.id, { info, password: parsed.data.password, contentsId: event.sender.id, timer })
    this.deps.onChange()
  }

  private readonly reply = (event: IpcMainEvent, value: unknown) => {
    const parsed = replySchema.safeParse(value)
    if (!parsed.success) return
    const pending = this.replies.get(parsed.data.requestId)
    if (!pending || pending.contentsId !== event.sender.id || pending.token !== parsed.data.token) return
    if (!this.sender(event, parsed.data.token)) return
    clearTimeout(pending.timer)
    this.replies.delete(parsed.data.requestId)
    pending.resolve(parsed.data)
  }
}
