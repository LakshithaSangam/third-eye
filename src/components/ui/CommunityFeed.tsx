import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDownUp,
  Flame,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react'
import type { GeoPoint, IssueCategory, Report } from '@/types'
import { useStore } from '@/data/store'
import { useAuth } from '@/context/AuthContext'
import { useLocality } from '@/context/LocationContext'
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  SAFETY_KIND_META,
  SEVERITY_META,
  STATUS_META,
} from '@/lib/catalog'
import { computeLocalityFeed } from '@/lib/feed'
import { isPublic } from '@/lib/visibility'
import { citizenTrust, topContributors, avatarColor, initials } from '@/lib/communityTrust'
import { TRUST_LEVELS } from '@/lib/trust'
import { distanceKm, formatDistance } from '@/lib/geo'
import { fmtRelative } from '@/lib/utils'
import { cn } from '@/lib/utils'

/** Round avatar — photo when we have one, otherwise deterministic initials. */
export function Avatar({
  name,
  photoURL,
  size = 34,
}: {
  name: string
  photoURL?: string
  size?: number
}) {
  if (photoURL) {
    return (
      <img
        src={photoURL}
        alt=""
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    )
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
        'inline-flex items-center gap-1 rounded-pill px-1.5 py-0.5 text-[10px] font-bold',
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

/** Full community-feed card — who filed it, how trusted they are, where and what. */
function CommunityCard({
  r,
  reports,
  origin,
  mePhoto,
  myName,
}: {
  r: Report
  reports: Report[]
  origin: GeoPoint
  mePhoto?: string
  myName?: string
}) {
  const reporter = r.reporter?.name ?? 'Anonymous citizen'
  const trust = citizenTrust(reporter, reports)
  const km = r.location ? distanceKm(origin, r.location) : null
  const catLabel =
    r.category === 'public_safety' && r.safetyKind
      ? `${SAFETY_KIND_META[r.safetyKind].icon} ${SAFETY_KIND_META[r.safetyKind].label}`
      : CATEGORY_META[r.category].label
  const conf = r.detection?.confidence ?? r.detection?.authenticity?.score ?? null
  const isMine = !!myName && reporter === myName

  return (
    <Link
      to={`/reports/${r.id}`}
      className="block rounded-xl border border-line bg-paper p-3.5 transition hover:border-civic/50 hover:bg-canvas"
    >
      <div className="flex items-center gap-2.5">
        <Avatar name={reporter} photoURL={isMine ? mePhoto : undefined} size={34} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
            <span className="truncate">{reporter}</span>
            {isMine && (
              <span className="rounded-[3px] bg-civic-50 px-1 font-mono text-[9px] font-bold uppercase tracking-eyebrow text-civic-600">
                You
              </span>
            )}
          </p>
          <div className="mt-0.5">
            <TrustPill score={trust.score} tone={trust.level} label={trust.label} />
          </div>
        </div>
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
          {fmtRelative(r.createdAt)}
        </span>
      </div>

      <p className="mt-2.5 line-clamp-1 text-[13.5px] font-semibold text-ink">
        {r.title}
        {r.unverified && (
          <span className="ml-1.5 rounded-[3px] bg-amber-soft px-1 py-px align-middle font-mono text-[9px] font-bold uppercase tracking-eyebrow text-amber-ink">
            Unverified
          </span>
        )}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
        <span className="inline-flex items-center gap-1 text-ink-soft">
          <MapPin className="h-3 w-3 text-civic" />
          {r.location?.area ?? r.location?.label?.split(' · ')[0] ?? 'Area'}
          {km != null && <span className="text-ink-faint"> · {formatDistance(km)}</span>}
        </span>
        <span>{catLabel}</span>
        <span
          className={cn(
            r.severity === 'high'
              ? 'text-danger'
              : r.severity === 'medium'
                ? 'text-amber-ink'
                : 'text-emerald',
          )}
        >
          {SEVERITY_META[r.severity].label}
        </span>
        {conf != null && <span>AI {conf}%</span>}
        <span className="ml-auto rounded-[3px] bg-canvas px-1.5 py-0.5 text-ink-soft">
          {STATUS_META[r.status].label}
        </span>
      </div>
    </Link>
  )
}

type SortKey = 'recent' | 'distance' | 'trust' | 'severity'
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recent', label: 'Most recent' },
  { key: 'distance', label: 'Distance' },
  { key: 'trust', label: 'Trust score' },
  { key: 'severity', label: 'Severity' },
]
const STATUS_FILTERS = ['submitted', 'under_review', 'awaiting_verification', 'resolved'] as const
const SEV_W = { high: 3, medium: 2, low: 1 } as const

export function CommunityFeed({
  variant = 'full',
  origin,
  maxKm,
}: {
  variant?: 'full' | 'compact'
  origin?: GeoPoint
  /** only show reports within this many km of `origin` (full variant) */
  maxKm?: number
}) {
  const { reports, traffic } = useStore()
  const { user } = useAuth()
  const { locality } = useLocality()

  const feed = useMemo(
    () => computeLocalityFeed(reports, traffic, locality.id, locality.area, locality.city),
    [reports, traffic, locality],
  )

  const stats = [
    { label: 'Active civic issues', value: feed.activeIssues, tone: 'text-ink' },
    { label: 'Traffic violations', value: feed.trafficViolations, tone: 'text-danger' },
    { label: 'Public safety alerts', value: feed.safetyAlerts, tone: 'text-danger' },
    { label: 'Verification requests', value: feed.verificationRequests, tone: 'text-amber-ink' },
  ]

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">Current area</p>
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-ink">
          <MapPin className="h-4 w-4 text-civic" /> {locality.area}
        </p>
        <p className="text-[11.5px] text-ink-soft">
          {locality.ward} · {locality.district}
        </p>
      </div>
      {feed.resolvedRecently > 0 && (
        <span className="inline-flex items-center gap-1 rounded-pill bg-emerald-soft px-2 py-1 text-[10.5px] font-bold text-emerald-ink">
          <Flame className="h-3 w-3" /> {feed.resolvedRecently} resolved recently
        </span>
      )}
    </div>
  )

  if (variant === 'compact') {
    return (
      <div className="space-y-3">
        {header}
        <div className="grid grid-cols-2 gap-2">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg border border-line bg-canvas px-3 py-2">
              <p className={cn('font-mono text-[19px] font-bold tabular-nums', s.tone)}>{s.value}</p>
              <p className="text-[10.5px] leading-tight text-ink-faint">{s.label}</p>
            </div>
          ))}
        </div>
        <Link
          to="/nearby"
          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-civic hover:underline"
        >
          Open the community feed →
        </Link>
      </div>
    )
  }

  return (
    <FullFeed
      reports={reports}
      locality={locality}
      origin={origin}
      maxKm={maxKm}
      stats={stats}
      header={header}
      user={user}
    />
  )
}

