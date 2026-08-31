import { AnimatePresence, motion } from 'framer-motion'
import { Check, ScanEye } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Aperture } from './Logo'

export function AnalyzingOverlay({
  active,
  title,
  model,
  stages,
  currentIndex,
}: {
  active: boolean
  title: string
  model: string
  stages: string[]
  /** -1 before start, stages.length when complete */
  currentIndex: number
}) {
  const done = Math.max(0, Math.min(currentIndex, stages.length))
  const progress = (done / stages.length) * 100

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 z-20 flex items-center justify-center overflow-hidden rounded-[inherit] bg-navy-900/78 backdrop-blur-[2px]"
        >
          {/* scan line */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1/3 animate-scan-y bg-gradient-to-b from-transparent via-civic/40 to-transparent" />
          <div className="pointer-events-none absolute inset-0 map-grid opacity-[0.06]" />

          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="relative w-[min(90%,380px)] rounded-panel border border-white/10 bg-navy-800/80 p-5 text-white shadow-float"
          >
            <span className="pointer-events-none absolute left-2 top-2 h-2.5 w-2.5 border-l border-t border-civic/50" />
            <span className="pointer-events-none absolute bottom-2 right-2 h-2.5 w-2.5 border-b border-r border-civic/50" />
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-[7px] bg-civic/20 text-civic-50">
                <ScanEye className="h-5 w-5" strokeWidth={2} />
                <span className="absolute inset-0 animate-ring-out rounded-[7px] border border-civic/50" />
              </span>
              <div>
                <p className="text-[13px] font-bold">{title}</p>
                <p className="font-mono text-[10px] uppercase tracking-eyebrow text-civic-50/70">{model}</p>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {stages.map((s, i) => {
                const state = i < currentIndex ? 'done' : i === currentIndex ? 'active' : 'idle'
                return (
                  <div key={s} className="flex items-center gap-2.5 text-[12.5px]">
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                        state === 'done' && 'border-emerald bg-emerald text-white',
                        state === 'active' && 'border-civic-50 text-civic-50',
                        state === 'idle' && 'border-white/20 text-white/30',
                      )}
                    >
                      {state === 'done' ? (
                        <Check className="h-3 w-3" strokeWidth={3} />
                      ) : state === 'active' ? (
                        <Aperture className="h-3.5 w-3.5" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      )}
                    </span>
                    <span
                      className={cn(
                        state === 'idle' ? 'text-white/40' : 'text-white/90',
                        state === 'active' && 'font-semibold',
                      )}
                    >
                      {s}
                    </span>
                  </div>
                )
              })}
            </div>

            <div className="mt-4 h-1.5 overflow-hidden rounded-pill bg-white/10">
              <motion.div
                className="h-full rounded-pill bg-civic-50"
                animate={{ width: `${progress}%` }}
                transition={{ ease: 'easeOut' }}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
