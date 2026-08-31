import { useState } from 'react'
import { Check, ChevronDown, LocateFixed, MapPin, Navigation } from 'lucide-react'
import { useLocality } from '@/context/LocationContext'
import { useClickOutside } from '@/lib/hooks'
import { cn } from '@/lib/utils'

/** Header control: shows the current locality and lets the user switch it (for demo). */
export function LocalityChip() {
  const { locality, localities, manual, gpsLive, detected, setLocality } = useLocality()
  const [open, setOpen] = useState(false)
  const ref = useClickOutside<HTMLDivElement>(() => setOpen(false))
  const following = !manual && gpsLive
  const onDetected = !manual && detected != null

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex items-center gap-1.5 rounded-lg border border-line bg-paper py-1.5 pl-2 pr-1.5 text-[12px] font-semibold text-ink-soft transition hover:border-civic hover:text-civic',
          open && 'border-civic text-civic',
        )}
        title="Current locality"
      >
        <span className="relative">
          <MapPin className="h-3.5 w-3.5 text-civic" />
          {following && (
            <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-emerald ring-2 ring-paper" />
          )}
        </span>
        <span className="hidden max-w-[9rem] truncate sm:inline">{locality.area}</span>
        <ChevronDown className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-40 w-64 overflow-hidden rounded-card border border-line bg-paper shadow-float">
          <div className="border-b border-line px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
              Viewing reports in
            </p>
            <p className="text-[13px] font-bold text-ink">
              {locality.area} <span className="font-normal text-ink-faint">· {locality.district}</span>
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-soft">
              {manual ? (
                'Locked to this area for the demo.'
              ) : (
                <>
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      following ? 'bg-emerald' : 'bg-ink-faint',
                    )}
                  />
                  {onDetected
                    ? 'Detected from your GPS location.'
                    : following
                      ? 'Following your device location live.'
                      : 'Waiting for a GPS fix. Showing the nearest area.'}
                </>
              )}
            </p>
          </div>
          {detected && (
            <button
              onClick={() => {
                setLocality(null)
                setOpen(false)
              }}
              className={cn(
                'flex w-full items-center justify-between gap-2 border-b border-line px-3 py-2.5 text-left text-[12.5px] hover:bg-canvas',
                onDetected && 'bg-civic-50',
              )}
            >
              <span className="flex items-center gap-2">
                <LocateFixed className="h-3.5 w-3.5 text-civic" />
                <span>
                  <span className="font-semibold text-ink">{detected.area}</span>
                  <span className="block text-[11px] text-ink-faint">
                    Current location (GPS) · {detected.city}
                  </span>
                </span>
              </span>
              {onDetected && <Check className="h-3.5 w-3.5 text-civic" />}
            </button>
          )}
          <p className="border-b border-line px-3 pb-1.5 pt-2 font-mono text-[9px] uppercase tracking-eyebrow text-ink-faint">
            {detected ? 'Or pick a demo area' : `Areas (${localities.length})`}
          </p>
          <ul className="max-h-72 overflow-auto py-1">
            {localities.map((l) => (
              <li key={l.id}>
                <button
                  onClick={() => {
                    setLocality(l.id)
                    setOpen(false)
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12.5px] hover:bg-canvas"
                >
                  <span>
                    <span className="font-semibold text-ink">{l.area}</span>
                    <span className="block text-[11px] text-ink-faint">{l.city} · {l.district}</span>
                  </span>
                  {l.id === locality.id && <Check className="h-3.5 w-3.5 text-civic" />}
                </button>
              </li>
            ))}
          </ul>
          {manual && (
            <button
              onClick={() => {
                setLocality(null)
                setOpen(false)
              }}
              className="flex w-full items-center gap-2 border-t border-line px-3 py-2.5 text-[12px] font-semibold text-civic hover:bg-canvas"
            >
              <Navigation className="h-3.5 w-3.5" /> Use my current location
            </button>
          )}
        </div>
      )}
    </div>
  )
}
