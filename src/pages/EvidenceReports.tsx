import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Download, FileCheck2, MapPin, QrCode } from 'lucide-react'
import { useStore } from '@/data/store'
import { useToast } from '@/context/ToastContext'
import { CATEGORY_META } from '@/lib/catalog'
import { fmtCoords, fmtDateTime } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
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
        title="Evidence reports"
        description="Signed off municipal inspection documents generated from verified reports: before and after imagery, detection results, GPS, and a QR link back to the live record."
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
        <div className="grid gap-4 md:grid-cols-2">
          {evidence.map((e, i) => (
            <motion.div
              key={e.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <Card className="flex h-full flex-col">
                <CardHeader
                  title={<span className="line-clamp-1">{e.title}</span>}
                  subtitle={`${e.fileName}`}
                  icon={<FileCheck2 className="h-[18px] w-[18px]" />}
                />
                <div className="flex flex-1 flex-col gap-3 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="civic">{CATEGORY_META[e.category].label}</Badge>
                    {e.verdict && <VerdictBadge verdict={e.verdict} />}
                  </div>
                  <dl className="space-y-1.5 text-[12px]">
                    <div className="flex items-center gap-2 text-ink-soft">
                      <MapPin className="h-3.5 w-3.5 text-ink-faint" />
                      {fmtCoords(e.location.lat, e.location.lng)}
                    </div>
                    <div className="flex items-center gap-2 text-ink-soft">
                      <QrCode className="h-3.5 w-3.5 text-ink-faint" />
                      QR links to <span className="font-mono text-ink">/reports/{e.reportId}</span>
                    </div>
                    <p className="text-ink-faint">Generated {fmtDateTime(e.generatedAt)}</p>
                  </dl>

                  {busy?.id === e.id && (
                    <div className="mt-1">
                      <ProgressBar value={busy.pct} tone="navy" showLabel />
                      <p className="mt-1 text-[11px] text-ink-faint">{busy.label}</p>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 border-t border-line p-3">
                  <Button
                    size="sm"
                    onClick={() => download(e.reportId, e.id)}
                    loading={busy?.id === e.id}
                  >
                    <Download className="h-3.5 w-3.5" /> Download PDF
                  </Button>
                  <Link
                    to={`/reports/${e.reportId}`}
                    className="rounded-lg px-3 py-2 text-[12.5px] font-semibold text-ink-soft hover:bg-canvas hover:text-navy"
                  >
                    View report
                  </Link>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  )
}
