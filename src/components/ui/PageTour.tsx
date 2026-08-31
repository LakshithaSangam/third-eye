import { useEffect, useState } from 'react'
import { HelpCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Shared plumbing for a per-page walkthrough: opens itself once on the first
 * visit (remembered in localStorage) and can be re-opened from a header button.
 * Pair with <Walkthrough open={t.open} onClose={t.close} steps={...} />.
 */
export function usePageTour(storageKey: string) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    try {
      if (!localStorage.getItem(storageKey)) setOpen(true)
    } catch {
      /* private mode — just skip the auto-open */
    }
  }, [storageKey])

  const close = () => {
    setOpen(false)
    try {
      localStorage.setItem(storageKey, '1')
    } catch {
      /* ignore */
    }
  }

  return { open, setOpen, close }
}

export function TourButton({
  onClick,
  label = 'How this works',
  className,
}: {
  onClick: () => void
  label?: string
  className?: string
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-[12.5px] font-semibold text-ink-soft transition hover:border-civic hover:text-civic',
        className,
      )}
    >
      <HelpCircle className="h-3.5 w-3.5" /> {label}
    </button>
  )
}
