import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowUpRight,
  CircleAlert,
  Compass,
  FilePlus2,
  Layers,
  ListChecks,
  Map as MapIcon,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import { useStore } from '@/data/store'
import { useAuth } from '@/context/AuthContext'
import { CATEGORY_META, CATEGORY_ORDER, STATUS_META } from '@/lib/catalog'
import { computeTrustProfile, TRUST_LEVELS } from '@/lib/trust'
import { fmtRelative } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, CornerTicks } from '@/components/ui/Card'
import { Glyph } from '@/components/ui/Glyph'
import { StatusBadge, VerdictBadge } from '@/components/ui/Badge'
import { CountUp } from '@/components/ui/CountUp'
import { MapBackdrop } from '@/components/ui/MapBackdrop'
import { ConfidenceMeter } from '@/components/ui/ConfidenceMeter'
import { EmptyState } from '@/components/ui/EmptyState'
import { CommunityFeed } from '@/components/ui/CommunityFeed'
import { DemoDataButton } from '@/components/ui/DemoDataButton'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour, TourButton } from '@/components/ui/PageTour'
import { SkeletonStat, SkeletonRow } from '@/components/ui/Skeleton'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <Compass className="h-5 w-5" />,
    title: 'What Third Eye does',
    body: 'Citizens report civic issues (potholes, garbage, flooding, broken lights) and traffic violations. AI triages each one, the ward is assigned, and nearby citizens confirm once it is fixed. Every step is on the record.',
  },
  {
    icon: <MapIcon className="h-5 w-5" />,
    title: 'The workspace',
    body: 'The sidebar has it all: the Live Civic Map, Nearby proximity alerts, the two reporting flows, Ward Analytics for the municipal view, Evidence Reports, your History and your civic trust Profile.',
  },
  {
    icon: <Sparkles className="h-5 w-5" />,
    title: 'Try it with demo data',
    body: 'New account and nothing to look at? Tap “Load demo data” to drop in a sample city, with reports across four wards, traffic analyses, evidence packs and community verifications. Remove it any time.',
  },
  {
    icon: <ListChecks className="h-5 w-5" />,
    title: 'Every page explains itself',
    body: 'Each page has a “How this works” button in its top-right corner that replays a short walkthrough like this one. The two reporting flows also have a “Use a sample” option.',
  },
]

