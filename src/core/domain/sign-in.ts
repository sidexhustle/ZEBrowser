import { hostOf } from './navigation'
import type { AccountId } from './types'

/** What a page shows about being signed in (read by the app, never by website scripts). */
export interface SignInSignals {
  /** Exactly one visible password field (two or more: a form to change a password or register). */
  passwordForm: boolean
  /** A visible link or button labelled "Log in", "Sign in" …, or a large embedded sign-in page. */
  signInControl: boolean
  /** A link or button labelled "Log out", "Sign out" …; menus often keep it hidden until opened. */
  signOutControl: 'visible' | 'hidden' | 'none'
  /** The page shows readable text (not a blank page or a splash screen). */
  hasContent: boolean
}

/**
 * `signed-out`: the page asks to sign in. `no-request`: it does not (normally: signed in).
 * `unknown`: nothing can be said, for the given reason.
 */
export type SignInFinding = { status: 'signed-out' | 'no-request' } | { status: 'unknown'; reason: string }

export type SignInResult = SignInFinding & { accountId: AccountId }

/** The sign-in check shown in Settings; kept in memory only. */
export interface SignInCheckState {
  status: 'idle' | 'running' | 'done' | 'stopped'
  /** Accounts in the running (or latest) check, and how many of them are finished. */
  total: number
  checked: number
  results: SignInResult[]
  finishedAt: number | null
}

export const NO_SIGN_IN_CHECK: SignInCheckState = { status: 'idle', total: 0, checked: 0, results: [], finishedAt: null }

/**
 * Labels of sign-in and sign-out controls, matched against the whole trimmed label. Common
 * languages only, no website-specific rules. Kept as sources: they also run inside the page.
 */
const SIGN_IN_WORDS =
  'log ?-?in|sign ?-?in|đăng nhập|anmelden|einloggen|se connecter|connexion|iniciar sesión|acceder|entrar|iniciar sessão|fazer login|accedi|inloggen|zaloguj się|войти|вход|oturum aç|giriş yap|masuk|เข้าสู่ระบบ|ログイン|サインイン|로그인|登录|登入|登錄'
const SIGN_OUT_WORDS =
  'log ?-?out|log ?-?off|sign ?-?out|đăng xuất|abmelden|ausloggen|se déconnecter|déconnexion|cerrar sesión|sair|terminar sessão|esci|disconnetti|uitloggen|wyloguj się|выйти|выход|oturumu kapat|çıkış yap|keluar|ออกจากระบบ|ログアウト|サインアウト|로그아웃|退出登录|退出|登出'
export const SIGN_IN_LABEL = `^(?:${SIGN_IN_WORDS})(?:\\s*[/|&,]\\s*.{1,40}|\\s+(?:or|and|now|here|with|using|by|via|hoặc|bằng|mit|avec|con|com|oder|ou|o)(?:\\s.{1,40})?|\\s+to\\s(?!another|other|a different|add).{1,40})?$`
export const SIGN_OUT_LABEL = `^(?:${SIGN_OUT_WORDS})(?:\\s.{1,60})?$`

const SIGN_IN_SEGMENT = /^(?:log-?_?in|sign-?_?in|signon|sso|dang-?nhap)(?:\.\w{1,5})?$/iu
const SIGN_IN_HOST = /^(?:auth|login|signin|sso)\./iu
/** Sign-in services of other websites, but on the account's own website also its settings or a country ("id."). */
const ACCOUNT_HOST = /^(?:accounts?|idp?)\./iu

/** The part of a host name a website owns ("mail.example.co.uk" → "example.co.uk"); approximate. */
function siteOf(host: string): string {
  if (!/[a-z]/iu.test(host) || host.includes(':')) return host
  const labels = host.toLowerCase().split('.')
  const second = labels.at(-2) ?? ''
  const countrySuffix = (labels.at(-1) ?? '').length === 2 && /^(?:com?|net|org|gov|edu|ac)$/u.test(second)
  return labels.slice(countrySuffix ? -3 : -2).join('.')
}

export function isSameSite(first: string, second: string): boolean {
  return siteOf(hostOf(first)) === siteOf(hostOf(second))
}

/** An address that is a sign-in page by its path ("/login", "/#/signin") or its host after leaving the website. */
export function isSignInAddress(url: string, homeUrl: string): boolean {
  let page: URL
  try {
    page = new URL(url)
    // The account's own address says nothing when the page stayed on it.
    const home = new URL(homeUrl)
    if (page.host === home.host && page.pathname === home.pathname && page.hash === home.hash) return false
  } catch {
    return false
  }
  const route = /^#!?\//u.test(page.hash) ? page.hash.split('?')[0] : ''
  if (`${page.pathname}/${route}`.split('/').some((segment) => SIGN_IN_SEGMENT.test(segment))) return true
  if (hostOf(url) === hostOf(homeUrl)) return false
  return SIGN_IN_HOST.test(page.hostname) || (ACCOUNT_HOST.test(page.hostname) && !isSameSite(url, homeUrl))
}

/**
 * What the page says right now and how long it must keep saying so before it counts: websites
 * often redirect, or replace a loading page, after the first load. `evidence` is false when the
 * finding only rests on the page not asking. Null: nothing to go by yet.
 */
export function readSignIn(
  signals: SignInSignals,
  pageUrl: string,
  homeUrl: string,
): { finding: SignInFinding; settleMs: number; evidence: boolean } | null {
  if (signals.signOutControl === 'visible') return { finding: { status: 'no-request' }, settleMs: 1000, evidence: true }
  if (signals.passwordForm) return { finding: { status: 'signed-out' }, settleMs: 1500, evidence: true }
  const atSignIn = isSignInAddress(pageUrl, homeUrl)
  if ((atSignIn || signals.signInControl) && signals.signOutControl === 'hidden') {
    return { finding: { status: 'unknown', reason: 'The page offers both signing in and signing out.' }, settleMs: 3000, evidence: true }
  }
  // Some websites pass through their sign-in address and come back on their own.
  if (atSignIn) return { finding: { status: 'signed-out' }, settleMs: 5000, evidence: true }
  if (signals.signInControl) return { finding: { status: 'signed-out' }, settleMs: 3000, evidence: true }
  if (!signals.hasContent) return null
  if (!isSameSite(pageUrl, homeUrl)) {
    return {
      finding: { status: 'unknown', reason: `The website address leads to another website (${hostOf(pageUrl)}).` },
      settleMs: 5000,
      evidence: false,
    }
  }
  // For example a page with only a QR code to sign in; or simply the account's settings.
  if (signals.signOutControl === 'none' && hostOf(pageUrl) !== hostOf(homeUrl) && ACCOUNT_HOST.test(hostOf(pageUrl))) {
    return {
      finding: { status: 'unknown', reason: `The website shows ${hostOf(pageUrl)}, which may be its sign-in page.` },
      settleMs: 5000,
      evidence: false,
    }
  }
  return { finding: { status: 'no-request' }, settleMs: 5000, evidence: false }
}
