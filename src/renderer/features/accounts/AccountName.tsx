import { cn } from '@/lib/utils'
import { splitNameForTruncation } from '@core/domain/identity'

/** Account name that truncates in the middle-ish: a short distinguishing suffix stays visible. */
export function AccountName({ name, className }: { name: string; className?: string }) {
  const { head, tail } = splitNameForTruncation(name)
  return (
    <span className={cn('flex min-w-0', className)} title={name}>
      <span className="truncate">{head}</span>
      {tail && <span className="shrink-0 whitespace-pre">{tail}</span>}
    </span>
  )
}
