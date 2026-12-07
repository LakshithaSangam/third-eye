import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'

/** An on/off switch. Reads as a switch to a screen reader, and does not move when it is disabled. The knob springs across and stretches while pressed. */
export function Switch({
  on,
  onChange,
  label,
  disabled,
  size = 'md',
}: {
  on: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
  size?: 'sm' | 'md'
}) {
  const w = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11'
  const knob = size === 'sm' ? 16 : 20
  const travel = size === 'sm' ? 16 : 20
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn(
        'group relative inline-flex shrink-0 items-center rounded-full transition-[background-color,box-shadow] duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-civic/20',
        w,
        on ? 'bg-civic shadow-[0_0_16px_-2px_rgb(var(--c-civic)/0.7)]' : 'bg-line',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <motion.span
        aria-hidden
        initial={false}
        animate={{ x: on ? travel + 2 : 2 }}
        whileTap={disabled ? undefined : { width: knob + 5 }}
        transition={{ type: 'spring', stiffness: 520, damping: 30 }}
        style={{ width: knob, height: knob }}
        className="inline-block rounded-full bg-white shadow"
      />
    </button>
  )
}
