import { describe, expect, it } from 'vitest'
import { isSignInAddress, readSignIn, SIGN_IN_LABEL, SIGN_OUT_LABEL, type SignInFinding, type SignInSignals } from '@core/domain/sign-in'
import { SignInCheck } from '@modules/sign-in/sign-in-check'

const HOME = 'https://www.example.com/'
const signals = (patch: Partial<SignInSignals>): SignInSignals => ({
  passwordForm: false,
  signInControl: false,
  signOutControl: 'none',
  hasContent: true,
  ...patch,
})

describe('reading a page', () => {
  it('recognises labels of sign-in controls, but not text that only mentions signing in', () => {
    const signIn = new RegExp(SIGN_IN_LABEL, 'iu')
    for (const label of [
      'Log in',
      'LOGIN',
      'Sign in',
      'Sign in with Example',
      'Log in by phone number',
      'Log in or sign up',
      'Sign in / Register',
      'Đăng nhập',
      'ログイン',
    ])
      expect(signIn.test(label), label).toBe(true)
    for (const label of ['How to log in', 'Login history', 'Sign in to another account', 'Sign up', 'Blogging', ''])
      expect(signIn.test(label), label).toBe(false)
    const signOut = new RegExp(SIGN_OUT_LABEL, 'iu')
    for (const label of ['Log out', 'Sign out', 'Log out @example', 'Đăng xuất']) expect(signOut.test(label), label).toBe(true)
    expect(signOut.test('Sign out-of-date notice about something')).toBe(false)
  })

  it('recognises sign-in addresses by path or by the host of a sign-in service', () => {
    expect(isSignInAddress('https://www.example.com/i/flow/login?next=/', HOME)).toBe(true)
    expect(isSignInAddress('https://www.example.com/#/signin', HOME)).toBe(true)
    expect(isSignInAddress('https://accounts.example.net/v3/identifier', HOME)).toBe(true)
    expect(isSignInAddress('https://www.example.com/feed?from=/login', HOME)).toBe(false)
    expect(isSignInAddress('https://www.example.com/login-tips', HOME)).toBe(false)
    // On the account's own website: a country or the account's settings.
    expect(isSignInAddress('https://id.example.com/', HOME)).toBe(false)
    // The account's own address: the page did not send the user there.
    expect(isSignInAddress('https://id.example.com/login?x=1', 'https://id.example.com/login')).toBe(false)
  })

  it('decides from the strongest evidence and does not guess', () => {
    const status = (patch: Partial<SignInSignals>, url = HOME) => readSignIn(signals(patch), url, HOME)?.finding.status
    expect(status({ passwordForm: true })).toBe('signed-out')
    expect(status({ signInControl: true })).toBe('signed-out')
    expect(status({ passwordForm: true, signOutControl: 'visible' })).toBe('no-request')
    expect(status({ signInControl: true, signOutControl: 'hidden' })).toBe('unknown')
    expect(status({})).toBe('no-request')
    expect(status({}, 'https://m.example.com/feed')).toBe('no-request')
    expect(status({}, 'https://elsewhere.example/')).toBe('unknown')
    expect(status({}, 'https://account.example.com/')).toBe('unknown')
    expect(status({ signOutControl: 'hidden' }, 'https://account.example.com/')).toBe('no-request')
    expect(status({ signOutControl: 'hidden' }, 'https://www.example.com/login')).toBe('unknown')
    expect(status({ hasContent: false })).toBeUndefined()
  })
})

describe('SignInCheck', () => {
  function setup(count: number) {
    const accounts = Array.from({ length: count }, (_, index) => ({ id: `a${index + 1}`, homeUrl: `https://${index + 1}.example/` }))
    const probes = new Map<string, { signal: AbortSignal; end: (finding: SignInFinding) => void }>()
    const started: string[] = []
    const check = new SignInCheck({
      accounts: () => accounts,
      now: () => 1000,
      onChange: () => {},
      probe: {
        probe: (accountId, _homeUrl, signal) => {
          started.push(accountId)
          return new Promise((end) => probes.set(accountId, { signal, end }))
        },
      },
    })
    const answer = async (accountId: string, status: 'signed-out' | 'no-request' = 'signed-out') => {
      probes.get(accountId)!.end({ status })
      await new Promise((done) => setTimeout(done, 0))
    }
    return { accounts, probes, started, check, answer }
  }

  it('checks a few accounts at a time and lists the results in the order of the accounts', async () => {
    const { check, started, answer } = setup(4)
    check.start()
    check.start()
    expect(started).toEqual(['a1', 'a2', 'a3'])
    await answer('a3')
    expect(started).toEqual(['a1', 'a2', 'a3', 'a4'])
    expect(check.state()).toMatchObject({ status: 'running', checked: 1, total: 4 })
    await answer('a1', 'no-request')
    await answer('a2')
    await answer('a4')
    expect(check.state()).toEqual({
      status: 'done',
      total: 4,
      checked: 4,
      finishedAt: 1000,
      results: [
        { accountId: 'a1', status: 'no-request' },
        { accountId: 'a2', status: 'signed-out' },
        { accountId: 'a3', status: 'signed-out' },
        { accountId: 'a4', status: 'signed-out' },
      ],
    })
    // One account again: the other results stay.
    check.start('a2')
    await answer('a2', 'no-request')
    expect(check.state().results.map((result) => result.status)).toEqual(['no-request', 'no-request', 'signed-out', 'signed-out'])
  })

  it('never opens an account deleted while it waits, and closes the page of one deleted while it is checked', async () => {
    const { accounts, check, started, probes, answer } = setup(5)
    check.start()
    check.forget('a5')
    accounts.pop()
    check.forget('a1')
    expect(probes.get('a1')!.signal.aborted).toBe(true)
    accounts.shift()
    await answer('a1')
    await answer('a2')
    await answer('a3')
    await answer('a4')
    expect(started).not.toContain('a5')
    expect(check.state()).toMatchObject({ status: 'done', checked: 3, total: 3 })
    expect(check.state().results.map((result) => result.accountId)).toEqual(['a2', 'a3', 'a4'])
  })

  it('drops a result when the account gets another address, and keeps results when stopped', async () => {
    const { accounts, check, probes, answer } = setup(3)
    check.start()
    await answer('a1')
    await answer('a2')
    accounts[0].homeUrl = 'https://new.example/'
    check.reconcile()
    check.stop()
    expect(probes.get('a3')!.signal.aborted).toBe(true)
    await answer('a3')
    expect(check.state()).toMatchObject({ status: 'stopped', results: [{ accountId: 'a2', status: 'signed-out' }] })
  })
})
