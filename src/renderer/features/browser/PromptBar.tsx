import { ExternalLink, KeySquare, ShieldQuestion } from 'lucide-react'
import { useState } from 'react'
import { hostOf } from '@core/domain/navigation'
import { Button } from '@/components/ui/button'
import { bridge } from '@/platform/bridge'
import type { AccountSession } from '@core/domain/types'
import type { PromptInfo } from '@core/ipc/contract'
import { useBrowserState } from '@/platform/browser-state'
import { useFixedPageTarget } from '@/state/page-target'
import { useWorkspace } from '@/state/workspace-store'

/** A question of a tab shown in its own window: it is asked there, not in the main window. */
function isAskedElsewhere(prompt: PromptInfo, sessions: Record<string, AccountSession>): boolean {
  return prompt.tabId !== undefined && Boolean(sessions[prompt.accountId]?.tabs.some((tab) => tab.id === prompt.tabId && tab.detached))
}

/**
 * Questions about websites of the active account (in a tab window: of its tab): permission
 * requests (notifications, camera …), links that would open another application, and saving a
 * password after a sign-in. Nothing is allowed or saved without an answer.
 */
export function PromptBar() {
  const prompts = useBrowserState((state) => state.prompts)
  const activeAccountId = useWorkspace((state) => state.activeAccountId)
  const sessions = useWorkspace((state) => state.sessions)
  const fixed = useFixedPageTarget()
  const [remember, setRemember] = useState(true)
  const prompt = prompts.find((item) =>
    fixed ? item.tabId === fixed.tabId : item.accountId === activeAccountId && !isAskedElsewhere(item, sessions),
  )
  if (!prompt) return null
  const respond = (allow: boolean) => void bridge?.invoke('prompt:respond', { promptId: prompt.id, allow, remember })
  const site = hostOf(prompt.origin)
  return (
    <div
      className="flex min-h-10 shrink-0 items-center gap-3 border-b border-line bg-raised px-3 py-1.5 text-ui"
      role="alertdialog"
      aria-label="Website request"
      data-testid="prompt-bar"
    >
      {prompt.kind === 'permission' ? (
        <>
          <ShieldQuestion className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1">
            <b className="font-semibold">{site}</b> wants to {prompt.description}.
          </span>
          <label className="flex shrink-0 items-center gap-1.5 text-label text-fg-muted">
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
            Remember for this website
          </label>
          <Button size="sm" onClick={() => respond(true)} data-testid="prompt-allow">
            Allow
          </Button>
          <Button size="sm" variant="outline" onClick={() => respond(false)} data-testid="prompt-block">
            Block
          </Button>
        </>
      ) : prompt.kind === 'save-login' ? (
        <>
          <KeySquare className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            {prompt.update ? 'Update the saved password' : 'Save the password'}
            {prompt.username ? (
              <>
                {' '}
                for <b className="font-semibold">{prompt.username}</b>
              </>
            ) : null}{' '}
            on <b className="font-semibold">{site}</b> in this account?
          </span>
          <Button size="sm" onClick={() => respond(true)} data-testid="prompt-allow">
            {prompt.update ? 'Update password' : 'Save password'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => respond(false)} data-testid="prompt-block">
            Not now
          </Button>
        </>
      ) : (
        <>
          <ExternalLink className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            <b className="font-semibold">{site || 'This page'}</b> wants to open a{' '}
            <b className="font-semibold">{prompt.protocol.replace(/:$/u, '')}</b> link in another application:{' '}
            <span className="text-fg-muted">{prompt.url}</span>
          </span>
          <Button size="sm" onClick={() => respond(true)} data-testid="prompt-allow">
            Open
          </Button>
          <Button size="sm" variant="outline" onClick={() => respond(false)} data-testid="prompt-block">
            Cancel
          </Button>
        </>
      )}
    </div>
  )
}
