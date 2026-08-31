import { cn } from '@/lib/utils'

const STEPS = [
  { icon: '📸', label: 'Image received' },
  { icon: '🤖', label: 'AI detection' },
  { icon: '🔍', label: 'Authenticity check' },
  { icon: '📊', label: 'Confidence & severity' },
  { icon: '📋', label: 'Report generated' },
] as const

/**
 * A small always-visible map of the two-stage pipeline, shown under every
 * result so it is obvious that detection (Stage 1) runs first and the
 * authenticity check (Stage 2) is a separate layer that never changes it.
 */
export function DetectionPipeline({
  through = STEPS.length,
  className,
}: {
  /** how many steps have completed (default: all) */
  through?: number
  className?: string
}) {
  return (
    <div className={cn('rounded-xl border border-line bg-canvas/60 p-3', className)}>
      <p className="eyebrow mb-2">Detection pipeline</p>
      <ol className="flex flex-wrap items-stretch gap-1.5">
        {STEPS.map((s, i) => {
          const done = i < through
          return (
            <li key={s.label} className="flex items-center gap-1.5">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-semibold',
                  done
                    ? 'border-civic/30 bg-civic-50 text-civic-600'
                    : 'border-line bg-paper text-ink-faint',
                )}
              >
                <span aria-hidden>{s.icon}</span>
                {s.label}
              </span>
              {i < STEPS.length - 1 && (
                <span className="font-mono text-[11px] text-ink-faint" aria-hidden>
                  →
                </span>
              )}
            </li>
          )
        })}
      </ol>
      <p className="mt-2 text-[10.5px] leading-relaxed text-ink-faint">
        Stage 1 (detection) decides what the issue is. Stage 2 (authenticity) verifies the evidence
        and never edits the Stage 1 result.
      </p>
    </div>
  )
}
