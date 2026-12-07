import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Glyph } from './Glyph'

/** Surveyor's crop-marks for feature panels — bottom-left + top-right. */
export function CornerTicks() {
  return (
    <>
      <span className="tick tick-bl text-current" aria-hidden />
      <span className="tick tick-tr text-current" aria-hidden />
    </>
  )
}

export function Card({
  className,
  marks,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { marks?: boolean }) {
  return (
    <div className={cn('card', className)} {...rest}>
      {marks && <CornerTicks />}
      {children}
    </div>
  )
}

export function CardHeader({
  title,
  subtitle,
  kicker,
  icon,
  action,
  className,
}: {
  title: ReactNode
  subtitle?: ReactNode
  /** small mono label above the title */
  kicker?: ReactNode
  icon?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-4 border-b border-line/70 px-5 py-4',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        {icon && (
          <Glyph tone="navy" size="md" className="mt-0.5">
            {icon}
          </Glyph>
        )}
        <div>
          {kicker && <p className="eyebrow mb-0.5">{kicker}</p>}
          <h3 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[12.5px] leading-snug text-ink-soft">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 py-4', className)} {...rest} />
}
