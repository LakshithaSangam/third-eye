import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, ChevronDown, Loader2 } from 'lucide-react'
import type { IssueCategory, Report } from '@/types'
import { CATEGORY_META } from '@/lib/catalog'
import { fmtDateTime } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { communityConfidence } from './CommunityVerification'

const DEPARTMENT: Record<IssueCategory, string> = {
  pothole: 'Roads & Infrastructure',
  damaged_road: 'Roads & Infrastructure',
  garbage: 'Solid Waste Management',
  waterlogging: 'Storm Water Drains',
  broken_streetlight: 'Street Lighting',
  public_safety: 'Disaster Response & Public Safety',
  other: 'Ward Office (General)',
}

interface Step {
  key: string
  label: string
  done: boolean
  active?: boolean
  at?: string
  actor?: string
  confidence?: number
  note?: string
  images?: string[]
}

function buildSteps(report: Report): Step[] {
  const d = report.detection
  const auth = d?.authenticity
  const confs = report.confirmations ?? []
  const people = new Set(confs.map((c) => c.by)).size
  const dupSignal = auth?.signals.find((s) => s.label === 'Duplicate report check')
  const step = (status: (typeof report)['status']) =>
    ({ submitted: 0, under_review: 1, awaiting_verification: 2, resolved: 3 })[status]
  const resolvedEvent = [...report.timeline].reverse().find((e) => e.status === 'resolved')

  const raw: Step[] = [
    {
      key: 'submitted',
      label: 'Citizen report submitted',
      done: true,
      at: report.createdAt,
      actor: report.reporter.name,
      note: report.description || 'Report received and queued for triage.',
      images: [report.beforeImage],
    },
    {
      key: 'classification',
      label: 'AI classification',
      done: !!d,
      at: d?.analyzedAt ?? report.createdAt,
      actor: d?.model ?? 'ThirdEye Vision',
      confidence: d?.confidence,
      note: d ? d.summary : 'Waiting for the detector to run on the evidence photo.',
    },
    {
      key: 'priority',
      label: 'Priority assigned',
      done: !!d,
      at: d?.analyzedAt,
      actor: 'ThirdEye triage',
      note: d?.severityRationale ?? `Graded ${report.severity} severity.`,
    },
    {
      key: 'duplicate',
      label: 'Duplicate & authenticity check',
      done: !!auth,
      at: d?.analyzedAt,
      actor: 'ThirdEye Authenticity Engine 1.2',
      confidence: auth?.score,
      note: dupSignal
        ? `${dupSignal.detail} Overall verdict: ${auth?.verdict === 'verified' ? 'verified evidence' : 'requires manual review'}.`
        : 'No duplicate or authenticity concerns.',
    },
    {
      key: 'department',
      label: 'Department assigned',
      done: !!d,
      at: d?.analyzedAt,
      actor: 'Ward routing',
      note: `Routed to ${DEPARTMENT[report.category]} for ${CATEGORY_META[report.category].label.toLowerCase()}.`,
    },
    {
      key: 'verification-requested',
      label: 'Verification requested',
      done: step(report.status) >= 2 || confs.length > 0 || !!report.afterImage,
      actor: 'ThirdEye',
      note: 'Nearby citizens asked to confirm whether the issue is resolved. The reporter does not have to return.',
    },
    {
      key: 'community',
      label: 'Community verification',
      done: report.resolvedVia === 'community' || confs.length >= 3,
      at: confs.length ? confs[confs.length - 1].at : undefined,
      actor: people ? `${people} nearby citizen${people === 1 ? '' : 's'}` : undefined,
      confidence: confs.length ? communityConfidence(report) : undefined,
      note: confs.length
        ? `${confs.length} confirmation${confs.length === 1 ? '' : 's'} on record.`
        : 'No community confirmations yet.',
    },
    {
      key: 'before-after',
      label: 'AI before / after analysis',
      done: !!report.comparison,
      at: report.comparison?.analyzedAt,
      actor: report.comparison?.model ?? 'ThirdEye Verify',
      confidence: report.comparison?.resolutionConfidence,
      note: report.comparison
        ? report.comparison.explanation
        : 'Optional. Runs if a matched after photo is provided.',
      images: report.afterImage ? [report.beforeImage, report.afterImage] : undefined,
    },
    {
      key: 'resolved',
      label: 'Resolved',
      done: report.status === 'resolved',
      at: resolvedEvent?.at,
      actor: resolvedEvent?.actor,
      note:
        report.status === 'resolved'
          ? report.resolvedVia === 'community'
            ? 'Closed on community confirmation.'
            : (resolvedEvent?.note ?? 'Case closed.')
          : 'Pending.',
    },
  ]

  const firstOpen = raw.findIndex((s) => !s.done)
  return raw.map((s, i) => ({ ...s, active: i === firstOpen }))
}

export function EvidenceTimeline({ report }: { report: Report }) {
  const steps = buildSteps(report)
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(steps.filter((s) => s.active).map((s) => s.key)),
  )
  const toggle = (k: string) =>
    setOpen((prev) => {
      const n = new Set(prev)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })

  return (
    <ol className="relative px-5 py-5">
      <span className="absolute bottom-6 left-[34px] top-6 w-px bg-line" aria-hidden />
      {steps.map((s, i) => {
        const state = s.done ? 'done' : s.active ? 'active' : 'pending'
        const isOpen = open.has(s.key)
        return (
          <motion.li
            key={s.key}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.04 }}
            className="relative flex gap-3.5 pb-4 last:pb-0"
          >
            <span
              className={cn(
                'relative z-10 mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border bg-paper',
                state === 'done' && 'border-emerald text-emerald',
                state === 'active' && 'border-civic text-civic',
                state === 'pending' && 'border-line text-ink-faint',
              )}
            >
              {state === 'done' ? (
                <Check className="h-3 w-3" strokeWidth={3.2} />
              ) : state === 'active' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <span className="h-1 w-1 rounded-full bg-current" />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => toggle(s.key)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <span
                  className={cn(
                    'text-[12.5px] font-bold',
                    state === 'pending' ? 'text-ink-faint' : 'text-ink',
                  )}
                >
                  {s.label}
                </span>
                <span className="flex items-center gap-2">
                  {s.confidence != null && state !== 'pending' && (
                    <span className="font-mono text-[10px] font-bold tabular-nums text-ink-faint">
                      {s.confidence}%
                    </span>
                  )}
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 text-ink-faint transition-transform',
                      isOpen && 'rotate-180',
                    )}
                  />
                </span>
              </button>

              {s.at && state !== 'pending' && (
                <p className="mt-0.5 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
                  {fmtDateTime(s.at)}
                  {s.actor ? ` · ${s.actor}` : ''}
                </p>
              )}

              {isOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.15 }}
                  className="mt-1.5"
                >
                  {s.note && (
                    <p className="text-[11.5px] leading-relaxed text-ink-soft">{s.note}</p>
                  )}
                  {s.confidence != null && state !== 'pending' && (
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-line">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          state === 'done' ? 'bg-emerald' : 'bg-civic',
                        )}
                        style={{ width: `${Math.max(4, Math.min(100, s.confidence))}%` }}
                      />
                    </div>
                  )}
                  {s.images && s.images.length > 0 && (
                    <div className="mt-2 flex gap-2">
                      {s.images.map((src, k) => (
                        <img
                          key={k}
                          src={src}
                          alt=""
                          className="h-14 w-20 rounded border border-line object-cover"
                        />
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </div>
          </motion.li>
        )
      })}
    </ol>
  )
}
