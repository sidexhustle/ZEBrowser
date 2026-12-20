import { Layers, MousePointerClick, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ZeLogo } from '@/features/browser/ZeLogo'
import { isDesktop, isMockMode } from '@/platform/bridge'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'

/** First launch: explains the idea and offers to add the first account, import a configuration or explore samples. */
export function WelcomeScreen() {
  const { setAccountDialog, openSettings } = useUi.getState()
  const { loadSample } = useWorkspace.getState()
  return (
    <main className="relative flex h-full items-center justify-center bg-canvas p-6" data-testid="welcome">
      {isDesktop && <div className="app-drag absolute inset-x-0 top-0 h-9" aria-hidden />}
      <div className="flex max-w-xl flex-col items-center gap-6 text-center">
        <ZeLogo size={56} />
        <div>
          <h1 className="text-[26px] leading-9 font-semibold">Welcome to ZE Browser</h1>
          <p className="pt-2 text-title text-fg-muted">
            Keep many accounts of the same websites open side by side — and switch between them with one click.
          </p>
        </div>
        <ul className="grid w-full grid-cols-3 gap-3 text-left text-label text-fg-muted">
          <li className="rounded-lg border border-line bg-raised p-3">
            <MousePointerClick className="mb-2 size-5 text-primary" />
            Every account is one click away in the sidebar.
          </li>
          <li className="rounded-lg border border-line bg-raised p-3">
            <Layers className="mb-2 size-5 text-primary" />
            Each account has its own login, tabs and history.
          </li>
          <li className="rounded-lg border border-line bg-raised p-3">
            <ShieldCheck className="mb-2 size-5 text-primary" />
            Built-in adblock for all accounts; data stays on this PC.
          </li>
        </ul>
        <div className="flex gap-2">
          <Button size="lg" onClick={() => setAccountDialog({ mode: 'create' })}>
            Add your first account
          </Button>
          {isDesktop && (
            <Button size="lg" variant="outline" onClick={() => openSettings('backup')}>
              Import a configuration…
            </Button>
          )}
          {isMockMode && (
            <Button size="lg" variant="outline" onClick={() => loadSample('default')}>
              Explore with sample accounts
            </Button>
          )}
        </div>
        <p className="text-label text-fg-subtle">
          {isMockMode
            ? 'Prototype: websites are simulated; nothing is signed in for real.'
            : 'Moving from another computer? Import the configuration you exported there — with its pictures and, if included, saved passwords.'}
        </p>
      </div>
    </main>
  )
}
