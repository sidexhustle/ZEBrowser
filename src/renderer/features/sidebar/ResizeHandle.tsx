import type { useSidebarResize } from './useSidebarResize'

export function ResizeHandle(props: ReturnType<typeof useSidebarResize>['handleProps']) {
  return (
    <div
      {...props}
      title="Drag to resize · double-click to reset"
      className="group absolute top-0 -right-1 z-20 flex h-full w-2 cursor-col-resize touch-none justify-center outline-none"
    >
      <span className="h-full w-0.5 bg-transparent transition-colors group-hover:bg-primary group-focus-visible:bg-primary group-active:bg-primary" />
    </div>
  )
}
