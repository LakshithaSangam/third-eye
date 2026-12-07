import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Camera, ClipboardCheck, FileCheck2, FilePlus2, Map as MapIcon, MapPin, ScanSearch, ShieldCheck, Users, Video } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useLocality } from '@/context/LocationContext'
import { useStore } from '@/data/store'
import { CATEGORY_META } from '@/lib/catalog'
import { computeTrustProfile, TRUST_LEVELS } from '@/lib/trust'
import { cn, fmtRelative } from '@/lib/utils'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { CountUp } from '@/components/ui/CountUp'
import { EmptyState } from '@/components/ui/EmptyState'
import { Glyph } from '@/components/ui/Glyph'
import { StatusBadge } from '@/components/ui/Badge'
import { Thumb } from '@/components/ui/Thumb'

function greeting(d = new Date()): string {
  const h = d.getHours()
  if (h < 5) return 'Good night'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

const ACTIONS = [
  {
    to: '/report',
    icon: FilePlus2,
    tone: 'civic' as const,
    title: 'Report a civic issue',
    body: 'Potholes, garbage, waterlogging, broken lights and safety hazards. Location and time are recorded for you.',
  },
  {
    to: '/traffic',
    icon: Video,
    tone: 'amber' as const,
    title: 'Report a traffic violation',
    body: 'Upload a junction clip or still. Third Eye marks vehicles and flags violations for authority review.',
  },
  {
    to: '/',
    icon: MapIcon,
    tone: 'emerald' as const,
    title: 'Explore the map',
    body: 'See reported issues, alerts and accident-prone zones around you, on satellite or street view.',
  },
  {
    to: '/evidence',
    icon: FileCheck2,
    tone: 'navy' as const,
    title: 'Evidence reports',
    body: 'Open the full record of any report and export it as a PDF with its timeline.',
  },
]

const STEPS = [
  {
    icon: Camera,
    title: 'Capture',
    body: 'Take or upload a photo. Third Eye reads the time and place, and checks that the photo is genuine.',
  },
  {
    icon: ScanSearch,
    title: 'Verify',
    body: 'The report is graded for authenticity and severity, and nearby citizens can corroborate it.',
  },
  {
    icon: ClipboardCheck,
    title: 'Resolve',
    body: 'Follow it from submitted to resolved, and confirm the fix with a before and after comparison.',
  },
]

/** The landing page: a warm welcome, the four things you can do, what is happening, and how it all works. */
export default function Home() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { locality } = useLocality()
  const { reports, traffic } = useStore()
  const me = user?.name ?? 'You'
  const first = me.split(' ')[0]

  const real = useMemo(() => reports.filter((r) => !r.isSample), [reports])
  const recent = useMemo(
    () => [...real].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)).slice(0, 4),
    [real],
  )
  const open = real.filter((r) => r.status !== 'resolved').length
  const resolved = real.filter((r) => r.status === 'resolved').length
  const clips = traffic.filter((t) => !t.isSample && !/^junction-sample-/i.test(t.fileName)).length

  const p = useMemo(() => computeTrustProfile(reports, traffic, me), [reports, traffic, me])
  const lvl = TRUST_LEVELS[p.level]

  const pulse = [
    { label: 'Open issues', value: open, tone: 'text-amber-ink' },
    { label: 'Resolved', value: resolved, tone: 'text-emerald-ink' },
    { label: 'Traffic clips', value: clips, tone: 'text-civic-600' },
  ]

  return (
    <div className="space-y-6">
      {/* welcome */}
      <section className="card relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full bg-civic/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 left-1/4 h-64 w-64 rounded-full bg-accent/15 blur-3xl" />
        <div className="relative grid gap-8 p-6 sm:p-8 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-center">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-[12px] font-medium text-civic-600">
              <MapPin className="h-3.5 w-3.5" /> {locality.area}
            </p>
            <h1 className="mt-3 text-[32px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[40px]">
              {greeting()}, {first}.
            </h1>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-soft">
              See what is happening around you, report a problem in under a minute, and follow it until it is fixed.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button size="lg" arrow onClick={() => navigate('/report')}>
                Report a civic issue
              </Button>
              <Button size="lg" arrow onClick={() => navigate('/traffic')}>
                Report a traffic violation
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {pulse.map((s) => (
              <div key={s.label} className="rounded-2xl border border-line bg-ink/[0.03] px-3 py-4 text-center sm:px-4">
                <p className={cn('text-[28px] font-semibold leading-none tracking-tight tabular-nums sm:text-[32px]', s.tone)}>
                  <CountUp value={s.value} />
                </p>
                <p className="mt-2 text-[12px] leading-tight text-ink-soft">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* what you can do */}
      <section aria-labelledby="home-actions">
        <h2 id="home-actions" className="mb-3 text-[15px] font-semibold tracking-tight text-ink">
          What would you like to do?
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {ACTIONS.map((a) => (
            <Link
              key={a.title}
              to={a.to}
              className="card fx-spot group relative flex flex-col gap-3 p-5 transition duration-300 hover:-translate-y-0.5 hover:border-civic/40"
            >
              <Glyph tone={a.tone} size="lg">
                <a.icon className="h-5 w-5" />
              </Glyph>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold tracking-tight text-ink">{a.title}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{a.body}</p>
              </div>
              <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-civic-600">
                Open
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* activity + your standing */}
      <section className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            icon={<FilePlus2 className="h-4 w-4" />}
            title="Recent activity"
            subtitle={recent.length ? 'The latest changes to reports in your area' : 'Nothing reported yet'}
            action={
              recent.length ? (
                <Link to="/history" className="whitespace-nowrap text-[12.5px] font-semibold text-civic-600 hover:underline">
                  View all
                </Link>
              ) : undefined
            }
          />
          {recent.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<MapPin className="h-6 w-6" />}
                title="Start with your first report"
                description="Take a photo of an issue and it will show up here, and on the map, as it moves toward resolution."
                action={
                  <Button size="sm" arrow onClick={() => navigate('/report')}>
                    Report an issue
                  </Button>
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-line/70">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link to={`/reports/${r.id}`} className="row-link flex items-center gap-4 px-5 py-3.5">
                    <Thumb src={r.beforeImage} className="h-14 w-20" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-semibold text-ink">{r.title}</p>
                      <p className="mt-0.5 truncate text-[12.5px] text-ink-soft">
                        {CATEGORY_META[r.category].label} · {fmtRelative(r.updatedAt)}
                      </p>
                    </div>
                    <StatusBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col">
          <CardHeader icon={<ShieldCheck className="h-4 w-4" />} title="Your Civic Trust" subtitle="How reliable your reports have been" />
          <div className="flex flex-1 flex-col gap-5 p-5">
            <div className="flex items-end gap-3">
              <p className="text-[52px] font-semibold leading-none tracking-[-0.04em] tabular-nums text-ink">
                <CountUp value={p.score} />
              </p>
              <div className="pb-1.5">
                <p className="text-[12px] text-ink-faint">out of 100</p>
                <p className="text-[13.5px] font-semibold" style={{ color: lvl.dot }}>
                  {lvl.label}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { l: 'Reports', v: String(p.reportsSubmitted) },
                { l: 'Verified', v: String(p.successfullyVerified) },
                { l: 'Reliability', v: `${p.reliability}%` },
              ].map((x) => (
                <div key={x.l} className="rounded-xl border border-line bg-ink/[0.03] px-3 py-2.5">
                  <p className="text-[18px] font-semibold leading-none tabular-nums text-ink">{x.v}</p>
                  <p className="mt-1.5 text-[11.5px] text-ink-faint">{x.l}</p>
                </div>
              ))}
            </div>
            <div className="mt-auto">
              {p.nextLevel ? (
                <>
                  <div className="mb-2 flex justify-between text-[12px] font-medium text-ink-soft">
                    <span>Next: {TRUST_LEVELS[p.nextLevel.level].label}</span>
                    <span className="tabular-nums text-ink-faint">
                      {p.score} / {p.nextLevel.at}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-ink/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-civic-bright to-civic"
                      style={{ width: `${Math.min(100, (p.score / p.nextLevel.at) * 100)}%` }}
                    />
                  </div>
                </>
              ) : (
                <p className="text-[12.5px] text-ink-soft">You have reached the top trust level.</p>
              )}
              <Link to="/profile" className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-semibold text-civic-600 hover:underline">
                View your profile <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </Card>
      </section>

      {/* how it works */}
      <section aria-labelledby="home-how">
        <h2 id="home-how" className="mb-3 text-[15px] font-semibold tracking-tight text-ink">
          How Third Eye works
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <div key={s.title} className="card relative p-5">
              <div className="flex items-center justify-between">
                <Glyph tone="civic" size="lg">
                  <s.icon className="h-5 w-5" />
                </Glyph>
                <span className="text-[13px] font-semibold tabular-nums text-ink-faint">0{i + 1}</span>
              </div>
              <p className="mt-4 text-[15px] font-semibold tracking-tight text-ink">{s.title}</p>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{s.body}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-2 text-[12.5px] text-ink-faint">
          <Users className="h-3.5 w-3.5" /> Reports are reviewed by people. Third Eye does not issue fines or process payments.
        </p>
      </section>
    </div>
  )
}