function FullFeed({
  reports,
  locality,
  origin,
  maxKm,
  stats,
  header,
  user,
}: {
  reports: Report[]
  locality: ReturnType<typeof useLocality>['locality']
  origin?: GeoPoint
  maxKm?: number
  stats: { label: string; value: number; tone: string }[]
  header: ReactNode
  user: ReturnType<typeof useAuth>['user']
}) {
  const [sort, setSort] = useState<SortKey>('recent')
  const [cats, setCats] = useState<Set<IssueCategory>>(new Set())
  const [statuses, setStatuses] = useState<Set<string>>(new Set())
  const [minTrust, setMinTrust] = useState(0)
  const [flash, setFlash] = useState(0)
  const prevCount = useRef<number | null>(null)

  const originPoint: GeoPoint = origin ?? { lat: locality.lat, lng: locality.lng, label: locality.area }

  const inArea = (r: Report) =>
    !!r.location &&
    (r.location.localityId === locality.id ||
      r.location.area === locality.area ||
      (!!locality.city && r.location.city === locality.city))

  const scoped = useMemo(
    () => reports.filter((r) => isPublic(r) && inArea(r)),
    [reports, locality],
  )

  // subtle "＋N new" pulse when the locality gains reports (same tab or cross-tab)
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

  const contributors = useMemo(() => topContributors(reports, inArea, 5), [reports, locality])

  const rows = useMemo(() => {
    let list = scoped
      .map((r) => ({
        r,
        km: r.location ? distanceKm(originPoint, r.location) : 999,
        trust: citizenTrust(r.reporter?.name ?? 'Anonymous citizen', reports).score,
      }))
      .filter((x) => (maxKm == null ? true : x.km <= maxKm))
      .filter((x) => (cats.size === 0 ? true : cats.has(x.r.category)))
      .filter((x) => (statuses.size === 0 ? true : statuses.has(x.r.status)))
      .filter((x) => x.trust >= minTrust)

    list = list.sort((a, b) => {
      if (sort === 'distance') return a.km - b.km
      if (sort === 'trust') return b.trust - a.trust
      if (sort === 'severity') return SEV_W[b.r.severity] - SEV_W[a.r.severity]
      return +new Date(b.r.createdAt) - +new Date(a.r.createdAt)
    })
    return list
  }, [scoped, cats, statuses, minTrust, sort, originPoint, reports, maxKm])

  function toggle<T>(set: Set<T>, v: T, apply: (s: Set<T>) => void) {
    const n = new Set(set)
    if (n.has(v)) n.delete(v)
    else n.add(v)
    apply(n)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        {header}
        {flash > 0 && (
          <span className="inline-flex items-center gap-1 rounded-pill bg-civic-50 px-2 py-1 text-[10.5px] font-bold text-civic-600">
            <Sparkles className="h-3 w-3" /> +{flash} new
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-line bg-canvas px-3 py-2.5">
            <p className={cn('font-mono text-[20px] font-bold tabular-nums', s.tone)}>{s.value}</p>
            <p className="text-[10.5px] leading-tight text-ink-faint">{s.label}</p>
          </div>
        ))}
      </div>

      {/* filters */}
      <div className="space-y-2 border-t border-line pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
            <ArrowDownUp className="h-3 w-3" /> Sort
          </span>
          <div className="inline-flex rounded-lg border border-line bg-paper p-0.5">
            {SORTS.map((s) => (
              <button
                key={s.key}
                onClick={() => setSort(s.key)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-semibold transition',
                  sort === s.key ? 'bg-civic text-white' : 'text-ink-soft hover:text-navy',
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
          <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-soft">
            Min trust {minTrust > 0 && <span className="tabular-nums text-civic-600">{minTrust}</span>}
            <input
              type="range"
              min={0}
              max={95}
              step={5}
              value={minTrust}
              onChange={(e) => setMinTrust(Number(e.target.value))}
              className="h-1 w-24 accent-civic"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_ORDER.map((c) => (
            <button
              key={c}
              onClick={() => toggle(cats, c, setCats)}
              className={cn(
                'rounded-pill border px-2 py-0.5 text-[11px] font-semibold transition',
                cats.has(c)
                  ? 'border-civic bg-civic-50 text-civic-600'
                  : 'border-line text-ink-faint hover:border-ink-faint',
              )}
            >
              {CATEGORY_META[c].label}
            </button>
          ))}
          <span className="mx-1 w-px self-stretch bg-line" />
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              onClick={() => toggle(statuses, s, setStatuses)}
              className={cn(
                'rounded-pill border px-2 py-0.5 text-[11px] font-semibold transition',
                statuses.has(s)
                  ? 'border-navy bg-navy-50 text-navy'
                  : 'border-line text-ink-faint hover:border-ink-faint',
              )}
            >
              {STATUS_META[s].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
        <div className="space-y-2.5">
          {rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-[12px] text-ink-faint">
              No reports match these filters in {locality.area}.
            </p>
          ) : (
            rows.map(({ r }) => (
              <CommunityCard
                key={r.id}
                r={r}
                reports={reports}
                origin={originPoint}
                mePhoto={user?.photoURL}
                myName={user?.name}
              />
            ))
          )}
        </div>

        {/* Top Community Contributors */}
        <aside className="h-fit rounded-xl border border-line bg-canvas p-3.5">
          <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
            <Trophy className="h-3.5 w-3.5 text-amber-ink" /> Top contributors
          </p>
          <p className="mt-0.5 text-[10.5px] text-ink-faint">Highest Civic Trust in {locality.area}</p>
          {contributors.length === 0 ? (
            <p className="mt-3 text-[11px] text-ink-faint">No contributors yet.</p>
          ) : (
            <ol className="mt-2.5 space-y-2">
              {contributors.map((c, i) => (
                <li key={c.name} className="flex items-center gap-2">
                  <span className="w-3 shrink-0 text-center font-mono text-[11px] font-bold text-ink-faint">
                    {i + 1}
                  </span>
                  <Avatar name={c.name} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-1 text-[11.5px] font-semibold text-ink">{c.name}</span>
                    <span className="flex items-center gap-1 text-[10px] text-ink-faint">
                      <ShieldCheck className="h-2.5 w-2.5" style={{ color: c.dot }} />
                      {c.label} · {c.resolved} resolved
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[12px] font-bold tabular-nums text-ink">
                    {c.score}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </div>
  )
}
