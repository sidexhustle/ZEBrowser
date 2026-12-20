import { cloneElement, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { isDesktop } from '@/platform/bridge'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface IconButtonProps extends Omit<ComponentProps<typeof Button>, 'children'> {
  /** Accessible name, also shown as tooltip (required for icon-only controls). */
  label: string
  shortcut?: string
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
  children: ReactNode
}

export function IconButton({
  label,
  shortcut,
  tooltipSide = 'bottom',
  className,
  variant = 'ghost',
  size = 'icon',
  children,
  ...props
}: IconButtonProps) {
  const buttonClass = cn('text-fg-muted hover:bg-hover hover:text-fg dark:hover:bg-hover disabled:opacity-35', className)
  // In the desktop app web pages are drawn above the UI, so tooltips that would overlap a page
  // use native Windows tooltips (always on top) instead.
  if (isDesktop) {
    return (
      <Button
        variant={variant}
        size={size}
        aria-label={label}
        title={shortcut ? `${label} (${shortcut})` : label}
        className={buttonClass}
        {...props}
      >
        {children}
      </Button>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant={variant} size={size} aria-label={label} className={buttonClass} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side={tooltipSide} className="px-2 py-1">
        {label}
        {shortcut && <kbd className="ml-1 font-sans text-[10.5px] opacity-70">{shortcut}</kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

/** Tooltip around any trigger element (for non-button controls such as account rows). */
export function WithTooltip({
  label,
  side = 'right',
  children,
}: {
  label: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  children: ReactNode
}) {
  if (isDesktop && typeof label === 'string' && isValidElement(children)) {
    return cloneElement(children as ReactElement<{ title?: string }>, { title: label })
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} className="px-2 py-1">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
