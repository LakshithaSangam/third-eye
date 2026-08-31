import type { ReactNode } from 'react'

export function PageHeader({
  title,
  description,
  kicker,
  actions,
}: {
  title: string
  description?: string
  /** short mono label above the title; defaults to a generic section tag */
  kicker?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="eyebrow mb-1.5 flex items-center gap-1.5">
          <span className="inline-block h-[5px] w-[5px] rotate-45 bg-civic" />
          {kicker ?? 'Third Eye'}
        </p>
        <h1 className="text-[21px] font-extrabold tracking-tight text-ink">{title}</h1>
        {description && (
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-soft">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}
