import { Clock, Images, Layers, Navigation, ShieldCheck, X } from 'lucide-react'
import type { Report } from '@/types'
import { CATEGORY_META, SAFETY_KIND_META, SEVERITY_META, STATUS_META } from '@/lib/catalog'
import { ICONS, ICON_HEX, iconKeyForReport } from '@/lib/issueIcons'
import { formatDistance } from '@/lib/geo'
import { verificationOf, VERIFICATION_TONE } from '@/lib/verification'
import { cn, fmtRelative } from '@/lib/utils'

const SEV_CHIP = {
  high: 'bg-[#EA4335]/10 text-[#B3261E]',
  medium: 'bg-[#F29900]/12 text-[#A15C00]',
  low: 'bg-canvas text-ink-soft',
} as const

/**
 * The small card that opens when a marker is tapped. It answers the questions a person asks before
 * deciding whether to care: what is it, how far, how bad, can I trust it, how many people said so,
 * what does it look like, and when was it reported.
 */
export function MarkerCard({
  report,
  km,
  dir,
  fromLabel,
  reportsHere,
  onClose,
  onOpen,
}: {
  report: Report
  km: number
  dir: string
  /** "you", or the area the distance is measured from */
  fromLabel: string
  /** how many public reports sit at this same spot, this one included */
  reportsHere: number
  onClose: () => void
  onOpen: () => void
}) {
  const r = report
  const key = iconKeyForReport(r)
  const Icon = ICONS[key]
  const hex = r.status === 'resolved' ? '#9AA5B1' : ICON_HEX[key]
  const ver = verificationOf(r)
  const kind = r.category === 'public_safety' && r.safetyKind ? SAFETY_KIND_META[r.safetyKind].label : CATEGORY_META[r.category].label
  const photos = [
    r.beforeImage ? { src: r.beforeImage, tag: r.afterImage ? 'Before' : 'Photo' } : null,
    r.afterImage ? { src: r.afterImage, tag: 'After' } : null,
  ].filter((p): p is { src: string; tag: string } => !!p)

  return (
    <div className="absolute bottom-9 left-[var(--map-left,12px)] right-16 z-50 max-w-[380px] origin-bottom-left animate-[fx-pop-in_0.32s_cubic-bezier(0.2,0.8,0.2,1)_both] overflow-hidden rounded-2xl border border-line bg-paper shadow-xl">
      <span className="absolute inset-x-0 top-0 h-1" style={{ background: hex }} />
      <div className="p-3 pt-3.5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white" style={{ background: hex }}>
            <Icon className="h-[18px] w-[18px]" strokeWidth={2.3} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[14px] font-bold leading-snug text-ink">{r.title}</p>
            <p className="mt-0.5 text-[11.5px] text-ink-soft">
              {kind} · <span className="font-semibold text-ink">{formatDistance(km)}</span> {dir} of {fromLabel}
            </p>
          </div>
          <button
            onClick={onClose}
            className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-faint hover:bg-canvas"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {photos.length > 0 && (
          <div className="mt-2.5 flex gap-2" aria-label="Photos">
            {photos.map((p) => (
              <div key={p.tag} className="relative h-[74px] min-w-0 flex-1 overflow-hidden rounded-lg bg-canvas">
                <img src={p.src} alt="" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />
                <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-black/55 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-white">
                  <Images className="h-2.5 w-2.5" /> {p.tag}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className={cn('rounded-pill px-2 py-0.5', SEV_CHIP[r.severity])}>{SEVERITY_META[r.severity].label} severity</span>
          <span className={cn('inline-flex items-center gap-1 rounded-pill px-2 py-0.5', VERIFICATION_TONE[ver.tone])}>
            <ShieldCheck className="h-3 w-3" strokeWidth={2.4} /> {ver.label}
          </span>
          <span className="inline-flex items-center gap-1 rounded-pill bg-canvas px-2 py-0.5 text-ink-soft">
            <Layers className="h-3 w-3" /> {reportsHere} report{reportsHere === 1 ? '' : 's'} here
          </span>
          <span className="rounded-pill bg-canvas px-2 py-0.5 text-ink-soft">{STATUS_META[r.status].label}</span>
        </div>

        <p className="mt-2 flex items-center gap-1 text-[11px] text-ink-faint">
          <Clock className="h-3 w-3" /> Reported {fmtRelative(r.createdAt)}
          {r.updatedAt !== r.createdAt && <span> · updated {fmtRelative(r.updatedAt)}</span>}
        </p>

        <div className="mt-2.5 flex gap-2">
          <button onClick={onOpen} className="flex-1 rounded-lg bg-civic px-3 py-1.5 text-[12px] font-semibold text-civic-on hover:bg-civic-bright">
            Open report
          </button>
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${r.location.lat},${r.location.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
          >
            <Navigation className="h-3.5 w-3.5" /> Directions
          </a>
        </div>
      </div>
    </div>
  )
}
