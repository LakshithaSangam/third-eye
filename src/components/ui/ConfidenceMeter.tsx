import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'

/** A compact radial gauge for a 0–100 confidence / similarity value. */
export function ConfidenceMeter({
  value,
  label,
  tone = 'civic',
  size = 96,
}: {
  value: number
  label?: string
  tone?: 'civic' | 'emerald' | 'amber' | 'danger'
  size?: number
}) {
  const stroke = 7
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, value))
  const colors: Record<string, string> = {
    civic: '#1E408C',
    emerald: '#2F8659',
    amber: '#C98A2B',
    danger: '#BC3D3D',
  }
  // faint outer tick ring — an aperture echo
  const ticks = 32

  return (
    <div className="flex flex-col items-center gap-1.5" style={{ width: size }}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          {Array.from({ length: ticks }).map((_, i) => {
            const a = (i / ticks) * Math.PI * 2
            const outer = size / 2 - 1
            const inner = size / 2 - 4
            return (
              <line
                key={i}
                x1={size / 2 + Math.cos(a) * inner}
                y1={size / 2 + Math.sin(a) * inner}
                x2={size / 2 + Math.cos(a) * outer}
                y2={size / 2 + Math.sin(a) * outer}
                className="stroke-ink/15"
                strokeWidth={1}
              />
            )
          })}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            className="stroke-line"
            strokeWidth={stroke}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={colors[tone]}
            strokeWidth={stroke}
            strokeLinecap="butt"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c - (c * pct) / 100 }}
            transition={{ duration: 1, ease: 'easeOut' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-[19px] font-bold tabular-nums text-ink">
            {Math.round(pct)}
          </span>
          <span className="-mt-1 font-mono text-[9px] font-semibold text-ink-faint">PCT</span>
        </div>
      </div>
      {label && (
        <span className={cn('eyebrow text-center')}>{label}</span>
      )}
    </div>
  )
}
