import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Award,
  BadgeCheck,
  Camera,
  Crown,
  Eye,
  FilePlus2,
  Flag,
  Globe2,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useKyc } from '@/context/KycContext'
import { useStore } from '@/data/store'
import { computeTrustProfile, TRUST_LEVELS } from '@/lib/trust'
import { fmtRelative } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { Card, CardHeader } from '@/components/ui/Card'
import { TrustRing } from '@/components/ui/TrustRing'
import { CountUp } from '@/components/ui/CountUp'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour, TourButton } from '@/components/ui/PageTour'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <ShieldCheck className="h-5 w-5" />,
    title: 'Your Civic Trust score',
    body: 'A score from 0 to 100 that reflects how reliable your contributions have been. It goes up for reports that get verified and for verifying others. It drops for reports the authenticity engine flags or the community rejects.',
  },
  {
    icon: <Trophy className="h-5 w-5" />,
    title: 'Trust levels and benefits',
    body: 'The score maps to a level, from New Contributor up to Trusted Citizen. Higher levels get their reports triaged faster and count for more when they verify someone else’s.',
  },
  {
    icon: <Globe2 className="h-5 w-5" />,
    title: 'Your civic impact',
    body: 'The impact panel turns your activity into outcomes: issues reported, resolved, community verifications done and an estimate of citizens who benefited.',
  },
  {
    icon: <Award className="h-5 w-5" />,
    title: 'Badges and how to improve',
    body: 'Earn badges for milestones. The “Improve your score” list tells you exactly what would move the needle next.',
  },
]

const BADGE_ICON: Record<string, LucideIcon> = {
  first: FilePlus2,
  verified3: BadgeCheck,
  watch: Users,
  clean: ShieldCheck,
  ground: Camera,
  trusted: Crown,
}

