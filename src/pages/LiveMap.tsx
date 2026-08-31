import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Filter, Flame, Layers, MapPin, MousePointerClick, Search, Video, X } from 'lucide-react'
import { useStore } from '@/data/store'
import type { IssueCategory, Report } from '@/types'
import { CATEGORY_META, CATEGORY_ORDER, STATUS_META } from '@/lib/catalog'
import { corroborationOf, isPublic, isTrafficPublic } from '@/lib/visibility'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { DemoDataButton } from '@/components/ui/DemoDataButton'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour, TourButton } from '@/components/ui/PageTour'
import { CivicMap, BucketDot, type MapBucket, type MapPoint } from '@/components/ui/CivicMap'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <MapPin className="h-5 w-5" />,
    title: 'Every open issue on one map',
    body: 'Each dot is a civic report, placed by the GPS on its photo and coloured by severity: red critical, amber high, yellow medium, green resolved, blue awaiting verification. Red diamonds are traffic violation hotspots.',
  },
  {
    icon: <Layers className="h-5 w-5" />,
    title: 'Shaded circles are wards',
    body: 'Reports are grouped into ward areas so you can see which part of the city a cluster belongs to. The tag on each circle shows the ward name and how many reports sit inside it.',
  },
  {
    icon: <Filter className="h-5 w-5" />,
    title: 'Filter and layer',
    body: 'Narrow by category, ward or status. Toggle the traffic and verification-request layers, or switch on the heatmap to see where reports concentrate.',
  },
  {
    icon: <MousePointerClick className="h-5 w-5" />,
    title: 'Clusters and detail',
    body: 'A circle with a number is several reports merged. Zoom in (scroll or the + button) to split it. Click any marker to jump to that report. Drag to pan.',
  },
]

const wardOf = (label?: string) => (label ? label.split(' · ')[0] : 'Unknown ward')

function bucketFor(r: Report): MapBucket {
  if (r.status === 'resolved') return 'resolved'
  if (r.category === 'public_safety') return 'safety'
  if (r.status === 'awaiting_verification') return 'awaiting'
  return r.severity === 'high' ? 'critical' : r.severity === 'medium' ? 'high' : 'medium'
}

type StatusFilter = 'all' | 'open' | 'awaiting_verification' | 'resolved'

