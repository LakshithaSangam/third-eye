import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Clock, Layers, MapPin, TrendingUp } from 'lucide-react'
import { useStore } from '@/data/store'
import { useLocality } from '@/context/LocationContext'
import { CATEGORY_META } from '@/lib/catalog'
import { computeWardAnalytics } from '@/lib/analytics'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
import { Glyph } from '@/components/ui/Glyph'
import { EmptyState } from '@/components/ui/EmptyState'
import { DemoDataButton } from '@/components/ui/DemoDataButton'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour, TourButton } from '@/components/ui/PageTour'
import { BarRows, ColumnChart, VolumeGrid } from '@/components/ui/MiniChart'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <Layers className="h-5 w-5" />,
    title: 'A municipal view of the data',
    body: 'This dashboard rolls every civic report and traffic analysis up by ward, so a ward officer can see where the load is and how fast things get fixed.',
  },
  {
    icon: <Clock className="h-5 w-5" />,
    title: 'Pick a time window',
    body: 'Switch between the last 7, 30 or 90 days. Every KPI, table and chart below recalculates for that window. The red chip flags the ward with the most high-priority open issues.',
  },
  {
    icon: <TrendingUp className="h-5 w-5" />,
    title: 'KPIs and the ward table',
    body: 'The cards up top are totals for the window. The table breaks them down per ward: reports, resolution rate, pending count, average response time and the top issue category.',
  },
  {
    icon: <MapPin className="h-5 w-5" />,
    title: 'Trends and hotspots',
    body: 'The charts show reporting volume by ward and the weekly and monthly trend lines, so you can tell whether a ward is improving or slipping.',
  },
]

const RANGES = [
  { d: 7, label: '7 days' },
  { d: 30, label: '30 days' },
  { d: 90, label: '90 days' },
]
const CAT_TONE: Record<string, string> = {
  pothole: '#BC3D3D',
  damaged_road: '#C9852B',
  waterlogging: '#2E6FA0',
  broken_streetlight: '#8A5AA8',
  garbage: '#2F8659',
  public_safety: '#8A3FFC',
  other: '#4B5A61',
}

const fmtHours = (h: number | null) =>
  h == null ? 'n/a' : h < 48 ? `${Math.round(h)} h` : `${(h / 24).toFixed(1)} d`

