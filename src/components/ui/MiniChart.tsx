import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'

/** Horizontal labelled bars — for category / ward breakdowns. */
export function BarRows({
  data,
  className,
  unit = '',
}: {
  data: { label: string; value: number; tone?: string }[]
  className?: string
  unit?: string
}) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div className={cn('space-y-2', className)}>
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-3">
          <span className="w-28 shrink-0 truncate text-[11.5px] font-medium text-ink-soft">
            {d.label}
          </span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-civic-50">
            <motion.div
              className="h-full rounded-full"
              style={{ background: d.tone ?? '#1E408C' }}
              initial={{ width: 0 }}
              animate={{ width: `${(d.value / max) * 100}%` }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
            />
          </div>
          <span className="w-10 shrink-0 text-right font-mono text-[11.5px] font-bold tabular-nums text-ink">
            {d.value}
            {unit}
          </span>
        </div>
      ))}
    </div>
  )
}

/** Vertical columns — for time-series trends. */
export function ColumnChart({
  data,
  height = 120,
  tone = '#1E408C',
}: {
  data: { label: string; value: number }[]
  height?: number
  tone?: string
}) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div className="flex items-end gap-1.5" style={{ height }}>
      {data.map((d, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <span className="font-mono text-[9px] tabular-nums text-ink-faint">{d.value || ''}</span>
          <motion.div
            className="w-full rounded-t-[3px]"
            style={{ background: tone }}
            initial={{ height: 0 }}
            animate={{ height: `${Math.max(2, (d.value / max) * (height - 26))}px` }}
            transition={{ duration: 0.5, delay: i * 0.03, ease: 'easeOut' }}
          />
          <span className="font-mono text-[9px] uppercase tracking-eyebrow text-ink-faint">
            {d.label}
          </span>
        </div>
      ))}
    </div>
  )
}

/** A compact treemap-ish grid where cell size scales with volume. */
export function VolumeGrid({
  data,
  onPick,
}: {
  data: { label: string; value: number }[]
  onPick?: (label: string) => void
}) {
  const total = Math.max(1, data.reduce((s, d) => s + d.value, 0))
  return (
    <div className="flex flex-wrap gap-1.5">
      {data.map((d) => {
        const share = d.value / total
        const size = 44 + Math.round(share * 120)
        return (
          <button
            key={d.label}
            onClick={() => onPick?.(d.label)}
            style={{ width: size, height: size }}
            className="flex flex-col items-center justify-center rounded-lg border border-civic/20 bg-civic-50 p-1 text-center transition hover:border-civic"
          >
            <span className="font-mono text-[13px] font-bold tabular-nums text-civic-600">
              {d.value}
            </span>
            <span className="line-clamp-1 text-[8.5px] font-semibold uppercase tracking-eyebrow text-ink-faint">
              {d.label.split(',')[0]}
            </span>
          </button>
        )
      })}
    </div>
  )
}
