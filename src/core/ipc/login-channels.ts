/**
 * Messages between website pages (the login preload, isolated from page scripts) and the main
 * process. Separate from the privileged UI bridge; nothing is exposed to the page itself.
 */
export const LOGIN_CHANNELS = {
  /** Page → main (synchronous): registers the document; answers a token, or null when refused. */
  ready: 'ze:login-ready',
  /** Page → main: whether the page shows a sign-in form ({ token, present }). */
  form: 'ze:login-form',
  /** Page → main: a sign-in was submitted ({ token, username, password }). */
  submitted: 'ze:login-submitted',
  /** Main → page: fill a saved login (FillRequest). */
  fill: 'ze:login-fill',
  /** Main → page: report what is typed in the sign-in form ({ requestId }). */
  collect: 'ze:login-collect',
  /** Page → main: answer to fill or collect (Reply). */
  reply: 'ze:login-reply',
} as const

export interface LoginFillRequest {
  requestId: string
  /** The page fills only when it is still on exactly this origin. */
  origin: string
  username: string
  password: string
}

export interface LoginReply {
  token: string
  requestId: string
  ok: boolean
  username?: string
  password?: string
}