export default function WardAnalytics() {
  const { reports, traffic } = useStore()
  const { strictCamera, setStrictCamera, authThreshold, setAuthThreshold } = useLocality()
  const tour = usePageTour('thirdeye:tour:analytics:v1')
  const navigate = useNavigate()
  const [range, setRange] = useState(30)
  const [ward, setWard] = useState('all')

  const a = useMemo(
    () => computeWardAnalytics(reports, traffic, range),
    [reports, traffic, range],
  )

  const rows = ward === 'all' ? a.wards : a.wards.filter((w) => w.ward === ward)

  const kpis = [
    { label: 'Total reports', value: a.totals.reports, icon: <Layers className="h-4 w-4" /> },
    {
      label: 'Resolution rate',
      value: `${a.totals.resolutionRate}%`,
      icon: <TrendingUp className="h-4 w-4" />,
      accent: 'emerald' as const,
    },
    {
      label: 'Avg response time',
      value: fmtHours(a.totals.avgResponseHours),
      icon: <Clock className="h-4 w-4" />,
    },
    {
      label: 'Pending issues',
      value: a.totals.pending,
      icon: <AlertTriangle className="h-4 w-4" />,
      accent: 'amber' as const,
    },
    {
      label: 'Traffic violations',
      value: a.totals.trafficViolations,
      icon: <MapPin className="h-4 w-4" />,
      accent: 'danger' as const,
    },
  ]

  return (
    <div className="space-y-5">
      <Walkthrough
        open={tour.open}
        onClose={tour.close}
        steps={TOUR_STEPS}
        title="Ward analytics"
        finishLabel="Open the dashboard"
      />

      <PageHeader
        kicker="Ward analytics"
        title="Ward Analytics Dashboard"
        description="Municipal view of reporting volume, resolution performance and hotspots across the wards."
        actions={<TourButton onClick={() => tour.setOpen(true)} />}
      />

      {/* filters */}
      <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3.5">
        <label className="flex items-center gap-1.5">
          <span className="eyebrow">Window</span>
          <div className="inline-flex rounded-lg border border-line bg-paper p-0.5">
            {RANGES.map((r) => (
              <button
                key={r.d}
                onClick={() => setRange(r.d)}
                className={cn(
                  'rounded-md px-2.5 py-1 font-mono text-[11px] font-bold transition',
                  range === r.d ? 'bg-civic text-white' : 'text-ink-soft hover:text-navy',
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
        </label>
        <label className="flex items-center gap-1.5">
          <span className="eyebrow">Ward</span>
          <select
            value={ward}
            onChange={(e) => setWard(e.target.value)}
            className="h-8 rounded-lg border border-line bg-paper px-2 text-[11.5px] font-semibold text-ink-soft focus:border-civic focus:outline-none"
          >
            <option value="all">All wards</option>
            {a.wards.map((w) => (
              <option key={w.ward} value={w.ward}>
                {w.ward}
              </option>
            ))}
          </select>
        </label>
        {a.highestPriorityWard && (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-danger/25 bg-danger-soft px-2.5 py-1.5 text-[11.5px] font-semibold text-danger-ink">
            <AlertTriangle className="h-3.5 w-3.5" /> Highest priority: {a.highestPriorityWard}
          </span>
        )}
      </Card>

      {a.totals.reports === 0 ? (
        <Card>
          <EmptyState
            className="m-4"
            icon={<Layers className="h-5 w-5" />}
            title="No data in this window"
            description="Submit reports or widen the time window to populate the dashboard, or load the demo city to see it filled in."
            action={<DemoDataButton size="sm" />}
          />
        </Card>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-5">
            {kpis.map((k) => (
              <Card key={k.label} className="p-4">
                <Glyph tone={k.accent ?? 'navy'} size="sm">
                  {k.icon}
                </Glyph>
                <p className="mt-3 font-mono text-[24px] font-bold leading-none tabular-nums text-ink">
                  {k.value}
                </p>
                <p className="eyebrow mt-1.5">{k.label}</p>
              </Card>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Ward table */}
            <Card className="lg:col-span-2">
              <CardHeader title="By ward" subtitle={`${rows.length} ward${rows.length === 1 ? '' : 's'}`} />
              <div className="overflow-x-auto">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="border-b border-line text-left font-mono text-[9.5px] uppercase tracking-eyebrow text-ink-faint">
                      <th className="px-4 py-2 font-semibold">Ward</th>
                      <th className="px-3 py-2 text-right font-semibold">Reports</th>
                      <th className="px-3 py-2 text-right font-semibold">Resolved</th>
                      <th className="px-3 py-2 font-semibold">Resolution</th>
                      <th className="px-3 py-2 text-right font-semibold">Pending</th>
                      <th className="px-3 py-2 text-right font-semibold">Avg response</th>
                      <th className="px-3 py-2 font-semibold">Top category</th>
                      <th className="px-3 py-2 text-right font-semibold">Traffic viol.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((w) => (
                      <tr
                        key={w.ward}
                        onClick={() => navigate(`/map?t=${Date.now()}`)}
                        className="cursor-pointer transition hover:bg-canvas"
                      >
                        <td className="px-4 py-2.5 font-semibold text-ink">{w.ward}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{w.reports}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald">
                          {w.resolved}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-civic-50">
                              <div
                                className="h-full rounded-full bg-emerald"
                                style={{ width: `${w.resolutionRate}%` }}
                              />
                            </div>
                            <span className="font-mono text-[10.5px] tabular-nums text-ink-faint">
                              {w.resolutionRate}%
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-ink">
                          {w.pending}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink-soft">
                          {fmtHours(w.avgResponseHours)}
                        </td>
                        <td className="px-3 py-2.5 text-ink-soft">
                          {w.topCategory ? CATEGORY_META[w.topCategory].label : 'n/a'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-danger">
                          {w.trafficViolations}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Top categories */}
            <Card>
              <CardHeader title="Top issue categories" />
              <div className="p-5">
                <BarRows
                  data={a.topCategories.map((c) => ({
                    label: CATEGORY_META[c.category].label,
                    value: c.count,
                    tone: CAT_TONE[c.category],
                  }))}
                />
              </div>
            </Card>

            {/* Ward volume grid */}
            <Card>
              <CardHeader title="Reporting volume by ward" subtitle="cell size scales with report count" />
              <div className="p-5">
                <VolumeGrid
                  data={a.wards.map((w) => ({ label: w.ward, value: w.reports }))}
                  onPick={setWard}
                />
              </div>
            </Card>

            {/* Weekly trend */}
            <Card>
              <CardHeader title="Weekly trend" subtitle="reports per day, last 7 days" />
              <div className="p-5">
                <ColumnChart data={a.weekly} />
              </div>
            </Card>

            {/* Monthly trend */}
            <Card>
              <CardHeader title="Monthly trend" subtitle="reports per week, last 8 weeks" />
              <div className="p-5">
                <ColumnChart data={a.monthly} tone="#162A5E" />
              </div>
            </Card>
          </div>
        </>
      )}

      <Card>
        <CardHeader title="Ward reporting policy" subtitle="Applies to new reports filed in this ward" />
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-md">
            <p className="text-[13px] font-bold text-ink">Prefer the in-app camera</p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-soft">
              When on, the report form nudges citizens toward a live in-app camera capture, which
              carries GPS and a timestamp and is much harder to fake. Uploaded photos still work but
              are shown a warning and always held for authenticity review.
            </p>
          </div>
          <button
            onClick={() => setStrictCamera(!strictCamera)}
            className={cn(
              'inline-flex h-7 w-12 shrink-0 items-center rounded-full border p-0.5 transition',
              strictCamera ? 'border-civic bg-civic' : 'border-line bg-canvas',
            )}
            role="switch"
            aria-checked={strictCamera}
          >
            <span
              className={cn(
                'h-5 w-5 rounded-full bg-paper shadow-sm transition-transform',
                strictCamera && 'translate-x-5',
              )}
            />
          </button>
        </div>
        <div className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-md">
            <p className="text-[13px] font-bold text-ink">
              Authenticity review threshold
              <span className="ml-2 font-mono text-civic-600">{authThreshold}/100</span>
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-soft">
              Reports whose AI Evidence Authenticity score falls below this are held in the Pending
              Authenticity Review queue, kept off the public feed, out of analytics and alerts, and
              not counted against Civic Trust until a reviewer clears them. Higher is stricter.
            </p>
          </div>
          <input
            type="range"
            min={0}
            max={95}
            step={5}
            value={authThreshold}
            onChange={(e) => setAuthThreshold(Number(e.target.value))}
            className="h-1.5 w-full shrink-0 accent-civic sm:w-48"
            aria-label="Authenticity review threshold"
          />
        </div>
      </Card>
    </div>
  )
}
