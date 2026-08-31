import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { Button } from './Button'

export interface WalkStep {
  icon: ReactNode
  title: string
  body: string
}

/**
 * A small step-by-step explainer shown in a centred modal. Framework-free,
 * keyboard dismissible, no layout anchoring so it never drifts off target.
 */
export function Walkthrough({
  open,
  steps,
  onClose,
  title = 'How it works',
  finishLabel = 'Got it',
}: {
  open: boolean
  steps: WalkStep[]
  onClose: () => void
  title?: string
  finishLabel?: string
}) {
  const [i, setI] = useState(0)

  useEffect(() => {
    if (open) setI(0)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (typeof document === 'undefined' || !open) return null

  const step = steps[i]
  if (!step) return null
  const last = i === steps.length - 1

  return createPortal(
    <motion.div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <div className="absolute inset-0 bg-navy-900/55 backdrop-blur-[2px]" onClick={onClose} />

      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-md overflow-hidden rounded-2xl bg-paper shadow-float"
        initial={{ y: 14, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
      >
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">{title}</p>
              <button
                onClick={onClose}
                className="rounded-lg p-1 text-ink-faint hover:bg-canvas hover:text-ink"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-6 py-6">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-civic-50 text-civic">
                {step.icon}
              </div>
              <p className="mt-3 text-[10.5px] font-bold uppercase tracking-wide text-ink-faint">
                Step {i + 1} of {steps.length}
              </p>
              <motion.div key={i} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.16 }}>
                <h3 className="mt-1 text-[17px] font-extrabold text-ink">{step.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{step.body}</p>
              </motion.div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
              <div className="flex gap-1.5">
                {steps.map((_, s) => (
                  <span
                    key={s}
                    className={
                      'h-1.5 rounded-full transition-all ' + (s === i ? 'w-5 bg-civic' : 'w-1.5 bg-line')
                    }
                  />
                ))}
              </div>
              <div className="flex items-center gap-3">
                {i > 0 && (
                  <button
                    onClick={() => setI((n) => n - 1)}
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-ink-soft hover:text-navy"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                )}
                <Button size="sm" onClick={() => (last ? onClose() : setI((n) => n + 1))}>
                  {last ? (
                    finishLabel
                  ) : (
                    <>
                      Next <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </Button>
              </div>
            </div>
      </motion.div>
    </motion.div>,
    document.body,
  )
}
