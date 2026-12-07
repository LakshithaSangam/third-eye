import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowUpRight, Clock, Download, FileCheck2, MapPin, QrCode } from 'lucide-react'
import { useStore } from '@/data/store'
import { useToast } from '@/context/ToastContext'
import { CATEGORY_META } from '@/lib/catalog'
import { fmtCoords, fmtDateTime } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/Button'
import { Badge, VerdictBadge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { DemoDataButton } from '@/components/ui/DemoDataButton'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour, TourButton } from '@/components/ui/PageTour'
import { ProgressBar } from '@/components/ui/ProgressBar'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <FileCheck2 className="h-5 w-5" />,
    title: 'A paper trail for every fix',
    body: 'An evidence report is a signed-off inspection document. It bundles the before and after photos, the AI detection results, the GPS fix and a QR code that links back to the live record.',
  },
  {
    icon: <QrCode className="h-5 w-5" />,
    title: 'Where they come from',
    body: 'One is generated when a resolved report passes the before/after comparison check. Open a resolved report and use “Generate evidence report”.',
  },
  {
    icon: <Download className="h-5 w-5" />,
    title: 'Download or open the record',
    body: 'Download the PDF to attach to a work order or an audit, or jump straight to the source report to see the full timeline.',
  },
]

export default function EvidenceReports() {
  const navigate = useNavigate()
  const toast = useToast()
  const { evidence, getReport } = useStore()
  const tour = usePageTour('thirdeye:tour:evidence:v1')
  const [busy, setBusy] = useState<{ id: string; pct: number; label: string } | null>(null)

  const download = async (reportId: string, evId: string) => {
    const report = getReport(reportId)
    if (!report) {
      toast.error('Source report missing', 'It may have been reset.')
      return
    }
    setBusy({ id: evId, pct: 0, label: 'Starting…' })
    try {
      const { generateEvidencePdf } = await import('@/lib/pdf')
      const { blob, fileName } = await generateEvidencePdf(report, (pct, label) =>
        setBusy({ id: evId, pct, label }),
      )
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Evidence report downloaded', fileName)
    } catch {
      toast.error('Could not generate PDF')
    } finally {
      setTimeout(() => setBusy(null), 800)
    }
  }

  return (
    <div className="space-y-6">
      <Walkthrough
        open={tour.open}
        onClose={tour.close}
        steps={TOUR_STEPS}
        title="Evidence reports"
        finishLabel="Got it"
      />

      <PageHeader
        kicker="Documents"
        title="Evidence reports"
        description="Signed-off municipal inspection documents generated from verified reports: before and after imagery, detection results, GPS, and a QR link back to the live record."
        actions={<TourButton onClick={() => tour.setOpen(true)} />}
      />

      {evidence.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="h-5 w-5" />}
          title="No evidence reports yet"
          description="Open a resolved report and generate an evidence report to see it here, or load the demo city, which comes with a few."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <DemoDataButton size="sm" />
              <Button size="sm" variant="secondary" onClick={() => navigate('/history?status=resolved')}>
                View resolved reports
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {evidence.map((e, i) => (
            <motion.article
              key={e.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              whileHover={{ y: -3 }}
              data-no-reveal
              className="card group flex h-full flex-col overflow-hidden"
            >
              {/* the document's masthead */}
              <header className="relative overflow-hidden border-b border-line/70 px-5 pb-4 pt-5">
                <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-civic/15 blur-2xl" />
                <div className="relative flex items-start gap-3.5">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-civic-bright to-accent text-civic-on shadow-[0_10px_24px_-8px_rgb(var(--c-civic)/0.8)]">
                    <FileCheck2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] font-medium text-ink-faint">Evidence report · <span className="tabular-nums">{e.reportId}</span></p>
                    <h3 className="mt-0.5 line-clamp-1 text-[16px] font-semibold tracking-tight text-ink">{e.title}</h3>
                    <p className="mt-0.5 truncate text-[12px] text-ink-faint">{e.fileName}</p>
                  </div>
                </div>
                <div className="relative mt-4 flex flex-wrap items-center gap-2">
                  <Badge tone="civic">{CATEGORY_META[e.category].label}</Badge>
                  {e.verdict && <VerdictBadge verdict={e.verdict} />}
                </div>
              </header>

              <dl className="grid flex-1 gap-px bg-line/60 text-[13px]">
                <div className="flex items-center gap-3 bg-paper px-5 py-3">
                  <MapPin className="h-4 w-4 shrink-0 text-civic-600" />
                  <div className="min-w-0">
                    <dt className="text-[11.5px] text-ink-faint">GPS coordinates</dt>
                    <dd className="tabular-nums text-ink">{fmtCoords(e.location.lat, e.location.lng)}</dd>
                  </div>
                </div>
                <div className="flex items-center gap-3 bg-paper px-5 py-3">
                  <QrCode className="h-4 w-4 shrink-0 text-civic-600" />
                  <div className="min-w-0">
                    <dt className="text-[11.5px] text-ink-faint">QR code links to</dt>
                    <dd className="truncate tabular-nums text-ink">/reports/{e.reportId}</dd>
                  </div>
                </div>
                <div className="flex items-center gap-3 bg-paper px-5 py-3">
                  <Clock className="h-4 w-4 shrink-0 text-civic-600" />
                  <div className="min-w-0">
                    <dt className="text-[11.5px] text-ink-faint">Generated</dt>
                    <dd className="text-ink">{fmtDateTime(e.generatedAt)}</dd>
                  </div>
                </div>
              </dl>

              {busy?.id === e.id && (
                <div className="border-t border-line/70 px-5 py-3">
                  <ProgressBar value={busy.pct} tone="navy" showLabel />
                  <p className="mt-1 text-[12px] text-ink-faint">{busy.label}</p>
                </div>
              )}
              <footer className="flex items-center gap-2 border-t border-line/70 bg-ink/[0.02] p-3.5">
                <Button size="sm" onClick={() => download(e.reportId, e.id)} loading={busy?.id === e.id}>
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </Button>
                <Link
                  to={`/reports/${e.reportId}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-semibold text-ink-soft transition hover:bg-civic/10 hover:text-civic-600"
                >
                  View report <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </footer>
            </motion.article>
          ))}
        </div>
      )}
    </div>
  )
}
