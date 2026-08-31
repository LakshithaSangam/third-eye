import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Filter, Search, Trash2 } from 'lucide-react'
import { useStore } from '@/data/store'
import { useToast } from '@/context/ToastContext'
import { CATEGORY_META, CATEGORY_ORDER, STATUS_FLOW, STATUS_META } from '@/lib/catalog'
import { fmtRelative, fmtSeconds } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { isUnderReview } from '@/lib/visibility'
import type { IssueCategory, IssueStatus } from '@/types'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card } from '@/components/ui/Card'
import { Badge, StatusBadge, VerdictBadge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { DemoDataButton } from '@/components/ui/DemoDataButton'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour, TourButton } from '@/components/ui/PageTour'
import { SkeletonRow } from '@/components/ui/Skeleton'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <Search className="h-5 w-5" />,
    title: 'Everything you have filed',
    body: 'History lists every civic report and every traffic analysis on your account, newest first. Switch between the two with the tabs.',
  },
  {
    icon: <Filter className="h-5 w-5" />,
    title: 'Find a specific record',
    body: 'Search by title, ID or category, and narrow the reports list by status or category. Click any row to open the full record and its timeline.',
  },
  {
    icon: <Trash2 className="h-5 w-5" />,
    title: 'Remove a record',
    body: 'Hover a row (or tap on mobile) for a delete control. It asks you to confirm, then removes that report or analysis, along with any evidence pack made from it.',
  },
]

type Tab = 'reports' | 'traffic'
type StatusFilter = 'all' | 'active' | IssueStatus

