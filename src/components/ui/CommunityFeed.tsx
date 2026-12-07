import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDownUp,
  Car,
  ChevronDown,
  Flame,
  Map as MapIcon,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react'
import type { GeoPoint, IssueCategory, Report } from '@/types'
import { useStore } from '@/data/store'
import { useAuth } from '@/context/AuthContext'
import { useLocality } from '@/context/LocationContext'
import { CATEGORY_META, CATEGORY_ORDER, SAFETY_KIND_META, SEVERITY_META, STATUS_META } from '@/lib/catalog'
import { computeLocalityFeed } from '@/lib/feed'
import { ICONS, iconKeyForReport } from '@/lib/issueIcons'
import { isPublic } from '@/lib/visibility'
import { citizenTrust, topContributors, avatarColor, initials } from '@/lib/communityTrust'
import { verificationOf, VERIFICATION_TONE } from '@/lib/verification'
import { TRUST_LEVELS } from '@/lib/trust'
import { distanceKm, formatDistance } from '@/lib/geo'
import { fmtRelative } from '@/lib/utils'
import { cn } from '@/lib/utils'

/** Round avatar. A photo when we have one, otherwise deterministic initials. */
export function Avatar({ name, photoURL, size = 34 }: { name: string; photoURL?: string; size?: number }) {
  if (photoURL) {
    return <img src={photoURL} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  }
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-mono font-bold text-white"
      style={{ width: size, height: size, background: avatarColor(name), fontSize: size * 0.36 }}
    >
      {initials(name)}
    </span>
  )
}

function TrustPill({ score, tone, label }: { score: number; tone: string; label: string }) {
  const t = TRUST_LEVELS[tone as keyof typeof TRUST_LEVELS] ?? TRUST_LEVELS.active
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-pill px-1.5 py-0.5 text-[10.5px] font-semibold',
        t.tone === 'emerald' && 'bg-emerald-soft text-emerald-ink',
        t.tone === 'civic' && 'bg-civic-50 text-civic-600',
        t.tone === 'amber' && 'bg-amber-soft text-amber-ink',
        t.tone === 'danger' && 'bg-danger-soft text-danger-ink',
      )}
      title={`Civic Trust ${score}/100`}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: t.dot }} />
      {label} · {score}
    </span>
  )
}

const SEV_HEX = { high: '#EA4335', medium: '#F29900', low: '#34A853' } as const
const SEV_TEXT = { high: 'text-danger', medium: 'text-amber-ink', low: 'text-emerald' } as const

