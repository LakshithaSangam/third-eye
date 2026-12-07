import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CheckCircle2, ShieldQuestion, XCircle } from 'lucide-react'
import { useStore } from '@/data/store'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useLocality } from '@/context/LocationContext'
import { CATEGORY_META, SAFETY_KIND_META } from '@/lib/catalog'
import { isUnderReview } from '@/lib/visibility'
import { fmtRelative } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { AuthenticityPanel } from '@/components/ui/AuthenticityPanel'
import { Avatar } from '@/components/ui/CommunityFeed'

export default function ReviewQueue() {
  const navigate = useNavigate()
  const { reports, resolveAuthenticity } = useStore()
  const { user } = useAuth()
  const { officerView, setOfficerView, authThreshold } = useLocality()
  const toast = useToast()
  const [openId, setOpenId] = useState<string | null>(null)

  const queue = useMemo(
    () =>
      reports
        .filter((r) => isUnderReview(r) && r.detection?.authenticity)
        .sort(
          (a, b) =>
            (a.detection!.authenticity!.score ?? 0) - (b.detection!.authenticity!.score ?? 0),
        ),
    [reports],
  )

  if (!officerView) {
    return (
      <div className="space-y-6">
        <PageHeader
          kicker="Officer view"
          title="Pending Authenticity Review"
          description="The queue of reports the AI Evidence Authenticity Engine held back for a human check."
        />
        <Card>
          <EmptyState
            className="m-4"
            icon={<ShieldQuestion className="h-5 w-5" />}
            title="Officer view required"
            description="The review queue is a municipal tool. Turn on officer view to triage flagged evidence."
            action={
              <Button size="sm" onClick={() => setOfficerView(true)}>
                Turn on officer view
              </Button>
            }
          />
        </Card>
      </div>
    )
  }

  const decide = (id: string, outcome: 'approved' | 'upheld') => {
    resolveAuthenticity(id, outcome, user?.name ?? 'Reviewer')
    toast[outcome === 'approved' ? 'success' : 'info'](
      outcome === 'approved' ? 'Evidence approved' : 'Flag upheld',
      outcome === 'approved'
        ? 'The report is now on the public feed, in analytics and alerts.'
        : 'The report stays hidden from the public feed and analytics.',
    )
    setOpenId(null)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Officer view"
        title="Pending Authenticity Review"
        description={`Reports scoring below ${authThreshold}/100, or with a hard authenticity flag. They are hidden from the public feed, analytics and alerts, and do not affect anyone's Civic Trust until you clear them here.`}
      />

      <Card>
        <CardHeader
          title={`${queue.length} awaiting review`}
          subtitle="Lowest authenticity score first"
          icon={<ShieldQuestion className="h-[18px] w-[18px]" />}
        />
        {queue.length === 0 ? (
          <EmptyState
            className="m-4"
            icon={<CheckCircle2 className="h-5 w-5" />}
            title="Queue is clear"
            description="No reports are currently held for authenticity review."
          />
        ) : (
          <ul className="divide-y divide-line">
            {queue.map((r) => {
              const a = r.detection!.authenticity!
              const open = openId === r.id
              const flags = a.signals.filter((s) => s.flag).map((s) => s.flag as string)
              const catLabel =
                r.category === 'public_safety' && r.safetyKind
                  ? SAFETY_KIND_META[r.safetyKind].label
                  : CATEGORY_META[r.category].label
              return (
                <li key={r.id} className="px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <Avatar name={r.reporter?.name ?? 'Anonymous citizen'} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold text-ink">{r.title}</p>
                      <p className="mt-0.5 text-[11.5px] text-ink-faint">
                        {r.reporter?.name ?? 'Anonymous citizen'} · {catLabel} ·{' '}
                        {r.location?.area ?? 'Unknown area'} · {fmtRelative(r.createdAt)}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {flags.map((f) => (
                          <span
                            key={f}
                            className="rounded-[3px] bg-danger-soft px-1.5 py-0.5 text-[11.5px] font-bold text-danger-ink"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="font-mono text-[16px] font-extrabold tabular-nums text-danger">
                        {a.score}
                        <span className="text-[10px] font-bold text-ink-faint">/100</span>
                      </span>
                      <button
                        onClick={() => setOpenId(open ? null : r.id)}
                        className="rounded-md border border-line px-2 py-1 text-[11px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
                      >
                        {open ? 'Hide checks' : 'View checks'}
                      </button>
                    </div>
                  </div>

                  {open && (
                    <div className="mt-3 space-y-3">
                      <AuthenticityPanel check={a} />
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => decide(r.id, 'approved')}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve evidence
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => decide(r.id, 'upheld')}>
                          <XCircle className="h-3.5 w-3.5" /> Uphold flag
                        </Button>
                        <Link
                          to={`/reports/${r.id}`}
                          className="inline-flex items-center rounded-lg border border-line px-3 py-1.5 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
                        >
                          Open full report
                        </Link>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <p className="text-center text-[11px] text-ink-faint">
        Looking for the ward dashboard?{' '}
        <button onClick={() => navigate('/analytics')} className="font-semibold text-civic hover:underline">
          Ward Analytics
        </button>
      </p>
    </div>
  )
}
