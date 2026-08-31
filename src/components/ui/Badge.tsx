import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { STATUS_META, VERDICT_META, SEVERITY_META } from '@/lib/catalog'
import type { IssueStatus, Severity, Verdict } from '@/types'

type Tone = 'navy' | 'civic' | 'emerald' | 'amber' | 'danger' | 'neutral'

// hairline + tint — a stamped "verification chip" look
const TONES: Record<Tone, string> = {
  navy: 'bg-navy-50 text-navy border-navy/15',
  civic: 'bg-civic-50 text-civic-600 border-civic/20',
  emerald: 'bg-emerald-soft text-emerald-ink border-emerald/25',
  amber: 'bg-amber-soft text-amber-ink border-amber/30',
  danger: 'bg-danger-soft text-danger-ink border-danger/25',
  neutral: 'bg-canvas text-ink-soft border-line',
}

export function Badge({
  tone = 'neutral',
  children,
  dot,
  className,
}: {
  tone?: Tone
  children: ReactNode
  dot?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-[3px]',
        'font-mono text-[10.5px] font-semibold uppercase tracking-eyebrow leading-none',
        TONES[tone],
        className,
      )}
    >
      {dot && (
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full rounded-full bg-current opacity-60 animate-ring-out" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
        </span>
      )}
      {children}
    </span>
  )
}

export function StatusBadge({ status, dot = true }: { status: IssueStatus; dot?: boolean }) {
  const meta = STATUS_META[status]
  // only in-flight states get the live pulse
  const live = dot && status !== 'resolved'
  return (
    <Badge tone={meta.tone} dot={live}>
      {meta.label}
    </Badge>
  )
}

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const meta = VERDICT_META[verdict]
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  )
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const meta = SEVERITY_META[severity]
  return <Badge tone={meta.tone}>{meta.label} severity</Badge>
}
