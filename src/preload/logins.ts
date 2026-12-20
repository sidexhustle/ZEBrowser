/// <reference lib="dom" />
import { ipcRenderer } from 'electron'
import { LOGIN_CHANNELS, type LoginFillRequest } from '@core/ipc/login-channels'

/**
 * Saved passwords in website pages. Runs isolated from the page's own scripts and exposes nothing
 * to them. The main process registers only the main frame of HTTPS pages of an account; this
 * script then reports whether a sign-in form is shown, reports a submitted sign-in (so the app can
 * offer to save it), and fills or reads the form only when the main process asks after the user
 * chose that in the app's toolbar.
 */
const token: unknown = ipcRenderer.sendSync(LOGIN_CHANNELS.ready)
if (typeof token === 'string') start(token)

function start(token: string): void {
  // The native setter (not one a page script might have replaced on the element itself).
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
  const USERNAME_TYPES = new Set(['text', 'email', 'tel'])
  const USERNAME_HINT = /user|e-?mail|login|phone|account|identifier/iu
  const BUTTON = 'button, input[type="submit"], input[type="image"], input[type="button"], [role="button"]'

  const visible = (element: Element): boolean => {
    const box = element.getBoundingClientRect()
    if (box.width < 2 || box.height < 2) return false
    const style = getComputedStyle(element)
    return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.05
  }
  const usable = (input: HTMLInputElement) => !input.disabled && !input.readOnly && visible(input)
  const passwordFields = (scope: ParentNode = document) =>
    [...scope.querySelectorAll<HTMLInputElement>('input[type="password"]')].filter(usable)

  /** The username field belonging to a password field: the closest one before it in its form. */
  const usernameFor = (password: HTMLInputElement): HTMLInputElement | null => {
    const scope: ParentNode = password.form ?? document
    const before = [...scope.querySelectorAll<HTMLInputElement>('input')].filter(
      (input) =>
        USERNAME_TYPES.has(input.type) &&
        usable(input) &&
        Boolean(input.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING),
    )
    const hinted = before.filter((input) => /username|email/iu.test(input.autocomplete) || USERNAME_HINT.test(`${input.name} ${input.id}`))
    return hinted.at(-1) ?? before.at(-1) ?? null
  }

  /** A filled password field of the form, or of the page when it has exactly one (forms built without <form>). */
  const filledPassword = (form: HTMLFormElement | null): HTMLInputElement | null => {
    const fields = passwordFields(form ?? document)
    if (!form && fields.length !== 1) return null
    return fields.find((field) => field.value.length > 0) ?? null
  }

  let last = { key: '', at: 0 }
  const submitted = (form: HTMLFormElement | null) => {
    const password = filledPassword(form)
    if (!password || password.value.length > 1024) return
    const username = (usernameFor(password)?.value ?? '').trim()
    if (username.length > 256) return
    const key = `${username}\u0000${password.value}`
    if (key === last.key && Date.now() - last.at < 5000) return
    last = { key, at: Date.now() }
    ipcRenderer.send(LOGIN_CHANNELS.submitted, { token, username, password: password.value })
  }

  // Only real user actions count (events created by page scripts are not trusted).
  window.addEventListener(
    'submit',
    (event) => {
      if (event.isTrusted && event.target instanceof HTMLFormElement) submitted(event.target)
    },
    true,
  )
  window.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return
      const button = event.target.closest(BUTTON)
      if (!button) return
      const form = button instanceof HTMLButtonElement || button instanceof HTMLInputElement ? button.form : button.closest('form')
      // In a form only its submit buttons count (not e.g. "show password"); without a form, any button
      // counts when the page has exactly one password field (sign-ins sent by script).
      const submits =
        (button instanceof HTMLButtonElement && button.type === 'submit') ||
        (button instanceof HTMLInputElement && (button.type === 'submit' || button.type === 'image'))
      if (form && !submits) return
      submitted(form)
    },
    true,
  )
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.isTrusted && event.key === 'Enter' && event.target instanceof HTMLInputElement) submitted(event.target.form)
    },
    true,
  )

  // Whether a sign-in form is shown: on load, and after changes of the page (debounced).
  let present: boolean | null = null
  const report = (force = false) => {
    const now = passwordFields().length > 0
    if (now === present && !force) return
    present = now
    ipcRenderer.send(LOGIN_CHANNELS.form, { token, present: now })
  }
  let timer = 0
  const schedule = () => {
    if (!timer)
      timer = window.setTimeout(() => {
        timer = 0
        report()
      }, 400)
  }
  document.addEventListener('DOMContentLoaded', () => {
    report(true)
    new MutationObserver(schedule).observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['type', 'style', 'class', 'hidden', 'disabled'],
    })
  })
  window.addEventListener('load', () => report(true))

  /** Sets a value the way typing does, so pages built with React and similar notice it. */
  const type = (input: HTMLInputElement, value: string) => {
    input.focus()
    if (nativeValue?.set) nativeValue.set.call(input, value)
    else input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  ipcRenderer.on(LOGIN_CHANNELS.fill, (_event, request: LoginFillRequest) => {
    let ok = false
    // The main process checked the page; this checks again that the document is still on that website.
    if (request && typeof request.password === 'string' && location.origin === request.origin) {
      const fields = passwordFields()
      const password = fields.find((field) => field.autocomplete === 'current-password') ?? fields[0]
      if (password) {
        // The user chose this login in the toolbar: its username replaces whatever the field holds.
        const username = usernameFor(password)
        if (username && request.username) type(username, request.username)
        type(password, request.password)
        ok = true
      }
    }
    ipcRenderer.send(LOGIN_CHANNELS.reply, { token, requestId: String(request?.requestId ?? ''), ok })
  })

  ipcRenderer.on(LOGIN_CHANNELS.collect, (_event, request: { requestId: string }) => {
    const password = passwordFields().find((field) => field.value.length > 0 && field.value.length <= 1024)
    const username = password ? (usernameFor(password)?.value ?? '').trim().slice(0, 256) : ''
    ipcRenderer.send(LOGIN_CHANNELS.reply, {
      token,
      requestId: String(request?.requestId ?? ''),
      ok: password !== undefined,
      ...(password ? { username, password: password.value } : {}),
    })
  })
}
