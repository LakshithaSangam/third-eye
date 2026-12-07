import { useRef, useState } from 'react'
import { motion, useInView } from 'framer-motion'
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
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true, margin: '0px 0px -8% 0px' })
  const [hot, setHot] = useState<string | null>(null)
  return (
    <div ref={ref} className={cn('space-y-2', className)} onPointerLeave={() => setHot(null)}>
      {data.map((d, i) => (
        <div
          key={d.label}
          onPointerEnter={() => setHot(d.label)}
          className={cn('flex items-center gap-3 rounded-lg px-1 py-0.5 transition duration-200', hot && hot !== d.label && 'opacity-45', hot === d.label && 'bg-ink/[0.04]')}
        >
          <span className="w-28 shrink-0 truncate text-[11.5px] font-medium text-ink-soft">
            {d.label}
          </span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-civic-50">
            <motion.div
              className="h-full rounded-full"
              style={{ background: d.tone ?? '#3DDC97' }}
              initial={{ width: 0 }}
              animate={{ width: seen ? `${(d.value / max) * 100}%` : 0 }}
              transition={{ duration: 0.8, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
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
  tone = '#3DDC97',
}: {
  data: { label: string; value: number }[]
  height?: number
  tone?: string
}) {
  const max = Math.max(1, ...data.map((d) => d.value))
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true, margin: '0px 0px -8% 0px' })
  const [hot, setHot] = useState<number | null>(null)
  return (
    <div ref={ref} className="flex items-end gap-1.5" style={{ height }} onPointerLeave={() => setHot(null)}>
      {data.map((d, i) => (
        <div key={i} onPointerEnter={() => setHot(i)} className="flex flex-1 cursor-default flex-col items-center gap-1">
          <span className={cn('text-[10px] font-semibold tabular-nums transition duration-200', hot === i ? 'scale-125 text-ink' : 'text-ink-faint')}>{d.value || ''}</span>
          <motion.div
            className="w-full origin-bottom rounded-t-[4px] transition-[filter,opacity] duration-200"
            style={{ background: tone, opacity: hot === null || hot === i ? 1 : 0.4, filter: hot === i ? 'brightness(1.25) drop-shadow(0 0 8px currentColor)' : undefined }}
            initial={{ height: 0 }}
            animate={{ height: seen ? `${Math.max(2, (d.value / max) * (height - 26))}px` : 0 }}
            transition={{ duration: 0.7, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
          />
          <span className="text-[11.5px] text-ink-faint font-medium">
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
            <span className="line-clamp-1 text-[11.5px] font-semibold text-ink-faint">
              {d.label.split(',')[0]}
            </span>
          </button>
        )
      })}
    </div>
  )
}
