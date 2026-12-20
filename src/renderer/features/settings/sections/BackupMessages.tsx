import { TriangleAlert } from 'lucide-react'

/** Validation errors or warnings of a configuration file. */
export function Messages({ tone, items }: { tone: 'warning' | 'error'; items: string[] }) {
  return (
    <ul className={tone === 'error' ? 'flex flex-col gap-1 text-ui text-unread' : 'flex flex-col gap-1 text-label text-fg-muted'}>
      {items.map((item) => (
        <li key={item} className="flex gap-1.5">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {item}
        </li>
      ))}
    </ul>
  )
}
