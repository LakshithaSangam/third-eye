import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Award,
  Globe2,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useKyc } from '@/context/KycContext'
import { useStore } from '@/data/store'
import { computeTrustProfile, TRUST_LEVELS } from '@/lib/trust'
import { fmtRelative } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
import { ConfidenceMeter } from '@/components/ui/ConfidenceMeter'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour, TourButton } from '@/components/ui/PageTour'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <ShieldCheck className="h-5 w-5" />,
    title: 'Your civic trust score',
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

export default function Profile() {
  const { user } = useAuth()
  const { state: kyc } = useKyc()
  const { reports, traffic } = useStore()
  const me = user?.name ?? 'You'
  const tour = usePageTour('thirdeye:tour:profile:v1')

  const p = useMemo(() => computeTrustProfile(reports, traffic, me), [reports, traffic, me])
  const lvl = TRUST_LEVELS[p.level]
  const verified = kyc.phoneVerified && kyc.idVerified

  const stats = [
    { label: 'Reports submitted', value: p.reportsSubmitted },
    { label: 'Successfully verified', value: p.successfullyVerified },
    { label: 'Community verifications', value: p.communityVerifications },
    { label: 'False reports', value: p.falseReports, warn: p.falseReports > 0 },
    { label: 'Reliability', value: `${p.reliability}%` },
  ]

  return (
    <div className="space-y-6">
      <Walkthrough
        open={tour.open}
        onClose={tour.close}
        steps={TOUR_STEPS}
        title="Your civic profile"
        finishLabel="Got it"
      />

      <PageHeader
        kicker="Civic identity"
        title={me}
        description={user?.email}
        actions={<TourButton onClick={() => tour.setOpen(true)} />}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        {/* Trust score */}
        <Card marks>
          <div className="flex flex-col items-center gap-3 p-6 text-center">
            <ConfidenceMeter
              value={p.score}
              label="Civic trust score"
              tone={lvl.tone === 'civic' ? 'civic' : lvl.tone}
              size={132}
            />
            <span
              className="inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-1 font-mono text-[10.5px] font-bold uppercase tracking-eyebrow"
              style={{ borderColor: lvl.dot, color: lvl.dot }}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: lvl.dot }} />
              {lvl.label}
            </span>
            {verified && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-ink">
                <ShieldCheck className="h-3.5 w-3.5" /> Identity verified (KYC)
              </span>
            )}
            {p.nextLevel && (
              <div className="w-full">
                <div className="mb-1 flex justify-between font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
                  <span>to {TRUST_LEVELS[p.nextLevel.level].label}</span>
                  <span>
                    {p.score} / {p.nextLevel.at}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-civic-50">
                  <div
                    className="h-full rounded-full bg-civic"
                    style={{ width: `${(p.score / p.nextLevel.at) * 100}%` }}
                  />
                </div>
              </div>
            )}
            <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-eyebrow text-ink-faint">
              <Trophy className="h-3.5 w-3.5" /> Ranked #{p.ranking.rank} of {p.ranking.of} in{' '}
              {p.ranking.ward}
            </p>
          </div>
        </Card>

        {/* Stats + impact */}
        <div className="space-y-4">
          <Card>
            <CardHeader title="Contribution record" />
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-b-card bg-line sm:grid-cols-5">
              {stats.map((s) => (
                <div key={s.label} className="bg-paper px-3 py-3.5 text-center">
                  <p
                    className={cn(
                      'font-mono text-[20px] font-bold tabular-nums',
                      s.warn ? 'text-danger' : 'text-ink',
                    )}
                  >
                    {s.value}
                  </p>
                  <p className="eyebrow mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Your civic impact"
              icon={<Globe2 className="h-[18px] w-[18px]" />}
              subtitle="The tangible outcome of your reports and verifications"
            />
            <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3">
              <Impact label="Issues reported" value={p.impact.issuesReported} />
              <Impact label="Successfully resolved" value={p.impact.successfullyResolved} tone="emerald" />
              <Impact label="Community verifications" value={p.impact.communityVerifications} />
              <Impact
                label="Est. citizens benefited"
                value={p.impact.citizensBenefited.toLocaleString()}
                tone="emerald"
              />
              <Impact label="Civic trust score" value={`${p.impact.trustScore}/100`} />
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Badges */}
        <Card>
          <CardHeader title="Achievement badges" icon={<Award className="h-[18px] w-[18px]" />} />
          <div className="grid grid-cols-2 gap-3 p-5">
            {p.badges.map((b) => (
              <div
                key={b.key}
                className={cn(
                  'rounded-xl border p-3',
                  b.earned
                    ? 'border-civic/25 bg-civic-50'
                    : 'border-dashed border-line bg-canvas/50 opacity-70',
                )}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'grid h-6 w-6 place-items-center rounded-[5px]',
                      b.earned ? 'bg-civic text-white' : 'bg-line text-ink-faint',
                    )}
                  >
                    <Award className="h-3.5 w-3.5" />
                  </span>
                  <p className="text-[12px] font-bold text-ink">{b.label}</p>
                </div>
                <p className="mt-1 text-[10.5px] leading-relaxed text-ink-soft">{b.hint}</p>
              </div>
            ))}
          </div>
        </Card>

        <div className="space-y-6">
          {/* Recent changes */}
          <Card>
            <CardHeader title="Recent trust changes" />
            {p.recentChanges.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-ink-soft">
                No score changes yet. Submit a genuine report to get started.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {p.recentChanges.map((c, i) => (
                  <motion.li
                    key={i}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="flex items-center gap-3 px-5 py-2.5"
                  >
                    <span
                      className={cn(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px]',
                        c.delta > 0 ? 'bg-emerald-soft text-emerald' : 'bg-danger-soft text-danger',
                      )}
                    >
                      {c.delta > 0 ? (
                        <TrendingUp className="h-3.5 w-3.5" />
                      ) : (
                        <TrendingDown className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1 text-[12px] text-ink">{c.reason}</span>
                    <span
                      className={cn(
                        'font-mono text-[12px] font-bold tabular-nums',
                        c.delta > 0 ? 'text-emerald' : 'text-danger',
                      )}
                    >
                      {c.delta > 0 ? '+' : ''}
                      {c.delta}
                    </span>
                    <span className="w-16 shrink-0 text-right text-[10px] text-ink-faint">
                      {fmtRelative(c.at)}
                    </span>
                  </motion.li>
                ))}
              </ul>
            )}
          </Card>

          {/* Suggestions */}
          <Card>
            <CardHeader
              title="Improve your score"
              icon={<Sparkles className="h-[18px] w-[18px]" />}
            />
            <ul className="space-y-2 p-5">
              {p.suggestions.map((s, i) => (
                <li key={i} className="flex gap-2 text-[12px] leading-relaxed text-ink-soft">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-civic" />
                  {s}
                </li>
              ))}
            </ul>
            <div className="border-t border-line px-5 py-3 text-[11px] text-ink-faint">
              Higher trust means future reports open with higher baseline confidence and enter the
              verification workflow faster. A restricted account has every report sent to manual
              review.
            </div>
          </Card>
        </div>
      </div>

      <p className="text-center text-[11.5px] text-ink-faint">
        Trust score updates automatically from the{' '}
        <Link to="/report" className="font-semibold text-civic hover:underline">
          Authenticity Engine
        </Link>{' '}
        and community verification outcomes.
      </p>
    </div>
  )
}

function Impact({
  label,
  value,
  tone = 'ink',
}: {
  label: string
  value: string | number
  tone?: 'ink' | 'emerald'
}) {
  return (
    <div>
      <p
        className={cn(
          'font-mono text-[22px] font-bold leading-none tabular-nums',
          tone === 'emerald' ? 'text-emerald-ink' : 'text-ink',
        )}
      >
        {value}
      </p>
      <p className="eyebrow mt-1">{label}</p>
    </div>
  )
}