/** One report in the feed: what it is, where, how bad, who filed it and how far to trust them. */
function ReportCard({
  r,
  km,
  trust,
  originWord,
  mePhoto,
  myName,
  onShowOnMap,
}: {
  r: Report
  km: number | null
  trust: ReturnType<typeof citizenTrust>
  originWord: string
  mePhoto?: string
  myName?: string
  onShowOnMap?: (id: string) => void
}) {
  const reporter = r.reporter?.name ?? 'Anonymous citizen'
  const isMine = !!myName && reporter === myName
  const Icon = ICONS[iconKeyForReport(r)]
  const catLabel =
    r.category === 'public_safety' && r.safetyKind ? SAFETY_KIND_META[r.safetyKind].label : CATEGORY_META[r.category].label
  const conf = r.detection?.confidence ?? r.detection?.authenticity?.score ?? null
  const ver = verificationOf(r)
  const resolved = r.status === 'resolved'

  return (
    <article
      className={cn(
        'group relative overflow-hidden rounded-xl border border-line bg-paper transition hover:border-civic/40 hover:shadow-sm',
        resolved && 'opacity-80',
      )}
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: resolved ? '#9AA5B1' : SEV_HEX[r.severity] }} />
      <div className="flex gap-3 p-3.5 pl-4">
        {r.beforeImage ? (
          <img
            src={r.beforeImage}
            alt=""
            loading="lazy"
            className="h-[72px] w-[72px] shrink-0 rounded-lg bg-canvas object-cover"
            onError={(e) => (e.currentTarget.style.display = 'none')}
          />
        ) : (
          <span className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-lg bg-canvas text-ink-soft">
            <Icon className="h-6 w-6" strokeWidth={1.8} />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <Link
              to={`/reports/${r.id}`}
              className="line-clamp-2 text-[14px] font-bold leading-snug text-ink after:absolute after:inset-0 hover:text-civic"
            >
              {r.title}
              {r.unverified && (
                <span className="ml-1.5 rounded bg-amber-soft px-1 py-px align-middle text-[10px] font-semibold text-amber-ink">
                  Unverified
                </span>
              )}
            </Link>
            <span className="shrink-0 pt-0.5 text-[11px] text-ink-faint">{fmtRelative(r.createdAt)}</span>
          </div>

          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-ink-soft">
            <span className="inline-flex items-center gap-1">
              <Icon className="h-3.5 w-3.5 text-ink-faint" strokeWidth={2} /> {catLabel}
            </span>
            <span className="text-line">·</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-ink-faint" /> {r.location?.area ?? r.location?.label?.split(' · ')[0] ?? 'Area'}
              {km != null && km < 900 && <span className="text-ink-faint">, {formatDistance(km)} {originWord}</span>}
            </span>
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span className={cn('inline-flex items-center gap-1', resolved ? 'text-ink-faint' : SEV_TEXT[r.severity])}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: resolved ? '#9AA5B1' : SEV_HEX[r.severity] }} />
              {SEVERITY_META[r.severity].label} severity
            </span>
            <span className="rounded-pill bg-canvas px-2 py-0.5 text-ink-soft">{STATUS_META[r.status].label}</span>
            <span className={cn('inline-flex items-center gap-1 rounded-pill px-2 py-0.5', VERIFICATION_TONE[ver.tone])}>
              <ShieldCheck className="h-3 w-3" strokeWidth={2.4} /> {ver.label}
            </span>
            {conf != null && (
              <span className="text-ink-faint" title="How confident the image check was">
                Confidence {conf}%
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 border-t border-line bg-canvas/40 px-4 py-2">
        <Avatar name={reporter} photoURL={isMine ? mePhoto : undefined} size={22} />
        <span className="min-w-[72px] flex-1 truncate text-[12px] text-ink-soft">
          <span className="font-semibold text-ink">{isMine ? 'You' : reporter}</span>
        </span>
        <TrustPill score={trust.score} tone={trust.level} label={trust.label} />
        <span className="ml-auto flex items-center gap-2">
          {onShowOnMap && r.location && (
            <button
              onClick={() => onShowOnMap(r.id)}
              aria-label="Show on map"
              title="Show on map"
              className="relative z-10 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-paper text-ink-soft transition hover:border-civic hover:text-civic"
            >
              <MapIcon className="h-3.5 w-3.5" />
            </button>
          )}
          <Link
            to={`/reports/${r.id}`}
            className="relative z-10 inline-flex items-center rounded-lg bg-civic px-2.5 py-1 text-[11.5px] font-semibold text-civic-on transition hover:bg-civic-bright"
          >
            View details
          </Link>
        </span>
      </div>
    </article>
  )
}

type SortKey = 'recent' | 'distance' | 'severity' | 'trust'
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recent', label: 'Newest first' },
  { key: 'distance', label: 'Closest first' },
  { key: 'severity', label: 'Most severe first' },
  { key: 'trust', label: 'Most trusted first' },
]
type View = 'all' | 'active' | 'verify' | 'resolved'
const VIEWS: { key: View; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'verify', label: 'Needs verification' },
  { key: 'resolved', label: 'Resolved' },
]
const matchView = (r: Report, v: View) =>
  v === 'all' ? true : v === 'active' ? r.status !== 'resolved' : v === 'verify' ? r.status === 'awaiting_verification' : r.status === 'resolved'

const RADII: { km: number | null; label: string }[] = [
  { km: 1, label: '1 km' },
  { km: 2, label: '2 km' },
  { km: 5, label: '5 km' },
  { km: 10, label: '10 km' },
  { km: null, label: 'Whole area' },
]
const SEV_W = { high: 3, medium: 2, low: 1 } as const
/** a reporter at or above this Civic Trust score counts as "trusted" */
const TRUSTED_SCORE = 70
const PAGE = 8

export function CommunityFeed({
  layout = 'wide',
  origin,
  maxKm,
  originLabel,
  onShowOnMap,
}: {
  /** 'panel' stacks everything in one column, for a narrow side panel next to the map */
  layout?: 'wide' | 'panel'
  origin?: GeoPoint
  /** starting distance limit for the full feed. The feed has its own control to change it. */
  maxKm?: number
  /** "you" when `origin` is the user's own position, otherwise the area name */
  originLabel?: string
  /** adds a "Show on map" action to each card */
  onShowOnMap?: (id: string) => void
}) {
  const { reports, traffic } = useStore()
  const { user } = useAuth()
  const { locality } = useLocality()

  const feed = useMemo(
    () => computeLocalityFeed(reports, traffic, locality.id, locality.area, locality.city),
    [reports, traffic, locality],
  )

  return (
    <FullFeed
      layout={layout}
      reports={reports}
      locality={locality}
      origin={origin}
      startKm={maxKm}
      originLabel={originLabel}
      trafficViolations={feed.trafficViolations}
      resolvedRecently={feed.resolvedRecently}
      user={user}
      onShowOnMap={onShowOnMap}
    />
  )
}

