export type UpdateState =
  | { status: 'idle' | 'checking' | 'no-release'; canInstall: boolean }
  | { status: 'current'; canInstall: boolean; latestVersion: string }
  | {
      status: 'available' | 'downloading' | 'installing'
      canInstall: boolean
      version: string
      notesUrl: string
      totalBytes: number
      receivedBytes: number
    }
  | { status: 'error'; canInstall: boolean; message: string }

export interface UpdateOutcome {
  formatVersion: 1
  status: 'updated' | 'failed'
  version: string
  message: string
}
