import { useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * A quiet expand / collapse section. Used to keep secondary analysis detail
 * available without crowding the primary result.
 */
export function Disclosure({
  title,
  summary,
  defaultOpen = false,
  children,
  className,
}: {
  title: ReactNode
  /** shown on the right of the header while collapsed */
  summary?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className={cn('border-t border-line', className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-canvas"
      >
        <span className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
          <ChevronDown
            className={cn('h-4 w-4 text-ink-faint transition-transform', open && 'rotate-180')}
          />
          {title}
        </span>
        {summary && !open && (
          <span className="truncate text-[11.5px] text-ink-soft">{summary}</span>
        )}
      </button>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="px-5 pb-5 pt-1"
        >
          {children}
        </motion.div>
      )}
    </div>
  )
}
