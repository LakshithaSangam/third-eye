import { useRef } from 'react'
import { motion, useInView } from 'framer-motion'
import { cn } from '@/lib/utils'

export function ProgressBar({
  value,
  tone = 'civic',
  className,
  showLabel = false,
}: {
  value: number
  tone?: 'civic' | 'emerald' | 'amber' | 'danger' | 'navy'
  className?: string
  showLabel?: boolean
}) {
  const colors: Record<string, string> = {
    civic: 'bg-civic',
    emerald: 'bg-emerald',
    amber: 'bg-amber',
    danger: 'bg-danger',
    navy: 'bg-navy',
  }
  const ref = useRef<HTMLDivElement>(null)
  // fills when it scrolls into view
  const seen = useInView(ref, { once: true, margin: '0px 0px -8% 0px' })
  return (
    <div ref={ref} className={cn('flex items-center gap-3', className)}>
      <div className="h-2 flex-1 overflow-hidden rounded-pill bg-navy-50">
        <motion.div
          className={cn('h-full rounded-pill', colors[tone])}
          initial={{ width: 0 }}
          animate={{ width: seen ? `${Math.max(0, Math.min(100, value))}%` : 0 }}
          transition={{ type: 'spring', stiffness: 120, damping: 20 }}
        />
      </div>
      {showLabel && (
        <span className="w-10 shrink-0 text-right text-[12px] font-semibold tabular-nums text-ink-soft">
          {Math.round(value)}%
        </span>
      )}
    </div>
  )
}
