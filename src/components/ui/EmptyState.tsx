import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'relative flex flex-col items-center justify-center rounded-panel border border-dashed border-line bg-canvas/60 px-6 py-14 text-center',
        className,
      )}
    >
      {/* corner ticks */}
      <span className="pointer-events-none absolute left-3 top-3 h-2 w-2 border-l border-t border-ink-faint/40" />
      <span className="pointer-events-none absolute bottom-3 right-3 h-2 w-2 border-b border-r border-ink-faint/40" />
      {icon && (
        <div className="relative mb-4 flex h-12 w-12 items-center justify-center rounded-[8px] border border-line bg-paper text-ink-faint shadow-inset">
          <span className="pointer-events-none absolute left-1 top-1 h-1.5 w-1.5 border-l border-t border-current opacity-40" />
          <span className="pointer-events-none absolute bottom-1 right-1 h-1.5 w-1.5 border-b border-r border-current opacity-40" />
          {icon}
        </div>
      )}
      <p className="text-[15px] font-bold text-ink">{title}</p>
      {description && (
        <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-ink-soft">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
