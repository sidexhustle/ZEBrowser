import type { ReactNode } from 'react'

export function SectionTitle({ title, description }: { title: string; description?: string }) {
  return (
    <div className="pb-4">
      <h2 className="text-[20px] leading-7 font-semibold">{title}</h2>
      {description && <p className="pt-1 text-ui text-fg-muted">{description}</p>}
    </div>
  )
}

export function SettingGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="pb-6">
      {title && <h3 className="pb-2 text-label font-semibold tracking-wide text-fg-subtle uppercase">{title}</h3>}
      <div className="divide-y divide-line rounded-lg border border-line bg-raised">{children}</div>
    </section>
  )
}

export function SettingRow({
  label,
  description,
  children,
  htmlFor,
}: {
  label: ReactNode
  description?: ReactNode
  children?: ReactNode
  htmlFor?: string
}) {
  return (
    <div className="flex min-h-12 items-center gap-4 px-4 py-2.5">
      <label htmlFor={htmlFor} className="min-w-0 flex-1">
        <span className="block text-ui">{label}</span>
        {description && <span className="block text-label text-fg-muted">{description}</span>}
      </label>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  )
}