export default function History() {
  const { reports: allReports, traffic: allTraffic, ready, removeReport, removeTraffic } = useStore()
  const toast = useToast()
  const traffic = allTraffic.filter(
    (t) => !t.isSample && !/^junction-sample-/i.test(t.fileName),
  )
  // sample reports are a learning aid — never list them in history
  const reports = useMemo(() => allReports.filter((r) => !r.isSample), [allReports])
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>('reports')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState<IssueCategory | 'all'>('all')
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const tour = usePageTour('thirdeye:tour:history:v1')

  const statusFilter = (params.get('status') as StatusFilter) || 'all'
  const setStatusFilter = (s: StatusFilter) => {
    const next = new URLSearchParams(params)
    if (s === 'all') next.delete('status')
    else next.set('status', s)
    setParams(next, { replace: true })
  }

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return reports
      .filter((r) => {
        if (category !== 'all' && r.category !== category) return false
        if (statusFilter === 'active' && r.status === 'resolved') return false
        if (statusFilter !== 'all' && statusFilter !== 'active' && r.status !== statusFilter) return false
        if (needle) {
          return (
            r.id.toLowerCase().includes(needle) ||
            r.title.toLowerCase().includes(needle) ||
            CATEGORY_META[r.category].label.toLowerCase().includes(needle)
          )
        }
        return true
      })
      .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
  }, [reports, q, category, statusFilter])

  return (
    <div className="space-y-6">
      <Walkthrough
        open={tour.open}
        onClose={tour.close}
        steps={TOUR_STEPS}
        title="Your history"
        finishLabel="Got it"
      />

      <PageHeader
        title="History"
        description="Every civic report and traffic analysis on your account, newest first."
        actions={<TourButton onClick={() => tour.setOpen(true)} />}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-xl border border-line bg-paper p-0.5">
          {(['reports', 'traffic'] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t)
                setConfirmId(null)
              }}
              className={cn(
                'rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold capitalize transition',
                tab === t ? 'bg-civic text-white' : 'text-ink-soft hover:text-navy',
              )}
            >
              {t} ({t === 'reports' ? reports.length : traffic.length})
            </button>
          ))}
        </div>
      </div>

      {tab === 'reports' ? (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search title, ID or category…"
                className="field pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-faint">
                <Filter className="h-3.5 w-3.5" /> Filter
              </span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="field h-9 w-auto py-0 text-[12.5px]"
              >
                <option value="all">Any status</option>
                <option value="active">Active only</option>
                {STATUS_FLOW.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_META[s].label}
                  </option>
                ))}
              </select>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategory | 'all')}
                className="field h-9 w-auto py-0 text-[12.5px]"
              >
                <option value="all">Any category</option>
                {CATEGORY_ORDER.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_META[c].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Card>
            {!ready ? (
              <div>{Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)}</div>
            ) : filtered.length === 0 ? (
              reports.length === 0 ? (
                <EmptyState
                  className="m-4"
                  title="No reports yet"
                  description="File a civic issue and it will show up here, or load the demo city to explore with sample data."
                  action={<DemoDataButton size="sm" />}
                />
              ) : (
                <EmptyState
                  className="m-4"
                  title="No matching reports"
                  description="Try clearing the search or filters."
                />
              )
            ) : (
              <ul className="divide-y divide-line">
                {filtered.map((r, i) => (
                  <motion.li
                    key={r.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.03, 0.3) }}
                    className="group relative"
                  >
                    <Link
                      to={`/reports/${r.id}`}
                      className="flex items-center gap-4 px-4 py-3.5 transition hover:bg-canvas sm:px-5"
                    >
                      <img
                        src={r.beforeImage}
                        alt=""
                        className="h-12 w-16 shrink-0 rounded-lg border border-line object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-[13px] font-semibold text-ink">
                          {r.title}
                          {isUnderReview(r) && (
                            <span className="ml-1.5 rounded-[3px] bg-amber-soft px-1 py-px align-middle font-mono text-[9px] font-bold uppercase tracking-eyebrow text-amber-ink">
                              Pending review
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-ink-faint">
                          {r.id} · {CATEGORY_META[r.category].label} · updated {fmtRelative(r.updatedAt)}
                        </p>
                      </div>
                      <div className="hidden shrink-0 pr-16 sm:block">
                        {r.comparison ? <VerdictBadge verdict={r.comparison.verdict} /> : <StatusBadge status={r.status} />}
                      </div>
                    </Link>
                    <RowDelete
                      confirming={confirmId === r.id}
                      onAsk={() => setConfirmId(r.id)}
                      onCancel={() => setConfirmId(null)}
                      onConfirm={() => {
                        removeReport(r.id)
                        setConfirmId(null)
                        toast.success('Report deleted', `${r.id} removed from this browser.`)
                      }}
                    />
                  </motion.li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}
      {tab === 'traffic' && (
        <Card>
          {traffic.length === 0 ? (
            <EmptyState
              className="m-4"
              title="No traffic analyses yet"
              description="Analyse a junction clip, or load the demo city to see saved analyses here."
              action={<DemoDataButton size="sm" />}
            />
          ) : (
            <ul className="divide-y divide-line">
              {traffic.map((t) => (
                <li key={t.id} className="group relative">
                  <Link
                    to={`/traffic/${t.id}`}
                    className="flex items-center gap-4 px-4 py-3.5 transition hover:bg-canvas sm:px-5"
                  >
                    <img
                      src={t.posterImage}
                      alt=""
                      className="h-12 w-20 shrink-0 rounded-lg border border-line object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-[13px] font-semibold text-ink">{t.fileName}</p>
                      <p className="mt-0.5 text-[11.5px] text-ink-faint">
                        {t.id} · {fmtSeconds(t.durationSeconds)} · {fmtRelative(t.createdAt)}
                      </p>
                    </div>
                    <span className="pr-16">
                      <Badge tone="danger">{t.events.length} violations</Badge>
                    </span>
                  </Link>
                  <RowDelete
                    confirming={confirmId === t.id}
                    onAsk={() => setConfirmId(t.id)}
                    onCancel={() => setConfirmId(null)}
                    onConfirm={() => {
                      removeTraffic(t.id)
                      setConfirmId(null)
                      toast.success('Analysis deleted', `${t.id} removed from this browser.`)
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  )
}

/** Hover-revealed delete affordance for a history row, with an inline confirm. */
function RowDelete({
  confirming,
  onAsk,
  onCancel,
  onConfirm,
}: {
  confirming: boolean
  onAsk: () => void
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div className="absolute right-3 top-1/2 z-10 -translate-y-1/2">
      {confirming ? (
        <div className="flex items-center gap-1 rounded-lg border border-danger/40 bg-paper p-1 shadow-card">
          <button
            onClick={onConfirm}
            className="rounded-md bg-danger px-2 py-1 text-[11px] font-bold text-white transition hover:brightness-95"
          >
            Delete
          </button>
          <button
            onClick={onCancel}
            className="rounded-md px-2 py-1 text-[11px] font-semibold text-ink-soft transition hover:bg-canvas"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          onClick={onAsk}
          aria-label="Delete"
          className="rounded-lg border border-line bg-paper p-1.5 text-ink-faint shadow-card transition hover:border-danger hover:text-danger focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
