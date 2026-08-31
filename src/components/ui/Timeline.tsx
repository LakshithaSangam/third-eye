import { motion } from 'framer-motion'
import { CheckCircle2, ClipboardCheck, Inbox, ScanEye } from 'lucide-react'
import type { IssueStatus, TimelineEvent } from '@/types'
import { STATUS_FLOW, STATUS_META } from '@/lib/catalog'
import { fmtDateTime } from '@/lib/utils'
import { cn } from '@/lib/utils'

const ICONS: Record<IssueStatus, typeof Inbox> = {
  submitted: Inbox,
  under_review: ClipboardCheck,
  awaiting_verification: ScanEye,
  resolved: CheckCircle2,
}

export function Timeline({
  timeline,
  currentStatus,
}: {
  timeline: TimelineEvent[]
  currentStatus: IssueStatus
}) {
  const currentStep = STATUS_META[currentStatus].step
  const lastFor = (s: IssueStatus) => [...timeline].reverse().find((e) => e.status === s)
  const fillPct = (currentStep / (STATUS_FLOW.length - 1)) * 100

  return (
    <ol className="relative pl-1">
      {/* rail */}
      <div className="absolute left-[19px] top-4 bottom-4 w-0.5 rounded-full bg-line" />
      <motion.div
        className="absolute left-[19px] top-4 w-0.5 rounded-full bg-emerald"
        initial={{ height: 0 }}
        animate={{ height: `calc(${fillPct}% - 0px)` }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
        style={{ maxHeight: 'calc(100% - 2rem)' }}
      />

      {STATUS_FLOW.map((status, i) => {
        const meta = STATUS_META[status]
        const state = i < currentStep ? 'done' : i === currentStep ? 'current' : 'upcoming'
        const ev = lastFor(status)
        const Icon = ICONS[status]
        return (
          <motion.li
            key={status}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.06 * i }}
            className="relative flex gap-4 pb-7 last:pb-0"
          >
            <span
              className={cn(
                'relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border bg-paper transition-colors',
                state === 'done' && 'border-emerald text-emerald',
                state === 'current' && 'border-civic text-civic',
                state === 'upcoming' && 'border-line text-ink-faint',
              )}
            >
              <span className="pointer-events-none absolute left-1 top-1 h-1.5 w-1.5 border-l border-t border-current opacity-40" />
              <span className="pointer-events-none absolute bottom-1 right-1 h-1.5 w-1.5 border-b border-r border-current opacity-40" />
              <Icon className="h-[16px] w-[16px]" strokeWidth={2} />
              {state === 'current' && (
                <span className="absolute inset-0 animate-ring-out rounded-[8px] border border-civic/60" />
              )}
            </span>

            <div className="pt-1.5">
              <p
                className={cn(
                  'text-[13.5px] font-bold',
                  state === 'upcoming' ? 'text-ink-faint' : 'text-ink',
                )}
              >
                {meta.label}
              </p>
              {ev ? (
                <>
                  <p className="mt-0.5 text-[12px] text-ink-faint">
                    {fmtDateTime(ev.at)}
                    {ev.actor ? ` · ${ev.actor}` : ''}
                  </p>
                  {ev.note && <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-ink-soft">{ev.note}</p>}
                </>
              ) : (
                <p className="mt-0.5 text-[12px] text-ink-faint">Pending</p>
              )}
            </div>
          </motion.li>
        )
      })}
    </ol>
  )
}
