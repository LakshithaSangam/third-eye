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
        'relative flex flex-col items-center justify-center overflow-hidden rounded-3xl border border-dashed border-line px-6 py-14 text-center',
        className,
      )}
      style={{ background: 'radial-gradient(360px 160px at 50% 0%, rgb(var(--c-civic) / 0.1), transparent 70%)' }}
    >
      {icon && (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-civic/20 to-accent/10 text-civic-600 ring-1 ring-inset ring-civic/20">
          {icon}
        </div>
      )}
      <p className="text-[16px] font-semibold tracking-tight text-ink">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-ink-soft">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
