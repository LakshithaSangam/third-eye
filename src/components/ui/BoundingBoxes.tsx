import { motion } from 'framer-motion'
import type { BoundingBox } from '@/types'
import { cn } from '@/lib/utils'

type Tone = NonNullable<BoundingBox['tone']>

const BORDER: Record<Tone, string> = {
  danger: 'border-danger',
  amber: 'border-amber',
  emerald: 'border-emerald',
  civic: 'border-civic',
}
const BG: Record<Tone, string> = {
  danger: 'bg-danger',
  amber: 'bg-amber',
  emerald: 'bg-emerald',
  civic: 'bg-civic',
}
const FILL: Record<Tone, string> = {
  danger: 'bg-danger/[0.06]',
  amber: 'bg-amber/[0.08]',
  emerald: 'bg-emerald/[0.07]',
  civic: 'bg-civic/[0.07]',
}

/** target-reticle corner for a detection box */
function Corner({ pos, tone }: { pos: 'tl' | 'tr' | 'bl' | 'br'; tone: Tone }) {
  const p = {
    tl: 'left-0 top-0 border-l-2 border-t-2',
    tr: 'right-0 top-0 border-r-2 border-t-2',
    bl: 'left-0 bottom-0 border-l-2 border-b-2',
    br: 'right-0 bottom-0 border-r-2 border-b-2',
  }[pos]
  return <span className={cn('absolute h-2.5 w-2.5', BORDER[tone], p)} />
}

export function BoundingBoxes({
  boxes,
  reveal = true,
  activeId,
  onSelect,
  showLabels = true,
}: {
  boxes: BoundingBox[]
  reveal?: boolean
  activeId?: string
  onSelect?: (id: string) => void
  showLabels?: boolean
}) {
  return (
    <div className="pointer-events-none absolute inset-0">
      {boxes.map((b, i) => {
        const tone = b.tone ?? 'danger'
        const active = activeId === b.id
        return (
          <motion.div
            key={b.id}
            initial={reveal ? { opacity: 0, scale: 1.06 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{
              delay: reveal ? 0.15 + i * 0.12 : 0,
              type: 'spring',
              stiffness: 260,
              damping: 22,
            }}
            className={cn(
              'absolute border transition-shadow',
              BORDER[tone],
              'border-opacity-40',
              FILL[tone],
              active && 'shadow-[0_0_0_3px_rgba(14,124,134,0.3)]',
              onSelect && 'pointer-events-auto cursor-pointer',
            )}
            style={{
              left: `${b.x * 100}%`,
              top: `${b.y * 100}%`,
              width: `${b.w * 100}%`,
              height: `${b.h * 100}%`,
            }}
            onClick={onSelect ? () => onSelect(b.id) : undefined}
          >
            <Corner pos="tl" tone={tone} />
            <Corner pos="tr" tone={tone} />
            <Corner pos="bl" tone={tone} />
            <Corner pos="br" tone={tone} />
            {showLabels && (
              <span
                className={cn(
                  'absolute -top-[19px] left-0 flex items-center gap-1 whitespace-nowrap px-1.5 py-[3px] font-mono text-[9.5px] font-bold uppercase tracking-wide text-white',
                  BG[tone],
                )}
              >
                {b.label}
                {b.confidence > 0 && (
                  <span className="tabular-nums opacity-80">{Math.round(b.confidence)}%</span>
                )}
              </span>
            )}
          </motion.div>
        )
      })}
    </div>
  )
}
