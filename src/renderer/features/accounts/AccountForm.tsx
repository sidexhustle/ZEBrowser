import { ImageUp, Link2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { avatarText } from '@core/domain/identity'
import { normalizeUrl } from '@core/domain/navigation'
import { accountSite, detectSiteId, getSite } from '@core/domain/sites'
import { ACCOUNT_COLORS, ACCOUNT_NAME_MAX, SITE_ICONS, type Account, type NotificationMode } from '@core/domain/types'
import { ImageLinkField } from '@/features/images/ImageLinkField'
import { cn } from '@/lib/utils'
import { bridge } from '@/platform/bridge'
import type { AccountDraft } from '@/state/workspace-store'
import { useWorkspace } from '@/state/workspace-store'
import { AccountAvatar } from './AccountAvatar'
import { avatarFromImage, readAvatarImage } from './avatar-image'
import { SiteIcon } from './SiteIcon'

interface AccountFormProps {
  initial: AccountDraft
  /** Id of the account being edited (excluded from duplicate checks). */
  accountId?: string
  submitLabel: string
  onSubmit: (draft: AccountDraft) => void
  onCancel?: () => void
  onDirtyChange?: (dirty: boolean) => void
  /** Rendered next to the buttons (e.g. a delete button). */
  extraActions?: ReactNode
}

export function AccountForm({ initial, accountId, submitLabel, onSubmit, onCancel, onDirtyChange, extraActions }: AccountFormProps) {
  const groups = useWorkspace((state) => state.groups)
  const accounts = useWorkspace((state) => state.accounts)
  const [draft, setDraft] = useState<AccountDraft>(initial)
  const [touched, setTouched] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial)
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])

  const url = normalizeUrl(draft.homeUrl)
  const nameError = !draft.name.trim()
    ? 'Enter a name for this account.'
    : draft.name.length > ACCOUNT_NAME_MAX
      ? `Use at most ${ACCOUNT_NAME_MAX} characters.`
      : null
  const urlError = !draft.homeUrl.trim()
    ? 'Enter the home page address.'
    : !url
      ? 'This is not a valid web address (example: example.com).'
      : null
  const detected = url ? getSite(detectSiteId(url)) : null

  const preview = useMemo<Account>(() => {
    const siteId = url ? detectSiteId(url) : 'custom:example.com'
    return { ...draft, id: accountId ?? 'preview', siteId, name: draft.name.trim() || 'New account' }
  }, [draft, url, accountId])
  const previewText = avatarText(
    preview,
    accounts.filter((account) => account.groupId === draft.groupId && account.id !== accountId),
  )

  const update = (patch: Partial<AccountDraft>) => setDraft((current) => ({ ...current, ...patch }))

  const submit = () => {
    setTouched(true)
    if (nameError || urlError || !url) return
    onSubmit({ ...draft, name: draft.name.trim(), homeUrl: url })
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      noValidate
    >
      <div
        className="flex items-center gap-3 rounded-lg border border-line bg-canvas p-3"
        style={{ '--avatar-ring': 'var(--canvas)' } as React.CSSProperties}
      >
        <AccountAvatar account={preview} text={previewText} size={40} />
        <div className="min-w-0">
          <div className="truncate text-title font-semibold">{preview.name}</div>
          <div className="truncate text-label text-fg-muted">
            {url ? `${accountSite(preview).name} · own isolated login` : 'Enter a home page to detect the website'}
          </div>
        </div>
      </div>

      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Field label="Account name" error={touched ? nameError : null} htmlFor="account-name">
            <Input
              id="account-name"
              value={draft.name}
              maxLength={80}
              placeholder="e.g. Personal, Business, Main"
              onChange={(event) => update({ name: event.target.value })}
              autoFocus
            />
          </Field>

          <Field
            label="Home page"
            htmlFor="account-url"
            error={touched ? urlError : null}
            hint={detected && !urlError ? `Website: ${detected.name}` : 'The page opened for this account and by the Home button.'}
          >
            <Input
              id="account-url"
              value={draft.homeUrl}
              placeholder="example.com"
              onChange={(event) => update({ homeUrl: event.target.value })}
            />
          </Field>

          <Field label="Group" htmlFor="account-group">
            {groups.length ? (
              <Select value={draft.groupId} onValueChange={(groupId) => update({ groupId })}>
                <SelectTrigger id="account-group" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <div className="text-label text-fg-muted">A group “Accounts” will be created.</div>
            )}
          </Field>
          <Field label="Notifications" htmlFor="account-notifications">
            <Select value={draft.notifications} onValueChange={(value) => update({ notifications: value as NotificationMode })}>
              <SelectTrigger id="account-notifications" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Badge and pop-ups</SelectItem>
                <SelectItem value="badge-only">Badge only, no pop-ups</SelectItem>
                <SelectItem value="off">Off</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <label className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
            <span>
              <span className="block text-ui">Never put to sleep</span>
              <span className="block text-label text-fg-muted">Stays loaded in the background (more memory).</span>
            </span>
            <Switch checked={draft.neverSleep} onCheckedChange={(neverSleep) => update({ neverSleep })} aria-label="Never sleep" />
          </label>
        </div>

        <div className="flex flex-col gap-4">
          <Field label="Colour">
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Account colour">
              {ACCOUNT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={draft.color === color}
                  aria-label={color}
                  title={color}
                  onClick={() => update({ color })}
                  className={cn('size-6 rounded-full ring-offset-2 ring-offset-popover', draft.color === color && 'ring-2 ring-fg')}
                  style={{ background: `var(--acc-${color})` }}
                />
              ))}
            </div>
          </Field>

          <Field
            label="Avatar"
            hint={
              draft.avatar.kind === 'image'
                ? 'Your image (stored only on this computer).'
                : 'Initials on the account colour, or an image from a file or a link.'
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              {draft.avatar.kind === 'initials' && (
                <Input
                  aria-label="Custom initials"
                  className="w-24"
                  maxLength={2}
                  placeholder={previewText}
                  value={draft.avatar.text ?? ''}
                  onChange={(event) => update({ avatar: { kind: 'initials', text: event.target.value.trim() || undefined } })}
                />
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                <ImageUp /> Upload image…
              </Button>
              {bridge && !linkOpen && (
                <Button type="button" variant="outline" size="sm" onClick={() => setLinkOpen(true)}>
                  <Link2 /> Image from link…
                </Button>
              )}
              {draft.avatar.kind === 'image' && (
                <Button type="button" variant="ghost" size="sm" onClick={() => update({ avatar: { kind: 'initials' } })}>
                  <X /> Use initials
                </Button>
              )}
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                onChange={async (event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (!file) return
                  try {
                    update({ avatar: { kind: 'image', src: await readAvatarImage(file) } })
                    setImageError(null)
                  } catch (error) {
                    setImageError(error instanceof Error ? error.message : 'The image could not be used.')
                  }
                }}
              />
            </div>
            {linkOpen && (
              <ImageLinkField
                onClose={() => setLinkOpen(false)}
                onImage={async (dataUrl) => {
                  update({ avatar: { kind: 'image', src: await avatarFromImage(dataUrl) } })
                  setImageError(null)
                }}
              />
            )}
            {imageError && <p className="text-label text-unread">{imageError}</p>}
          </Field>

          <Field label="Website icon" hint="Shown as a small badge on the avatar and on tabs.">
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Website icon">
              <IconChoice selected={!draft.icon} label="Automatic" onClick={() => update({ icon: undefined })}>
                <SiteIcon site={detected ?? getSite('custom:example.com')} size={20} />
              </IconChoice>
              {SITE_ICONS.map((icon) => (
                <IconChoice key={icon} selected={draft.icon === icon} label={icon} onClick={() => update({ icon: icon })}>
                  <SiteIcon site={{ ...(detected ?? getSite('custom:example.com')), icon }} size={20} />
                </IconChoice>
              ))}
            </div>
          </Field>
        </div>
      </div>

      <div className="flex items-center gap-2 pt-1">
        {extraActions}
        <div className="ml-auto flex gap-2">
          {onCancel && (
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" disabled={!dirty && Boolean(accountId)}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  )
}

function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string
  hint?: string
  error?: string | null
  htmlFor?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor} className="text-label font-semibold text-fg">
        {label}
      </Label>
      {children}
      {error ? (
        <p className="text-label text-unread" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-label text-fg-subtle">{hint}</p>
      ) : null}
    </div>
  )
}

function IconChoice({
  selected,
  label,
  onClick,
  children,
}: {
  selected: boolean
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'flex size-8 items-center justify-center rounded-md border',
        selected ? 'border-ring bg-selected' : 'border-transparent hover:bg-hover',
      )}
    >
      {children}
    </button>
  )
}
