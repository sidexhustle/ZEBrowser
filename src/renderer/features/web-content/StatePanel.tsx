import type { ReactNode } from 'react'

/** A centred message in the page area: empty, loading, sleeping and error states. */
export function StatePanel({
  icon,
  title,
  description,
  action,
  testId,
}: {
  icon?: ReactNode
  title: string
  description: string
  action?: ReactNode
  testId?: string
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center" data-testid={testId}>
      {icon && <div className="pb-2 text-fg-subtle">{icon}</div>}
      <div className="text-heading font-semibold">{title}</div>
      <div className="max-w-md text-ui text-fg-muted" data-selectable>
        {description}
      </div>
      {action && <div className="pt-3">{action}</div>}
    </div>
  )
}
