import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { BellOff, Camera, Clock3, Eye, X } from 'lucide-react'
import { useProximity, type ProximityAlert } from '@/context/ProximityContext'
import { formatDistance } from '@/lib/geo'

const KICKER: Record<ProximityAlert['kind'], string> = {
  hazard: 'Civic alert nearby',
  verify: 'Verification request',
  zone: 'Accident-prone zone',
}

/** Global slide-in Smart Civic Alerts. Informational hazards get View details /
 *  Ignore; unresolved issues that need a check get Verify now. */
export function ProximityAlerts() {
  const { alerts, dismiss, snooze, setEnabled } = useProximity()
  const navigate = useNavigate()

  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-40 flex flex-col items-center gap-2 px-4">
      <AnimatePresence initial={false}>
        {alerts.map((a) => (
          <motion.div
            key={a.id}
            layout
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="pointer-events-auto w-full max-w-md rounded-panel border border-civic/30 bg-paper p-3.5 shadow-float"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-civic-50 text-[15px]">
                {a.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] font-bold uppercase tracking-eyebrow text-civic-600">
                  {KICKER[a.kind]} · {formatDistance(a.km)}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold text-ink">{a.message}</p>
                {a.kind !== 'zone' && (
                  <p className="line-clamp-1 text-[11.5px] text-ink-soft">{a.title}</p>
                )}
              </div>
              <button
                onClick={() => dismiss(a.id)}
                className="rounded-md p-1 text-ink-faint transition hover:bg-canvas hover:text-ink"
                aria-label="Ignore"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2 pl-11">
              {a.kind === 'verify' ? (
                <button
                  onClick={() => {
                    navigate(`${a.to}?verify=1`)
                    dismiss(a.id)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-civic px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-civic-600"
                >
                  <Camera className="h-3.5 w-3.5" /> Verify now
                </button>
              ) : (
                <button
                  onClick={() => {
                    navigate(a.to)
                    dismiss(a.id)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-civic px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-civic-600"
                >
                  <Eye className="h-3.5 w-3.5" /> View details
                </button>
              )}
              <button
                onClick={() => dismiss(a.id)}
                className="rounded-lg border border-line px-3 py-1.5 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
              >
                {a.kind === 'verify' ? 'Skip' : 'Ignore'}
              </button>
              <button
                onClick={() => snooze(a.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
              >
                <Clock3 className="h-3.5 w-3.5" /> Remind me later
              </button>
            </div>

            <button
              onClick={() => setEnabled(false)}
              className="mt-2 ml-11 inline-flex items-center gap-1 text-[11px] font-medium text-ink-faint transition hover:text-ink-soft"
            >
              <BellOff className="h-3 w-3" /> Turn off nearby alerts
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
