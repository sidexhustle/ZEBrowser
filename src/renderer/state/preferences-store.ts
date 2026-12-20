import { SIDEBAR_WIDTH, type ThemePreference } from '@core/domain/types'
import { useWorkspace } from './workspace-store'

export type { ThemePreference }

/**
 * Appearance preferences are part of the saved (and exported) settings: theme and sidebar width.
 */
export function useTheme(): ThemePreference {
  return useWorkspace((state) => state.settings.theme)
}

export function setTheme(theme: ThemePreference): void {
  useWorkspace.getState().updateSettings({ theme })
}

export function useSidebarWidth(): number {
  return useWorkspace((state) => state.settings.sidebarWidth)
}

export function setSidebarWidth(width: number): void {
  const rounded = Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, width)))
  if (rounded !== useWorkspace.getState().settings.sidebarWidth) useWorkspace.getState().updateSettings({ sidebarWidth: rounded })
}
