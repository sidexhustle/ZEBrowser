import { DesktopBackupSection } from './DesktopBackupSection'

const MockBackupSection = __ZE_DESKTOP__ ? null : (await import('./MockBackupSection')).MockBackupSection

/** Backup and restore: desktop app (native file dialogs, validation and import in the main process) or mock mode. */
export function BackupSection() {
  return MockBackupSection ? <MockBackupSection /> : <DesktopBackupSection />
}
