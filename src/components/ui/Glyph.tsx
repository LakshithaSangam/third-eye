import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Tone = 'navy' | 'civic' | 'emerald' | 'amber' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const TONES: Record<Tone, string> = {
  navy: 'text-navy',
  civic: 'text-civic',
  emerald: 'text-emerald',
  amber: 'text-amber-ink',
  danger: 'text-danger',
}

const SIZES: Record<Size, string> = {
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-11 w-11',
}

/**
 * Houses any icon in Third Eye's instrument frame: a hairline square with
 * clipped corner ticks and a faint inner shadow. Gives every icon a consistent,
 * custom civic treatment without swapping the underlying glyph set.
 */
export function Glyph({
  children,
  tone = 'navy',
  size = 'md',
  className,
}: {
  children: ReactNode
  tone?: Tone
  size?: Size
  className?: string
}) {
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-[7px] border border-line bg-canvas shadow-inset',
        SIZES[size],
        TONES[tone],
        className,
      )}
    >
      {/* corner ticks */}
      <span className="pointer-events-none absolute left-[3px] top-[3px] h-1.5 w-1.5 border-l border-t border-current opacity-40" />
      <span className="pointer-events-none absolute bottom-[3px] right-[3px] h-1.5 w-1.5 border-b border-r border-current opacity-40" />
      {children}
    </span>
  )
}
