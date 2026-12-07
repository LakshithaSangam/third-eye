import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

export type StepState = 'done' | 'current' | 'todo'

interface Step {
  label: string
  hint?: string
  state: StepState
}

/**
 * A compact, read-only progress rail for guided flows. It only reflects state the
 * page already knows; it never gates or changes what the user can do.
 */
export function Stepper({ steps, className }: { steps: Step[]; className?: string }) {
  return (
    <ol
      className={cn(
        'card flex items-stretch gap-1 overflow-x-auto p-1.5 scrollbar-thin sm:gap-2 sm:p-2',
        className,
      )}
      aria-label="Progress"
    >
      {steps.map((s, i) => (
        <li
          key={s.label}
          aria-current={s.state === 'current' ? 'step' : undefined}
          className={cn(
            'flex min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors duration-300 sm:flex-1 sm:px-3',
            s.state === 'current' ? 'flex-1 bg-civic/10 ring-1 ring-civic/25' : 'flex-none',
          )}
        >
          <span
            className={cn(
              'grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold tabular-nums transition-all duration-300',
              s.state === 'done' && 'bg-emerald text-white shadow-[0_0_14px_-2px_rgb(var(--c-emerald)/0.7)]',
              s.state === 'current' &&
                'bg-gradient-to-b from-civic-bright to-civic text-civic-on shadow-[0_0_14px_-2px_rgb(var(--c-civic)/0.8)]',
              s.state === 'todo' && 'bg-ink/[0.06] text-ink-faint ring-1 ring-line',
            )}
          >
            {s.state === 'done' ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
          </span>
          <span className={cn('min-w-0 leading-tight', s.state !== 'current' && 'hidden sm:block')}>
            <span
              className={cn(
                'block truncate text-[13px] font-semibold',
                s.state === 'todo' ? 'text-ink-faint' : 'text-ink',
              )}
            >
              {s.label}
            </span>
            {s.hint && <span className="hidden truncate text-[11.5px] text-ink-faint md:block">{s.hint}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}
