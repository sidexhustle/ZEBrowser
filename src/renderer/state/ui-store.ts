import { create } from 'zustand'
import type { AccountId, GroupId } from '@core/domain/types'

export type SettingsSection =
  | 'general'
  | 'appearance'
  | 'accounts'
  | 'groups'
  | 'performance'
  | 'privacy'
  | 'permissions'
  | 'notifications'
  | 'shortcuts'
  | 'backup'
  | 'passwords'
  | 'about'

export type AccountDialog = { mode: 'create'; groupId?: GroupId } | { mode: 'edit'; accountId: AccountId } | null

export interface Toast {
  id: number
  message: string
  tone: 'info' | 'success' | 'error'
}

interface UiState {
  settingsOpen: boolean
  settingsSection: SettingsSection
  accountDialog: AccountDialog
  deleteAccountId: AccountId | null
  clearDataAccountId: AccountId | null
  deleteGroupId: GroupId | null
  filterOpen: boolean
  /** Set by a settings form with unsaved changes; asked before leaving it. */
  hasUnsavedChanges: boolean
  toasts: Toast[]
  openSettings: (section?: SettingsSection) => void
  closeSettings: () => void
  setAccountDialog: (dialog: AccountDialog) => void
  setDeleteAccount: (accountId: AccountId | null) => void
  setClearDataAccount: (accountId: AccountId | null) => void
  setDeleteGroup: (groupId: GroupId | null) => void
  setFilterOpen: (open: boolean) => void
  setUnsavedChanges: (dirty: boolean) => void
  toast: (message: string, tone?: Toast['tone']) => void
  dismissToast: (id: number) => void
}

let toastId = 0

/** Transient UI state (not saved). */
export const useUi = create<UiState>()((set) => ({
  settingsOpen: false,
  settingsSection: 'general',
  accountDialog: null,
  deleteAccountId: null,
  clearDataAccountId: null,
  deleteGroupId: null,
  filterOpen: false,
  hasUnsavedChanges: false,
  toasts: [],
  openSettings: (section) => set((state) => ({ settingsOpen: true, settingsSection: section ?? state.settingsSection })),
  closeSettings: () => set({ settingsOpen: false, hasUnsavedChanges: false }),
  setAccountDialog: (accountDialog) => set({ accountDialog }),
  setDeleteAccount: (deleteAccountId) => set({ deleteAccountId }),
  setClearDataAccount: (clearDataAccountId) => set({ clearDataAccountId }),
  setDeleteGroup: (deleteGroupId) => set({ deleteGroupId }),
  setFilterOpen: (filterOpen) => set({ filterOpen }),
  setUnsavedChanges: (hasUnsavedChanges) => set({ hasUnsavedChanges }),
  toast: (message, tone = 'info') => {
    toastId += 1
    const id = toastId
    set((state) => ({ toasts: [...state.toasts, { id, message, tone }] }))
    setTimeout(() => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })), 4000)
  },
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),
}))
