import { useCallback, useEffect, useRef, useState } from 'react'
import { bridge } from '@/platform/bridge'

/** A shown password hides itself again after this time. */
const HIDE_AFTER_MS = 30_000

/** Reads the password of a saved login from the encrypted store (main process), on request only. */
export async function readPassword(loginId: string): Promise<string> {
  return (await bridge!.invoke('logins:reveal', { loginId })).password
}

/**
 * Passwords the user chose to see (Show). They are kept only in this component's memory, hidden
 * again after 30 seconds, by Hide, or when the component goes away.
 */
export function useRevealedPasswords() {
  const [shown, setShown] = useState<Record<string, string>>({})
  const timers = useRef(new Map<string, number>())

  const hide = useCallback((loginId: string) => {
    window.clearTimeout(timers.current.get(loginId))
    timers.current.delete(loginId)
    setShown((current) => {
      const next = { ...current }
      delete next[loginId]
      return next
    })
  }, [])

  const hideAll = useCallback(() => {
    for (const timer of timers.current.values()) window.clearTimeout(timer)
    timers.current.clear()
    setShown({})
  }, [])

  const toggle = useCallback(
    async (loginId: string) => {
      if (shown[loginId] !== undefined) {
        hide(loginId)
        return
      }
      const password = await readPassword(loginId)
      setShown((current) => ({ ...current, [loginId]: password }))
      window.clearTimeout(timers.current.get(loginId))
      timers.current.set(
        loginId,
        window.setTimeout(() => hide(loginId), HIDE_AFTER_MS),
      )
    },
    [shown, hide],
  )

  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const timer of pending.values()) window.clearTimeout(timer)
    }
  }, [])

  return { shown, toggle, hideAll }
}