function FullFeed({
  layout,
  reports,
  locality,
  origin,
  startKm,
  originLabel,
  trafficViolations,
  resolvedRecently,
  user,
  onShowOnMap,
}: {
  layout: 'wide' | 'panel'
  reports: Report[]
  locality: ReturnType<typeof useLocality>['locality']
  origin?: GeoPoint
  startKm?: number
  originLabel?: string
  trafficViolations: number
  resolvedRecently: number
  user: ReturnType<typeof useAuth>['user']
  onShowOnMap?: (id: string) => void
}) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<SortKey>('recent')
  const [view, setView] = useState<View>('all')
  const [cats, setCats] = useState<Set<IssueCategory>>(new Set())
  // starts wide so the list is never empty because of a limit the person cannot see
  const [radius, setRadius] = useState<number | null>(null)
  const [trustedOnly, setTrustedOnly] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [flash, setFlash] = useState(0)
  // in the narrow panel the less-used filters sit behind one button so the cards come first
  const [moreOpen, setMoreOpen] = useState(layout === 'wide')
  const prevCount = useRef<number | null>(null)
  void startKm

  const originPoint = useMemo<GeoPoint>(
    () => origin ?? { lat: locality.lat, lng: locality.lng, label: locality.area },
    [origin?.lat, origin?.lng, locality.lat, locality.lng, locality.area], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const originWord = originLabel === 'you' ? 'from you' : `from ${originLabel ?? 'the centre'}`

  const inArea = (r: Report) =>
    !!r.location &&
    (r.location.localityId === locality.id ||
      r.location.area === locality.area ||
      (!!locality.city && r.location.city === locality.city))

  const scoped = useMemo(() => reports.filter((r) => isPublic(r) && inArea(r)), [reports, locality]) // eslint-disable-line react-hooks/exhaustive-deps

  // "+N new" when the area gains reports while this page is open
  useEffect(() => {
    const n = scoped.length
    if (prevCount.current != null && n > prevCount.current) {
      setFlash(n - prevCount.current)
      const t = setTimeout(() => setFlash(0), 4000)
      prevCount.current = n
      return () => clearTimeout(t)
    }
    prevCount.current = n
  }, [scoped.length])

  const contributors = useMemo(() => topContributors(reports, inArea, 5), [reports, locality]) // eslint-disable-line react-hooks/exhaustive-deps

  const enriched = useMemo(
    () =>
      scoped.map((r) => ({
        r,
        km: r.location ? distanceKm(originPoint, r.location) : 999,
        trust: citizenTrust(r.reporter?.name ?? 'Anonymous citizen', reports),
      })),
    [scoped, originPoint, reports],
  )

  const needle = q.trim().toLowerCase()
  const matchesText = (r: Report) =>
    !needle ||
    [r.title, r.description, CATEGORY_META[r.category].label, r.location?.area, r.reporter?.name]
      .filter(Boolean)
      .some((t) => String(t).toLowerCase().includes(needle))

  // the pool every count is taken from: distance, trust and search applied
  const pool = useMemo(
    () => enriched.filter((x) => (radius == null || x.km <= radius) && (!trustedOnly || x.trust.score >= TRUSTED_SCORE) && matchesText(x.r)),
    [enriched, radius, trustedOnly, needle], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const viewCounts = useMemo(() => {
    const c: Record<View, number> = { all: 0, active: 0, verify: 0, resolved: 0 }
    for (const x of pool) {
      if (cats.size && !cats.has(x.r.category)) continue
      for (const v of VIEWS) if (matchView(x.r, v.key)) c[v.key]++
    }
    return c
  }, [pool, cats])
  const catCounts = useMemo(() => {
    const m = new Map<IssueCategory, number>()
    for (const x of pool) if (matchView(x.r, view)) m.set(x.r.category, (m.get(x.r.category) ?? 0) + 1)
    return m
  }, [pool, view])

  const rows = useMemo(() => {
    const list = pool.filter((x) => matchView(x.r, view) && (cats.size === 0 || cats.has(x.r.category)))
    return list.sort((a, b) => {
      if (sort === 'distance') return a.km - b.km
      if (sort === 'trust') return b.trust.score - a.trust.score
      if (sort === 'severity') return SEV_W[b.r.severity] - SEV_W[a.r.severity] || +new Date(b.r.createdAt) - +new Date(a.r.createdAt)
      return +new Date(b.r.createdAt) - +new Date(a.r.createdAt)
    })
  }, [pool, view, cats, sort])

  // a new filter starts again from the first page
  useEffect(() => setLimit(PAGE), [view, cats, radius, trustedOnly, needle, sort])

  // the headline tiles describe the whole area and double as one-tap filters
  const tiles = useMemo(() => {
    const open = scoped.filter((r) => r.status !== 'resolved')
    return {
      active: open.length,
      safety: open.filter((r) => r.category === 'public_safety').length,
      verify: scoped.filter((r) => r.status === 'awaiting_verification').length,
    }
  }, [scoped])

  const filtered = view !== 'all' || cats.size > 0 || radius != null || trustedOnly || !!needle
  const clearAll = () => {
    setView('all')
    setCats(new Set())
    setRadius(null)
    setTrustedOnly(false)
    setQ('')
  }
  const toggleCat = (c: IssueCategory) =>
    setCats((cur) => {
      const n = new Set(cur)
      if (n.has(c)) n.delete(c)
      else n.add(c)
      return n
    })
  const shownRows = rows.slice(0, limit)

  const tile = (
    key: string,
    value: number,
    label: string,
    tone: string,
    Icon: typeof Flame,
    on: boolean,
    onClick?: () => void,
    to?: string,
  ) => {
    const panel = layout === 'panel'
    const body = panel ? (
      <>
        <Icon className={cn('h-3.5 w-3.5', tone)} strokeWidth={2.2} />
        <span className={cn('font-extrabold tabular-nums', tone)}>{value}</span>
        <span className="text-ink-soft">{label}</span>
      </>
    ) : (
      <>
        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper', tone)}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
        </span>
        <span className="min-w-0 text-left">
          <span className={cn('block text-[20px] font-extrabold leading-none tabular-nums', tone)}>{value}</span>
          <span className="mt-1 block text-[11.5px] leading-tight text-ink-soft">{label}</span>
        </span>
      </>
    )
    const cls = cn(
      'flex items-center transition',
      panel ? 'shrink-0 gap-1.5 rounded-pill border px-2.5 py-1 text-[11.5px] font-semibold' : 'gap-3 rounded-xl border px-3 py-2.5',
      on ? 'border-civic bg-civic-50/60 ring-1 ring-civic/30' : 'border-line bg-canvas hover:border-civic/40 hover:bg-paper',
    )
    return to ? (
      <Link key={key} to={to} className={cls}>
        {body}
      </Link>
    ) : (
      <button key={key} onClick={onClick} className={cls} aria-pressed={on}>
        {body}
      </button>
    )
  }

  return (
    <div className="space-y-4">
      {/* where, and a live pulse when something new lands */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[17px] font-extrabold text-ink">
            <MapPin className="h-[18px] w-[18px] text-civic" /> {locality.area}
          </p>
          <p className="mt-0.5 text-[12px] text-ink-soft">
            {locality.ward} · {locality.district}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {flash > 0 && (
            <span className="inline-flex items-center gap-1 rounded-pill bg-civic-50 px-2 py-1 text-[11px] font-bold text-civic-600">
              <Sparkles className="h-3 w-3" /> +{flash} new
            </span>
          )}
          {resolvedRecently > 0 && (
            <button
              onClick={() => {
                setView('resolved')
                setCats(new Set())
              }}
              className="inline-flex items-center gap-1 rounded-pill bg-emerald-soft px-2.5 py-1 text-[11px] font-bold text-emerald-ink hover:brightness-95"
            >
              <Flame className="h-3 w-3" /> {resolvedRecently} resolved recently
            </button>
          )}
        </div>
      </div>

      {/* the numbers, and each one filters the list below */}
      <div className={cn(layout === 'wide' ? 'grid grid-cols-2 gap-2 sm:grid-cols-4' : 'flex gap-1.5 overflow-x-auto [scrollbar-width:none]')}>
        {tile('a', tiles.active, layout === 'wide' ? 'Active civic issues' : 'Active', 'text-civic', MapPin, view === 'active' && cats.size === 0, () => {
          setView('active')
          setCats(new Set())
        })}
        {tile('s', tiles.safety, layout === 'wide' ? 'Public safety alerts' : 'Safety', 'text-danger', ShieldAlert, view === 'active' && cats.size === 1 && cats.has('public_safety'), () => {
          setView('active')
          setCats(new Set<IssueCategory>(['public_safety']))
        })}
        {tile('v', tiles.verify, layout === 'wide' ? 'Need verification' : 'To verify', 'text-amber-ink', ShieldCheck, view === 'verify' && cats.size === 0, () => {
          setView('verify')
          setCats(new Set())
        })}
        {tile('t', trafficViolations, layout === 'wide' ? 'Traffic violations' : 'Violations', 'text-ink', Car, false, undefined, '/traffic')}
      </div>

      {/* find things: search, status tabs, kind chips, and the options that change the list */}
      <div className="space-y-3 rounded-xl border border-line bg-paper p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by title, place or reporter"
              className="w-full rounded-lg border border-line bg-canvas py-2 pl-8 pr-8 text-[12.5px] text-ink placeholder:text-ink-faint focus:border-civic focus:outline-none"
            />
            {q && (
              <button onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink" aria-label="Clear search">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
          <label className="relative inline-flex items-center">
            <ArrowDownUp className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-faint" />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              aria-label="Sort reports"
              className="appearance-none rounded-lg border border-line bg-canvas py-2 pl-8 pr-8 text-[12.5px] font-semibold text-ink focus:border-civic focus:outline-none"
            >
              {SORTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-ink-faint" />
          </label>
        </div>

        {/* status */}
        <div className="flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]" role="tablist">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              role="tab"
              aria-selected={view === v.key}
              onClick={() => setView(v.key)}
              className={cn(
                '-mb-px shrink-0 border-b-2 px-3 py-2 text-[12.5px] font-semibold transition',
                view === v.key ? 'border-civic text-civic' : 'border-transparent text-ink-soft hover:text-ink',
              )}
            >
              {v.label} <span className={cn('ml-1 tabular-nums', view === v.key ? 'text-civic/70' : 'text-ink-faint')}>{viewCounts[v.key]}</span>
            </button>
          ))}
        </div>

        {layout === 'panel' && (
          <button
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            className="flex w-full items-center justify-between rounded-lg bg-canvas px-3 py-1.5 text-[12px] font-semibold text-ink-soft hover:text-ink"
          >
            <span>
              More filters
              {cats.size + (radius != null ? 1 : 0) + (trustedOnly ? 1 : 0) > 0 && (
                <span className="ml-1.5 rounded-full bg-civic px-1.5 text-[10.5px] font-bold leading-[16px] text-civic-on">
                  {cats.size + (radius != null ? 1 : 0) + (trustedOnly ? 1 : 0)}
                </span>
              )}
            </span>
            <ChevronDown className={cn('h-4 w-4 transition-transform', moreOpen && 'rotate-180')} />
          </button>
        )}

        {/* kind of issue */}
        <div className={cn('flex flex-wrap gap-1.5', !moreOpen && 'hidden')}>
          {CATEGORY_ORDER.filter((c) => (catCounts.get(c) ?? 0) > 0 || cats.has(c)).map((c) => {
            const CIcon = ICONS[iconKeyForReport({ category: c, safetyKind: undefined })]
            const on = cats.has(c)
            return (
              <button
                key={c}
                onClick={() => toggleCat(c)}
                aria-pressed={on}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-1 text-[12px] font-semibold transition',
                  on ? 'border-navy bg-navy text-canvas' : 'border-line text-ink-soft hover:border-ink-faint',
                )}
              >
                <CIcon className="h-3.5 w-3.5" strokeWidth={2.2} />
                {CATEGORY_META[c].label}
                <span className={cn('tabular-nums', on ? 'text-canvas/70' : 'text-ink-faint')}>{catCounts.get(c) ?? 0}</span>
              </button>
            )
          })}
        </div>

        {/* distance and trust */}
        <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3', !moreOpen && 'hidden')}>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-semibold text-ink-soft">Distance</span>
            <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5">
              {RADII.map((r) => (
                <button
                  key={r.label}
                  onClick={() => setRadius(r.km)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition',
                    radius === r.km ? 'bg-paper text-civic shadow-sm' : 'text-ink-soft hover:text-ink',
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <span className="text-[11.5px] text-ink-faint">{originWord}</span>
          </div>
          <button
            onClick={() => setTrustedOnly((v) => !v)}
            role="switch"
            aria-checked={trustedOnly}
            className="ml-auto inline-flex items-center gap-2 text-[12px] font-semibold text-ink-soft"
            title={`Only reports from people with a Civic Trust score of ${TRUSTED_SCORE} or more`}
          >
            <span className={cn('relative h-5 w-9 rounded-full transition', trustedOnly ? 'bg-civic' : 'bg-line')}>
              <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', trustedOnly ? 'left-[18px]' : 'left-0.5')} />
            </span>
            Trusted reporters only
          </button>
        </div>
      </div>

      <div className={cn('grid gap-4', layout === 'wide' && 'lg:grid-cols-[1fr_250px]')}>
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[12px] text-ink-soft">
            <p>
              Showing <strong className="text-ink">{shownRows.length}</strong> of {rows.length}
              {rows.length !== scoped.length && <span className="text-ink-faint"> (out of {scoped.length} in {locality.area})</span>}
            </p>
            {filtered && (
              <button onClick={clearAll} className="font-semibold text-civic hover:underline">
                Clear filters
              </button>
            )}
          </div>

          {rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center">
              <p className="text-[13.5px] font-bold text-ink">Nothing matches right now</p>
              <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-ink-soft">
                {needle
                  ? `No report mentions "${q.trim()}"${radius != null ? ` within ${radius} km` : ''}.`
                  : trustedOnly
                    ? 'No trusted reporter has filed anything that fits these filters.'
                    : radius != null
                      ? `Nothing here within ${radius} km ${originWord}.`
                      : `There is nothing like this in ${locality.area} yet.`}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {radius != null && (
                  <button onClick={() => setRadius(null)} className="rounded-lg bg-civic px-3 py-1.5 text-[12px] font-semibold text-civic-on hover:bg-civic-bright">
                    Show the whole area
                  </button>
                )}
                {trustedOnly && (
                  <button onClick={() => setTrustedOnly(false)} className="rounded-lg border border-line px-3 py-1.5 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic">
                    Include all reporters
                  </button>
                )}
                {filtered && (
                  <button onClick={clearAll} className="rounded-lg border border-line px-3 py-1.5 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic">
                    Clear all filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {shownRows.map(({ r, km, trust }) => (
                <ReportCard
                  key={r.id}
                  r={r}
                  km={km}
                  trust={trust}
                  originWord={originWord}
                  mePhoto={user?.photoURL}
                  myName={user?.name}
                  onShowOnMap={onShowOnMap}
                />
              ))}
              {rows.length > shownRows.length && (
                <button
                  onClick={() => setLimit((n) => n + PAGE)}
                  className="w-full rounded-xl border border-line bg-paper py-2.5 text-[12.5px] font-semibold text-ink-soft transition hover:border-civic hover:text-civic"
                >
                  Show {Math.min(PAGE, rows.length - shownRows.length)} more ({rows.length - shownRows.length} left)
                </button>
              )}
            </>
          )}
        </div>

        {/* the people who report most reliably here */}
        <aside className="h-fit rounded-xl border border-line bg-canvas p-3.5">
          <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
            <Trophy className="h-4 w-4 text-amber-ink" /> Top contributors
          </p>
          <p className="mt-0.5 text-[11px] text-ink-faint">Highest Civic Trust in {locality.area}</p>
          {contributors.length === 0 ? (
            <p className="mt-3 text-[11.5px] text-ink-faint">No contributors yet.</p>
          ) : (
            <ol className="mt-3 space-y-2.5">
              {contributors.map((c, i) => (
                <li key={c.name}>
                  <button
                    onClick={() => setQ(c.name)}
                    className="flex w-full items-center gap-2 rounded-lg p-1 text-left transition hover:bg-paper"
                    title={`See reports by ${c.name}`}
                  >
                    <span className="w-3 shrink-0 text-center font-mono text-[11px] font-bold text-ink-faint">{i + 1}</span>
                    <Avatar name={c.name} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 text-[12px] font-semibold text-ink">{c.name}</span>
                      <span className="flex items-center gap-1 text-[10.5px] text-ink-faint">
                        <ShieldCheck className="h-3 w-3" style={{ color: c.dot }} />
                        {c.label} · {c.resolved} resolved
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[12.5px] font-bold tabular-nums text-ink">{c.score}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </div>
  )
}
