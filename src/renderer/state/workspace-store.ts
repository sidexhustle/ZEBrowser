import { bridge } from '@/platform/bridge'
import { createDesktopWorkspaceStore } from '@/platform/desktop-workspace-store'

export { orderedAccounts, type AccountDraft, type WorkspaceActions, type WorkspaceState } from './workspace-types'

function desktopBridge() {
  if (!bridge) throw new Error('The desktop bridge is missing: the preload script did not run.')
  return bridge
}

/** The workspace store used by every UI component: the desktop app's, or the browser simulation. */
export const useWorkspace = __ZE_DESKTOP__
  ? createDesktopWorkspaceStore(desktopBridge())
  : (await import('@/mocks/mock-workspace-store')).createMockWorkspaceStore()