export default function LiveMap() {
  const { reports: allReports, traffic } = useStore()
  const navigate = useNavigate()
  const tour = usePageTour('thirdeye:tour:map:v1')

  // the public map only shows verified reports; those held for manual review by
  // the authenticity engine are withheld until a human clears them
  const reports = useMemo(() => allReports.filter((r) => isPublic(r) && r.location), [allReports])

  const [cats, setCats] = useState<Set<IssueCategory>>(new Set())
  const [ward, setWard] = useState<string>('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [showTraffic, setShowTraffic] = useState(true)
  const [showVerify, setShowVerify] = useState(true)
  const [heatmap, setHeatmap] = useState(false)
  const [query, setQuery] = useState('')

  const wards = useMemo(
    () => [...new Set(reports.map((r) => wardOf(r.location.label)))].sort(),
    [reports],
  )

  const points = useMemo<MapPoint[]>(() => {
    const q = query.trim().toLowerCase()

    const reportPts: MapPoint[] = reports
      .filter((r) => (cats.size === 0 ? true : cats.has(r.category)))
      .filter((r) => ward === 'all' || wardOf(r.location.label) === ward)
      .filter((r) => {
        if (status === 'all') return true
        if (status === 'open') return r.status !== 'resolved'
        return r.status === status
      })
      .filter((r) => !q || (r.location.label ?? '').toLowerCase().includes(q) || r.title.toLowerCase().includes(q))
      .map((r) => ({
        id: r.id,
        lat: r.location.lat,
        lng: r.location.lng,
        kind: 'report' as const,
        bucket: bucketFor(r),
        verifying:
          r.status === 'awaiting_verification' ||
          (!!r.confirmations?.length && r.status !== 'resolved'),
        unverified: !!r.unverified && corroborationOf(r, reports).corroborated === false,
        title: r.title,
        ward: wardOf(r.location.label),
        label: r.location.label ?? '',
        to: `/reports/${r.id}`,
      }))

    const trafficPts: MapPoint[] = showTraffic
      ? traffic
          .filter((t) => isTrafficPublic(t) && t.location)
          .filter((t) => !q || (t.location!.label ?? '').toLowerCase().includes(q))
          .map((t) => ({
            id: t.id,
            lat: t.location!.lat,
            lng: t.location!.lng,
            kind: 'traffic' as const,
            bucket: 'critical' as const,
            title: `${t.summary.violations} violations · ${t.summary.vehiclesDetected} vehicles`,
            ward: wardOf(t.location!.label),
            label: t.location!.label ?? '',
            to: `/traffic/${t.id}`,
          }))
      : []

    return [...reportPts, ...trafficPts]
  }, [reports, traffic, cats, ward, status, showTraffic, query])

  const visible = showVerify ? points : points.filter((p) => !p.verifying)
  const listRows = [...visible].sort((a, b) => a.title.localeCompare(b.title))
  const verifyCount = points.filter((p) => p.verifying).length

  const toggleCat = (c: IssueCategory) =>
    setCats((prev) => {
      const n = new Set(prev)
      if (n.has(c)) n.delete(c)
      else n.add(c)
      return n
    })

  return (
    <div className="space-y-5">
      <Walkthrough
        open={tour.open}
        onClose={tour.close}
        steps={TOUR_STEPS}
        title="The live civic map"
        finishLabel="Explore the map"
      />

      <PageHeader
        kicker="Live civic map"
        title="Live Civic Map"
        description="Every reported civic issue and traffic hotspot across the wards, updating as reports come in and get verified."
        actions={<TourButton onClick={() => tour.setOpen(true)} />}
      />

      {/* filters */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by location or title…"
              className="h-8 w-56 rounded-lg border border-line bg-paper pl-8 pr-7 font-mono text-[11.5px] placeholder:font-sans placeholder:text-ink-faint focus:border-civic focus:outline-none"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <label className="flex items-center gap-1.5">
            <span className="eyebrow">Ward</span>
            <select
              value={ward}
              onChange={(e) => setWard(e.target.value)}
              className="h-8 rounded-lg border border-line bg-paper px-2 text-[11.5px] font-semibold text-ink-soft focus:border-civic focus:outline-none"
            >
              <option value="all">All wards</option>
              {wards.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="eyebrow">Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusFilter)}
              className="h-8 rounded-lg border border-line bg-paper px-2 text-[11.5px] font-semibold text-ink-soft focus:border-civic focus:outline-none"
            >
              <option value="all">Any status</option>
              <option value="open">Open</option>
              <option value="awaiting_verification">
                {STATUS_META.awaiting_verification.label}
              </option>
              <option value="resolved">Resolved</option>
            </select>
          </label>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <Toggle on={showTraffic} onClick={() => setShowTraffic((v) => !v)} icon={<Video className="h-3.5 w-3.5" />}>
              Traffic
            </Toggle>
            <Toggle on={showVerify} onClick={() => setShowVerify((v) => !v)} icon={<Layers className="h-3.5 w-3.5" />}>
              Verification requests{verifyCount ? ` · ${verifyCount}` : ''}
            </Toggle>
            <Toggle on={heatmap} onClick={() => setHeatmap((v) => !v)} icon={<Flame className="h-3.5 w-3.5" />}>
              Heatmap
            </Toggle>
          </div>
        </div>

        {/* category chips */}
        <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-line pt-2.5">
          {CATEGORY_ORDER.map((c) => (
            <button
              key={c}
              onClick={() => toggleCat(c)}
              className={cn(
                'rounded-md border px-2 py-1 text-[11px] font-semibold transition',
                cats.has(c)
                  ? 'border-navy bg-navy-50 text-navy'
                  : 'border-line text-ink-soft hover:border-civic',
              )}
            >
              {CATEGORY_META[c].label}
            </button>
          ))}
          {cats.size > 0 && (
            <button
              onClick={() => setCats(new Set())}
              className="rounded-md px-2 py-1 text-[11px] font-semibold text-civic hover:underline"
            >
              Clear
            </button>
          )}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
        <div className="h-[560px]">
          {visible.length === 0 ? (
            <Card className="flex h-full items-center justify-center">
              <EmptyState
                icon={<MapPin className="h-5 w-5" />}
                title="Nothing on the map"
                description={
                  reports.length === 0
                    ? 'Submit a civic report and it will appear here, or load the demo city to see the map in action.'
                    : 'No records match the current filters.'
                }
                action={reports.length === 0 ? <DemoDataButton size="sm" /> : undefined}
              />
            </Card>
          ) : (
            <CivicMap
              items={visible}
              heatmap={heatmap}
              focusWard={ward === 'all' ? undefined : ward}
              onOpen={(to) => navigate(to)}
            />
          )}
        </div>

        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[13px] font-bold text-ink">On the map</p>
            <span className="eyebrow">{visible.length} shown</span>
          </div>
          <ul className="max-h-[506px] divide-y divide-line overflow-auto">
            {listRows.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => navigate(p.to)}
                  className="flex w-full items-start gap-2.5 px-4 py-2.5 text-left transition hover:bg-canvas"
                >
                  {p.kind === 'traffic' ? (
                    <span className="mt-1 h-2.5 w-2.5 rotate-45 rounded-[2px] bg-danger" />
                  ) : (
                    <BucketDot bucket={p.bucket} className="mt-1" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-1 text-[12.5px] font-semibold text-ink">{p.title}</span>
                    <span className="block font-mono text-[10.5px] uppercase tracking-eyebrow text-ink-faint">
                      {p.ward}
                      {p.verifying ? ' · verify requested' : ''}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}

function Toggle({
  on,
  onClick,
  icon,
  children,
}: {
  on: boolean
  onClick: () => void
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold transition',
        on ? 'border-civic bg-civic-50 text-civic-600' : 'border-line text-ink-soft hover:border-civic',
      )}
    >
      {icon}
      {children}
    </button>
  )
}