export default function Profile() {
  const { user } = useAuth()
  const { state: kyc, contactVerified } = useKyc()
  const { reports, traffic } = useStore()
  const me = user?.name ?? 'You'
  const tour = usePageTour('thirdeye:tour:profile:v1')

  const p = useMemo(() => computeTrustProfile(reports, traffic, me), [reports, traffic, me])
  const lvl = TRUST_LEVELS[p.level]
  const verified = contactVerified && kyc.idVerified
  const initials = me
    .split(' ')
    .map((x) => x[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const earned = p.badges.filter((b) => b.earned).length

  const stats: { label: string; value: number | string; icon: LucideIcon; tone: string }[] = [
    { label: 'Reports submitted', value: p.reportsSubmitted, icon: FilePlus2, tone: 'text-civic-600 bg-civic/10' },
    { label: 'Successfully verified', value: p.successfullyVerified, icon: BadgeCheck, tone: 'text-emerald-ink bg-emerald/10' },
    { label: 'Community verifications', value: p.communityVerifications, icon: Users, tone: 'text-accent bg-accent/10' },
    { label: 'False reports', value: p.falseReports, icon: Flag, tone: p.falseReports > 0 ? 'text-danger-ink bg-danger/10' : 'text-ink-faint bg-ink/5' },
    { label: 'Reliability', value: `${p.reliability}%`, icon: ShieldCheck, tone: 'text-emerald-ink bg-emerald/10' },
  ]

  return (
    <div className="space-y-6">
      <Walkthrough open={tour.open} onClose={tour.close} steps={TOUR_STEPS} title="Your civic profile" finishLabel="Got it" />

      {/* identity + the trust score as the centrepiece */}
      <section className="card relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-civic/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-accent/15 blur-3xl" />
        <div className="relative grid items-center gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-3">
              <p className="inline-flex items-center gap-2 text-[12px] font-medium text-civic-600">
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-civic-bright shadow-[0_0_10px_2px_rgb(var(--c-civic)/0.6)]" />
                Civic identity
              </p>
              <TourButton onClick={() => tour.setOpen(true)} />
            </div>
            <div className="mt-4 flex items-center gap-4">
              {user?.photoURL ? (
                <img src={user.photoURL} alt="" className="h-16 w-16 rounded-2xl object-cover ring-2 ring-civic/40" />
              ) : (
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-civic-bright to-accent text-[22px] font-semibold text-civic-on shadow-[0_12px_30px_-10px_rgb(var(--c-civic)/0.8)]">
                  {initials}
                </span>
              )}
              <div className="min-w-0">
                <h1 className="truncate text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[34px]">{me}</h1>
                {user?.email && <p className="truncate text-[14px] text-ink-soft">{user.email}</p>}
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold"
                style={{ borderColor: `${lvl.dot}66`, color: lvl.dot, background: `${lvl.dot}14` }}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: lvl.dot, boxShadow: `0 0 10px ${lvl.dot}` }} />
                {lvl.label}
              </span>
              {verified && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald/30 bg-emerald/10 px-3 py-1.5 text-[12.5px] font-medium text-emerald-ink">
                  <ShieldCheck className="h-3.5 w-3.5" /> Identity verified (KYC)
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-ink/[0.04] px-3 py-1.5 text-[12.5px] font-medium text-ink-soft">
                <Trophy className="h-3.5 w-3.5 text-amber" /> Ranked #{p.ranking.rank} of {p.ranking.of} in {p.ranking.ward}
              </span>
            </div>
            {p.nextLevel && (
              <div className="mt-6 max-w-md">
                <div className="mb-2 flex justify-between text-[12.5px] font-medium text-ink-soft">
                  <span>Next: {TRUST_LEVELS[p.nextLevel.level].label}</span>
                  <span className="tabular-nums text-ink-faint">
                    {p.score} / {p.nextLevel.at}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-ink/10">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-civic-bright to-accent"
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, (p.score / p.nextLevel.at) * 100)}%` }}
                    transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-col items-center gap-3 justify-self-center">
            <TrustRing value={p.score} to={lvl.tone === 'danger' ? '#F06262' : lvl.tone === 'amber' ? '#F4A03C' : '#34BE6C'} />
            <p className="text-[13px] font-medium text-ink-soft">Civic Trust score</p>
          </div>
        </div>
      </section>

      {/* contribution record */}
      <section aria-label="Contribution record" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            data-no-reveal
            className="card p-4 hover:border-civic/40"
          >
            <span className={cn('mb-3 grid h-9 w-9 place-items-center rounded-xl', s.tone)}>
              <s.icon className="h-[18px] w-[18px]" />
            </span>
            <p className="stat text-[30px] leading-none">{s.value}</p>
            <p className="mt-1.5 text-[12.5px] text-ink-soft">{s.label}</p>
          </motion.div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        {/* badges */}
        <Card>
          <CardHeader
            title="Achievement badges"
            subtitle={`${earned} of ${p.badges.length} earned`}
            icon={<Award className="h-[18px] w-[18px]" />}
          />
          <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
            {p.badges.map((b) => {
              const Icon = BADGE_ICON[b.key] ?? Award
              return (
                <motion.div
                  key={b.key}
                  whileHover={{ y: -3 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 26 }}
                  className={cn(
                    'group relative overflow-hidden rounded-2xl border p-4',
                    b.earned ? 'border-civic/30 bg-gradient-to-br from-civic/15 via-transparent to-accent/10' : 'border-dashed border-line bg-ink/[0.02]',
                  )}
                >
                  <span
                    className={cn(
                      'mb-3 grid h-11 w-11 place-items-center rounded-2xl transition duration-200 group-hover:scale-110',
                      b.earned
                        ? 'bg-gradient-to-br from-civic-bright to-accent text-civic-on shadow-[0_10px_24px_-8px_rgb(var(--c-civic)/0.8)]'
                        : 'bg-ink/10 text-ink-faint',
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <p className={cn('text-[14px] font-semibold', b.earned ? 'text-ink' : 'text-ink-soft')}>{b.label}</p>
                  <p className="mt-0.5 text-[12.5px] leading-snug text-ink-faint">{b.hint}</p>
                  <span className={cn('mt-3 inline-block text-[11.5px] font-medium', b.earned ? 'text-emerald-ink' : 'text-ink-faint')}>
                    {b.earned ? 'Earned' : 'Locked'}
                  </span>
                </motion.div>
              )
            })}
          </div>
        </Card>

        <div className="space-y-6">
          {/* civic impact */}
          <Card>
            <CardHeader title="Your civic impact" icon={<Globe2 className="h-[18px] w-[18px]" />} subtitle="The tangible outcome of your reports and verifications" />
            <div className="grid grid-cols-2 gap-x-4 gap-y-5 p-5">
              <Impact label="Issues reported" value={p.impact.issuesReported} />
              <Impact label="Successfully resolved" value={p.impact.successfullyResolved} tone="emerald" />
              <Impact label="Community verifications" value={p.impact.communityVerifications} />
              <Impact label="Est. citizens benefited" value={p.impact.citizensBenefited} tone="emerald" />
            </div>
          </Card>

          {/* timeline of trust changes */}
          <Card>
            <CardHeader title="Recent trust changes" icon={<TrendingUp className="h-[18px] w-[18px]" />} />
            {p.recentChanges.length === 0 ? (
              <p className="px-5 py-6 text-center text-[13px] text-ink-soft">No score changes yet. Submit a genuine report to get started.</p>
            ) : (
              <ol className="relative px-5 py-4">
                <span aria-hidden className="absolute bottom-6 left-[34px] top-6 w-px bg-gradient-to-b from-civic/40 via-line to-transparent" />
                {p.recentChanges.map((c, i) => (
                  <motion.li
                    key={i}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="relative flex items-start gap-3.5 py-2.5"
                  >
                    <span
                      className={cn(
                        'z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full ring-4 ring-paper',
                        c.delta > 0 ? 'bg-emerald/15 text-emerald' : 'bg-danger/15 text-danger',
                      )}
                    >
                      {c.delta > 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium leading-snug text-ink">{c.reason}</p>
                      <p className="mt-0.5 text-[12px] text-ink-faint">{fmtRelative(c.at)}</p>
                    </div>
                    <span className={cn('rounded-full px-2 py-0.5 text-[12.5px] font-semibold tabular-nums', c.delta > 0 ? 'bg-emerald/10 text-emerald-ink' : 'bg-danger/10 text-danger-ink')}>
                      {c.delta > 0 ? '+' : ''}
                      {c.delta}
                    </span>
                  </motion.li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      {/* how to improve */}
      <Card>
        <CardHeader title="Improve your score" icon={<Sparkles className="h-[18px] w-[18px]" />} />
        <ul className="grid gap-3 p-5 sm:grid-cols-2">
          {p.suggestions.map((s, i) => (
            <li key={i} className="flex gap-3 rounded-xl border border-line bg-ink/[0.02] p-3.5 text-[13px] leading-relaxed text-ink-soft">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-civic/15 text-[11px] font-semibold text-civic-600">{i + 1}</span>
              {s}
            </li>
          ))}
        </ul>
        <div className="border-t border-line/70 px-5 py-3.5 text-[12px] leading-relaxed text-ink-faint">
          Higher trust means future reports open with higher baseline confidence and enter the verification workflow faster. A restricted account has every report sent to manual review.
        </div>
      </Card>

      <p className="text-center text-[12.5px] text-ink-faint">
        Trust score updates automatically from the{' '}
        <Link to="/report" className="font-semibold text-civic-600 hover:underline">
          Authenticity Engine
        </Link>{' '}
        and community verification outcomes.
      </p>
    </div>
  )
}

function Impact({ label, value, tone = 'ink' }: { label: string; value: number; tone?: 'ink' | 'emerald' }) {
  return (
    <div>
      <p className={cn('stat text-[32px] leading-none', tone === 'emerald' && 'text-emerald-ink')}>
        <CountUp value={value} />
      </p>
      <p className="mt-1.5 text-[12.5px] text-ink-soft">{label}</p>
    </div>
  )
}
