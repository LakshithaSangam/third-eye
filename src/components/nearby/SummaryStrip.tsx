import { cn } from '@/lib/utils'

export interface Summary {
  reports: number
  verified: number
  activeAlerts: number
  resolvedToday: number
}

/** Four numbers in one thin row. They orient you, they do not take over the screen. */
export function SummaryStrip({ summary }: { summary: Summary }) {
  const items: { label: string; value: number; tone: string; hint: string }[] = [
    { label: 'Reports', value: summary.reports, tone: 'text-ink', hint: 'Public reports Third Eye holds' },
    { label: 'Verified', value: summary.verified, tone: 'text-civic', hint: 'Confirmed by neighbours, or a fix that was verified' },
    {
      label: 'Active alerts',
      value: summary.activeAlerts,
      tone: summary.activeAlerts > 0 ? 'text-danger' : 'text-ink',
      hint: 'Open issues and risky areas inside your alert distance',
    },
    { label: 'Resolved today', value: summary.resolvedToday, tone: 'text-emerald', hint: 'Reports marked fixed since midnight' },
  ]
  return (
    <div className="grid grid-cols-4 divide-x divide-line" role="list" aria-label="Summary">
      {items.map((i) => (
        <div key={i.label} className="px-2 py-1 text-center first:pl-0 last:pr-0" role="listitem" title={i.hint}>
          <p className={cn('text-[17px] font-extrabold leading-none tabular-nums', i.tone)}>{i.value}</p>
          <p className="mt-1 text-[10px] font-semibold leading-tight text-ink-faint">{i.label}</p>
        </div>
      ))}
    </div>
  )
}
