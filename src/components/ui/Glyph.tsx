import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Tone = 'navy' | 'civic' | 'emerald' | 'amber' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const TONES: Record<Tone, string> = {
  navy: 'from-civic/20 to-accent/10 text-civic-600 ring-civic/20',
  civic: 'from-civic/25 to-civic/5 text-civic-600 ring-civic/25',
  emerald: 'from-emerald/25 to-emerald/5 text-emerald-ink ring-emerald/25',
  amber: 'from-amber/25 to-amber/5 text-amber-ink ring-amber/25',
  danger: 'from-danger/25 to-danger/5 text-danger-ink ring-danger/25',
}

const SIZES: Record<Size, string> = {
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-11 w-11 rounded-2xl',
}

/** Houses any icon in a soft gradient chip, so every icon in the app has the same treatment. */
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
    <span className={cn('inline-flex shrink-0 items-center justify-center bg-gradient-to-br ring-1 ring-inset', SIZES[size], TONES[tone], className)}>
      {children}
    </span>
  )
}
