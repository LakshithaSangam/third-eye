import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { BellOff, Camera, Clock3, Eye, MapPin, X } from 'lucide-react'
import { useProximity, type ProximityAlert } from '@/context/ProximityContext'
import { ICONS } from '@/lib/issueIcons'
import { formatDistance } from '@/lib/geo'
import { cn } from '@/lib/utils'

/** The first word of an alert says how seriously to take it, so a driver can read it at a glance. */
const URGENCY_WORD: Record<ProximityAlert['urgency'], string> = {
  urgent: 'Warning',
  warn: 'Caution',
  info: 'Heads up',
}
const kicker = (a: ProximityAlert) => (a.kind === 'verify' ? 'Verification request' : URGENCY_WORD[a.urgency])

/** Flat, muted colours. The edge and the icon carry the urgency, nothing shouts. */
const TONE: Record<ProximityAlert['urgency'], { edge: string; icon: string; text: string }> = {
  urgent: { edge: 'border-l-[#C5392D]', icon: 'bg-[#C5392D]/10 text-[#C5392D]', text: 'text-[#C5392D]' },
  warn: { edge: 'border-l-[#D9731A]', icon: 'bg-[#D9731A]/10 text-[#B85F10]', text: 'text-[#B85F10]' },
  info: { edge: 'border-l-[#1A73E8]', icon: 'bg-[#1A73E8]/10 text-[#1A73E8]', text: 'text-[#1A73E8]' },
}

/** "120 m ahead", "80 m behind you", or "120 m away" when the direction is not known. */
const phrase = (a: ProximityAlert) =>
  `${formatDistance(a.km)} ${a.ahead === true ? 'ahead' : a.ahead === false ? 'behind you' : 'away'}`

/** Nearby alerts that slide in over the page. Built to stay out of the way: only the most urgent
 *  one is a full card, any others are single lines, and they clear themselves after a while.
 *  Distances switch to km past 1 km on their own. */
export function ProximityAlerts() {
  const { alerts, dismiss, snooze, setEnabled } = useProximity()
  const navigate = useNavigate()
  // tapping the phone's own notification opens the same details the banner would
  useEffect(() => {
    const open = (e: Event) => {
      const d = (e as CustomEvent<{ to?: string; verify?: boolean }>).detail
      if (d?.to) navigate(d.verify ? `${d.to}?verify=1` : d.to)
    }
    window.addEventListener('thirdeye:open-alert', open)
    return () => window.removeEventListener('thirdeye:open-alert', open)
  }, [navigate])
  const [lead, ...rest] = alerts
  const LeadIcon = lead ? ICONS[lead.icon] : null

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[72px] z-[70] flex flex-col items-center gap-1.5 px-3">
      <AnimatePresence initial={false}>
        {lead && LeadIcon && (
          <motion.div
            key={lead.id}
            layout
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            role="alert"
            className={cn(
              'pointer-events-auto w-full max-w-md rounded-xl border border-l-4 border-line bg-paper p-3 shadow-[0_6px_24px_rgba(15,23,42,0.18)]',
              TONE[lead.urgency].edge,
            )}
          >
            <div className="flex items-start gap-3">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', TONE[lead.urgency].icon)}>
                <LeadIcon className="h-[18px] w-[18px]" strokeWidth={2.1} />
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn('text-[11.5px] font-bold uppercase tracking-wide', TONE[lead.urgency].text)}>{kicker(lead)}</p>
                <p className="mt-0.5 line-clamp-2 text-[14px] font-semibold leading-snug text-ink">
                  {lead.kind === 'zone' ? lead.title : lead.message} <span className="tabular-nums text-ink-soft">· {phrase(lead)}</span>
                </p>
                <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-ink-soft">
                  {lead.kind === 'zone' ? lead.message : lead.title}
                </p>
                <p className="mt-1 flex items-center gap-1 text-[11px] text-ink-faint">
                  <MapPin className="h-3 w-3" /> {lead.place}
                </p>
              </div>
              <button
                onClick={() => dismiss(lead.id)}
                className="rounded-md p-1 text-ink-faint hover:bg-canvas hover:text-ink"
                aria-label="Ignore"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-12">
              <button
                onClick={() => {
                  navigate(lead.kind === 'verify' ? `${lead.to}?verify=1` : lead.to)
                  dismiss(lead.id)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-[12px] font-semibold text-canvas hover:bg-navy-600"
              >
                {lead.kind === 'verify' ? <Camera className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {lead.kind === 'verify' ? 'Verify now' : 'Details'}
              </button>
              <button
                onClick={() => snooze(lead.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft hover:bg-canvas"
              >
                <Clock3 className="h-3.5 w-3.5" /> Later
              </button>
              <button
                onClick={() => setEnabled(false)}
                className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-ink-faint hover:text-ink-soft"
                title="Turn off nearby alerts"
              >
                <BellOff className="h-3 w-3" /> Turn off
              </button>
            </div>
          </motion.div>
        )}

        {rest.map((a) => {
          const Icon = ICONS[a.icon]
          return (
            <motion.button
              key={a.id}
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              onClick={() => {
                navigate(a.to)
                dismiss(a.id)
              }}
              className={cn(
                'pointer-events-auto flex w-full max-w-md items-center gap-2.5 rounded-lg border border-l-4 border-line bg-paper px-3 py-2 text-left shadow-md',
                TONE[a.urgency].edge,
              )}
            >
              <Icon className={cn('h-4 w-4 shrink-0', TONE[a.urgency].text)} strokeWidth={2.1} />
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{a.kind === 'zone' ? a.title : a.message}</span>
              <span className="shrink-0 text-[11.5px] tabular-nums text-ink-soft">{phrase(a)}</span>
              <span
                role="button"
                aria-label="Ignore"
                onClick={(e) => {
                  e.stopPropagation()
                  dismiss(a.id)
                }}
                className="rounded p-0.5 text-ink-faint hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </span>
            </motion.button>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