export default function Dashboard() {
  const { reports: allReports, traffic, evidence, ready, hasDemoData } = useStore()
  const { user } = useAuth()
  const navigate = useNavigate()
  const tour = usePageTour('thirdeye:tour:dashboard:v1')

  // learning samples do not count toward the citizen's real activity
  const reports = allReports.filter((r) => !r.isSample)

  const active = reports.filter((r) => r.status !== 'resolved')
  const resolved = reports.filter((r) => r.status === 'resolved')
  const violations = traffic.reduce((n, t) => n + t.events.length, 0)
  const resolutionRate = reports.length ? Math.round((resolved.length / reports.length) * 100) : 0

  const tp = computeTrustProfile(allReports, traffic, user?.name ?? 'You')
  const trust = {
    score: tp.score,
    level: TRUST_LEVELS[tp.level],
    levelTone: TRUST_LEVELS[tp.level].tone,
    successfullyVerified: tp.successfullyVerified,
    communityVerifications: tp.communityVerifications,
    citizensBenefited: tp.impact.citizensBenefited,
  }

  const stats = [
    {
      key: 'total',
      label: 'Total reports submitted',
      value: reports.length,
      icon: Layers,
      foot: `${evidence.length} evidence report${evidence.length === 1 ? '' : 's'} generated`,
      to: '/history',
      seed: 3,
    },
    {
      key: 'active',
      label: 'Active reports',
      value: active.length,
      icon: CircleAlert,
      foot: `${reports.filter((r) => r.status === 'awaiting_verification').length} awaiting verification`,
      to: '/history?status=active',
      seed: 9,
      accent: 'amber' as const,
    },
    {
      key: 'resolved',
      label: 'Resolved reports',
      value: resolved.length,
      icon: ListChecks,
      foot: `${resolutionRate}% resolution rate`,
      to: '/history?status=resolved',
      seed: 5,
      accent: 'emerald' as const,
    },
    {
      key: 'violations',
      label: 'Traffic violations detected',
      value: violations,
      icon: ShieldAlert,
      foot: `across ${traffic.length} analysed clip${traffic.length === 1 ? '' : 's'}`,
      to: '/traffic',
      seed: 12,
      accent: 'danger' as const,
    },
  ]

  const activity = reports
    .flatMap((r) =>
      r.timeline.map((e) => ({
        id: `${r.id}-${e.at}-${e.status}`,
        reportId: r.id,
        title: r.title,
        category: r.category,
        status: e.status,
        note: e.note,
        actor: e.actor,
        at: e.at,
      })),
    )
    .sort((a, b) => +new Date(b.at) - +new Date(a.at))
    .slice(0, 7)

  const attention = reports
    .filter((r) => r.status === 'awaiting_verification' || r.comparison?.verdict === 'partially_resolved')
    .slice(0, 3)

  const categoryCounts = CATEGORY_ORDER.map((c) => ({
    c,
    n: reports.filter((r) => r.category === c).length,
  })).filter((x) => x.n > 0)
  const maxCat = Math.max(1, ...categoryCounts.map((x) => x.n))

  return (
    <div className="space-y-6">
      <Walkthrough
        open={tour.open}
        onClose={tour.close}
        steps={TOUR_STEPS}
        title="Welcome to Third Eye"
        finishLabel="Start exploring"
      />

      <PageHeader
        title={`Welcome back, ${user?.name?.split(' ')[0] ?? 'Citizen'}`}
        description="Track the civic issues you've reported and the traffic violations detected by Third Eye."
        actions={
          <div className="flex items-center gap-2">
            <TourButton onClick={() => tour.setOpen(true)} label="App tour" />
            <Button onClick={() => navigate('/report')}>
              <FilePlus2 className="h-4 w-4" /> Report an issue
            </Button>
          </div>
        }
      />

      {reports.length === 0 && traffic.length === 0 && !hasDemoData ? (
        <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-civic-50 text-civic">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[13.5px] font-bold text-ink">New to Third Eye? Load a sample city</p>
              <p className="mt-0.5 text-[12.5px] text-ink-soft">
                Fills every page (the map, ward analytics, evidence packs, your trust score) with realistic
                data so you can see how it all fits together. Remove it whenever you like.
              </p>
            </div>
          </div>
          <DemoDataButton className="shrink-0" />
        </Card>
      ) : null}

      {/* Operational readouts */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {!ready
          ? Array.from({ length: 4 }).map((_, i) => <SkeletonStat key={i} />)
          : stats.map((s, i) => (
              <motion.div
                key={s.key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                <Link
                  to={s.to}
                  className="group card block p-0 transition-shadow hover:shadow-panel"
                >
                  <CornerTicks />
                  <div className="relative overflow-hidden rounded-[inherit]">
                    <MapBackdrop seed={s.seed} className="opacity-[0.32]" />
                    <div className="relative">
                      <div className="flex items-start justify-between px-4 pt-4">
                        <Glyph tone={s.accent ?? 'navy'} size="md">
                          <s.icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                        </Glyph>
                        <span className="eyebrow flex items-center gap-1 pt-0.5">
                          {String(i + 1).padStart(2, '0')}
                          <ArrowUpRight className="h-3.5 w-3.5 text-ink-faint transition group-hover:text-civic" />
                        </span>
                      </div>
                      <div className="px-4 pb-3 pt-3">
                        <p className="eyebrow">{s.label}</p>
                        <p className="mt-1.5 font-mono text-[30px] font-bold leading-none tabular-nums text-ink">
                          <CountUp value={s.value} />
                        </p>
                        <p className="mt-2 text-[11.5px] text-ink-soft">{s.foot}</p>
                      </div>
                      <div className="h-[3px] w-full overflow-hidden bg-line/60">
                        <div className="flow-line h-full w-full opacity-50 transition-opacity group-hover:opacity-100" />
                      </div>
                    </div>
                  </div>
                </Link>
              </motion.div>
            ))}
      </div>

      {(reports.length > 0 || traffic.length > 0) && (
        <Card>
          <CardHeader
            title="Your area"
            subtitle="What is happening in the locality you are currently in"
          />
          <div className="p-5">
            <CommunityFeed variant="compact" />
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        {/* Recent activity */}
        <Card>
          <CardHeader
            title="Recent activity"
            subtitle="Every status change across your reports"
            action={
              <Link to="/history" className="text-[12.5px] font-semibold text-civic hover:underline">
                View history
              </Link>
            }
          />
          {!ready ? (
            <div>{Array.from({ length: 4 }).map((_, i) => <SkeletonRow key={i} />)}</div>
          ) : activity.length === 0 ? (
            <EmptyState
              className="m-4"
              title="No activity yet"
              description="Submit your first civic issue to start the timeline."
              action={<Button size="sm" onClick={() => navigate('/report')}>Report an issue</Button>}
            />
          ) : (
            <ul className="divide-y divide-line">
              {activity.map((a, i) => (
                <motion.li
                  key={a.id}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.04 }}
                >
                  <Link
                    to={`/reports/${a.reportId}`}
                    className="flex items-start gap-4 px-5 py-3.5 transition hover:bg-canvas"
                  >
                    <span
                      className={
                        'mt-1 h-2 w-2 shrink-0 rounded-full ' +
                        (STATUS_META[a.status].tone === 'emerald'
                          ? 'bg-emerald'
                          : STATUS_META[a.status].tone === 'amber'
                            ? 'bg-amber'
                            : 'bg-civic')
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={a.status} dot={false} />
                        <span className="text-[11.5px] text-ink-faint">{fmtRelative(a.at)}</span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-[13px] font-semibold text-ink">{a.title}</p>
                      {a.note && <p className="mt-0.5 line-clamp-1 text-[12px] text-ink-soft">{a.note}</p>}
                    </div>
                  </Link>
                </motion.li>
              ))}
            </ul>
          )}
        </Card>

        {/* Right column */}
        <div className="space-y-6">
          <Card>
            <CardHeader title="Civic trust score" subtitle={trust.level.label} />
            <div className="flex items-center gap-5 px-5 py-5">
              <ConfidenceMeter
                value={trust.score}
                label="Trust"
                tone={trust.levelTone}
                size={96}
              />
              <div className="min-w-0 flex-1 space-y-2 text-[12.5px]">
                <Row label="Reports verified" value={trust.successfullyVerified} tone="bg-emerald" />
                <Row label="Community verifications" value={trust.communityVerifications} tone="bg-civic" />
                <Row label="Citizens benefited" value={trust.citizensBenefited} tone="bg-navy" />
                <Link
                  to="/profile"
                  className="inline-block pt-1 text-[12px] font-semibold text-civic hover:underline"
                >
                  Open profile →
                </Link>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Resolution overview" subtitle="Reports closed vs. open" />
            <div className="flex items-center gap-5 px-5 py-5">
              <ConfidenceMeter value={resolutionRate} label="Resolved" tone="emerald" size={104} />
              <div className="space-y-2.5 text-[13px]">
                <Row label="Resolved" value={resolved.length} tone="bg-emerald" />
                <Row label="In progress" value={active.length} tone="bg-amber" />
                <Row label="Evidence packs" value={evidence.length} tone="bg-civic" />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Reports by category" />
            <div className="space-y-2.5 px-5 py-4">
              {categoryCounts.length === 0 ? (
                <p className="py-4 text-center text-[12.5px] text-ink-soft">No reports yet.</p>
              ) : (
                categoryCounts.map(({ c, n }) => (
                  <div key={c} className="flex items-center gap-3">
                    <span className="w-32 shrink-0 text-[12px] font-medium text-ink-soft">
                      {CATEGORY_META[c].label}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-civic-50">
                      <motion.div
                        className="h-full rounded-full bg-civic"
                        initial={{ width: 0 }}
                        animate={{ width: `${(n / maxCat) * 100}%` }}
                        transition={{ duration: 0.7, ease: 'easeOut' }}
                      />
                    </div>
                    <span className="w-5 text-right text-[12px] font-semibold tabular-nums text-ink">
                      {n}
                    </span>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>

      {attention.length > 0 && (
        <Card>
          <CardHeader
            title="Needs your attention"
            subtitle="Reports where an after image or another check would move things forward"
          />
          <ul className="divide-y divide-line">
            {attention.map((r) => (
              <li key={r.id}>
                <Link
                  to={`/reports/${r.id}`}
                  className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-canvas"
                >
                  <img
                    src={r.beforeImage}
                    alt=""
                    className="h-12 w-16 shrink-0 rounded-lg border border-line object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-[13px] font-semibold text-ink">{r.title}</p>
                    <p className="mt-0.5 text-[11.5px] text-ink-faint">
                      {r.id} · {CATEGORY_META[r.category].label}
                    </p>
                  </div>
                  {r.comparison?.verdict ? (
                    <VerdictBadge verdict={r.comparison.verdict} />
                  ) : (
                    <StatusBadge status={r.status} />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

function Row({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`h-2.5 w-2.5 rounded-sm ${tone}`} />
      <span className="text-ink-soft">{label}</span>
      <span className="ml-auto font-bold tabular-nums text-ink">{value}</span>
    </div>
  )
}
