import { useState } from 'react'
import { Check, ChevronDown, ShieldAlert, ShieldCheck, ShieldQuestion, TriangleAlert, X } from 'lucide-react'
import type { AuthenticityCheck } from '@/types'
import { AUTHENTICITY_META } from '@/lib/catalog'
import { cn } from '@/lib/utils'
import { Badge } from './Badge'

const STATE_ICON = {
  pass: Check,
  warn: TriangleAlert,
  fail: X,
} as const

const STATE_STYLE = {
  pass: 'text-emerald',
  warn: 'text-amber',
  fail: 'text-danger',
} as const

const VERDICT_ICON = {
  verified: ShieldCheck,
  review: ShieldQuestion,
  rejected: ShieldAlert,
} as const

/** One-line source + verdict indicator for the compact result view. */
export function AuthenticityInline({ check }: { check: AuthenticityCheck }) {
  const Icon = VERDICT_ICON[check.verdict]
  const tone =
    check.verdict === 'verified'
      ? 'text-emerald-ink'
      : check.verdict === 'review'
        ? 'text-amber-ink'
        : 'text-danger-ink'
  const sourceLabel =
    check.source === 'camera'
      ? 'App camera'
      : check.source === 'sample'
        ? 'Sample scene'
        : 'Uploaded file'
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
      <span className="text-ink-soft">{sourceLabel}</span>
      <span className="text-ink-faint">·</span>
      <Icon className={cn('h-3.5 w-3.5', tone)} strokeWidth={2.3} />
      <span className={tone}>{AUTHENTICITY_META[check.verdict].label}</span>
      <span className="text-ink-faint">·</span>
      <span className="font-mono text-ink-soft">{check.score}/100</span>
    </span>
  )
}

function AiProbabilityBar({ p }: { p: number }) {
  const likelyAi = p >= 50
  return (
    <div className="rounded-lg border border-line bg-paper p-3">
      <div className="flex items-baseline justify-between">
        <p className="eyebrow">AI-generation check · 1 of 7</p>
        <p
          className={cn(
            'font-mono text-[18px] font-extrabold tabular-nums',
            likelyAi ? 'text-danger' : 'text-emerald',
          )}
        >
          {p}%
        </p>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
        <div
          className={cn('h-full rounded-full', likelyAi ? 'bg-danger' : 'bg-emerald')}
          style={{ width: `${Math.max(3, Math.min(100, p))}%` }}
        />
      </div>
      <p
        className={cn(
          'mt-1.5 text-[11.5px] font-semibold',
          likelyAi ? 'text-danger-ink' : 'text-emerald-ink',
        )}
      >
        {likelyAi
          ? 'Looks AI generated or taken from the web'
          : 'Not AI generated. This is one check only. The score above is the overall result.'}
      </p>
    </div>
  )
}

/** Compact evidence stamp: score + verdict + top reason, expands to the full panel. */
export function AuthenticityStamp({ check }: { check: AuthenticityCheck }) {
  const [open, setOpen] = useState(false)
  const demoCleared = check.manualReview?.by === 'Demo mode'
  const fails = check.signals.filter((s) => s.state === 'fail')
  const warns = check.signals.filter((s) => s.state === 'warn')
  const top = (fails[0] ?? warns[0])?.flag
  const held = check.verdict !== 'verified'
  const tone = demoCleared ? 'amber' : held ? 'amber' : 'emerald'

  return (
    <div
      className={cn(
        'rounded-xl border',
        tone === 'amber' ? 'border-amber/30 bg-amber-soft/40' : 'border-emerald/25 bg-emerald-soft/40',
      )}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 p-3.5 text-left"
      >
        <span className="font-mono text-[20px] font-extrabold tabular-nums text-ink">
          {check.score}
          <span className="text-[11px] font-bold text-ink-faint">/100</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-bold text-ink">
            {demoCleared
              ? 'Allowed through (demo mode)'
              : held
                ? 'Evidence held for manual review'
                : 'Evidence checks passed'}
          </span>
          <span className="block truncate text-[11px] text-ink-soft">
            {top ?? `${check.signals.filter((s) => s.state === 'pass').length}/7 checks passed`}
          </span>
        </span>
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 text-ink-faint transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div className="border-t border-line/60 p-3">
          <AuthenticityPanel check={check} />
        </div>
      )}
    </div>
  )
}

export function AuthenticityPanel({ check }: { check: AuthenticityCheck }) {
  const meta = AUTHENTICITY_META[check.verdict]
  const VerdictIcon = VERDICT_ICON[check.verdict]
  const demoCleared = check.manualReview?.by === 'Demo mode'
  const statusLabel = demoCleared
    ? 'Allowed through (demo mode)'
    : check.verdict === 'verified'
      ? 'Verified evidence'
      : 'Flagged for manual review'

  return (
    <div
      className={cn(
        'rounded-xl border p-4',
        check.verdict === 'verified'
          ? 'border-emerald/25 bg-emerald-soft/50'
          : check.verdict === 'review'
            ? 'border-amber/30 bg-amber-soft/50'
            : 'border-danger/30 bg-danger-soft/50',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <VerdictIcon
            className={cn(
              'h-5 w-5',
              check.verdict === 'verified'
                ? 'text-emerald'
                : check.verdict === 'review'
                  ? 'text-amber'
                  : 'text-danger',
            )}
            strokeWidth={2.2}
          />
          <div>
            <p className="eyebrow">AI Evidence Authenticity Engine</p>
            <p className="text-[14px] font-extrabold text-ink">{meta.label}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-mono text-[22px] font-extrabold leading-none tabular-nums text-ink">
            {check.score}
            <span className="text-[12px] font-bold text-ink-faint">/100</span>
          </p>
          <Badge tone={demoCleared ? 'amber' : meta.tone}>{statusLabel}</Badge>
        </div>
      </div>

      <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">{check.summary}</p>

      {check.aiProbability != null && (
        <div className="mt-3">
          <AiProbabilityBar p={check.aiProbability} />
        </div>
      )}

      <ul className="mt-3 space-y-2">
        {check.signals.map((sig) => {
          const Icon = STATE_ICON[sig.state]
          return (
            <li key={sig.label} className="flex gap-2.5">
              <Icon
                className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', STATE_STYLE[sig.state])}
                strokeWidth={2.8}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-[12px] font-semibold text-ink">{sig.label}</p>
                  {sig.metric && (
                    <span
                      className={cn(
                        'shrink-0 font-mono text-[10.5px] font-bold',
                        STATE_STYLE[sig.state],
                      )}
                    >
                      {sig.metric}
                    </span>
                  )}
                </div>
                {sig.flag && sig.state !== 'pass' && (
                  <p
                    className={cn(
                      'text-[11.5px] font-bold',
                      sig.state === 'fail' ? 'text-danger-ink' : 'text-amber-ink',
                    )}
                  >
                    {sig.flag}
                  </p>
                )}
                <p className="text-[11.5px] leading-relaxed text-ink-soft">{sig.detail}</p>
              </div>
            </li>
          )
        })}
      </ul>

      <p className="mt-3 border-t border-line/70 pt-2 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
        ThirdEye Authenticity Engine · below {check.threshold ?? 70}/100 is held for manual review, never
        auto-rejected. Reverse-image and AI-detection stages run on representative demo data.
      </p>
    </div>
  )
}
