import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  MapPin,
  ScanEye,
  ShieldQuestion,
  Sparkles,
  Upload,
} from 'lucide-react'
import { useStore, nextStatus } from '@/data/store'
import { useToast } from '@/context/ToastContext'
import { useLocality } from '@/context/LocationContext'
import { useDemoData } from '@/lib/useDemoData'
import type { Comparison, Verdict } from '@/types'
import { CATEGORY_META, STATUS_META, VERDICT_META } from '@/lib/catalog'
import {
  analyzeIssue,
  DETECTION_STAGES,
  DETECTION_MODEL,
  verifyResolution,
  VERIFY_STAGES,
  VERIFY_MODEL,
} from '@/lib/ai'
import { civicScene } from '@/lib/placeholders'
import { corroborationOf, isUnderReview } from '@/lib/visibility'
import { cn, fmtCoords, fmtDateTime, seededRandom } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge, StatusBadge, SeverityBadge, VerdictBadge } from '@/components/ui/Badge'
import { EvidenceTimeline } from '@/components/ui/EvidenceTimeline'
import { BoundingBoxes } from '@/components/ui/BoundingBoxes'
import { AnalyzingOverlay } from '@/components/ui/AnalyzingOverlay'
import { BeforeAfter } from '@/components/ui/BeforeAfter'
import { ConfidenceMeter } from '@/components/ui/ConfidenceMeter'
import { FileDropzone } from '@/components/ui/FileDropzone'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { EmptyState } from '@/components/ui/EmptyState'
import { AuthenticityPanel } from '@/components/ui/AuthenticityPanel'
import { DetectionPipeline } from '@/components/ui/DetectionPipeline'
import { Disclosure } from '@/components/ui/Disclosure'
import { CommunityVerification } from '@/components/ui/CommunityVerification'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour, TourButton } from '@/components/ui/PageTour'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <ScanEye className="h-5 w-5" />,
    title: 'What the AI found',
    body: 'The detection panel shows the defect regions the vision model isolated in the photo, its confidence, and the severity it graded. The citizen never sets severity by hand.',
  },
  {
    icon: <ShieldQuestion className="h-5 w-5" />,
    title: 'Evidence authenticity',
    body: 'The authenticity engine runs nine checks, covering AI generation, metadata, duplicates, reverse image search and tampering. A clean report is “Verified evidence”. A suspect one is held for “Manual review” with the reasons listed, and is never auto-rejected.',
  },
  {
    icon: <MapPin className="h-5 w-5" />,
    title: 'Community verification',
    body: 'Once the ward marks it fixed, nearby citizens confirm with one tap, optionally with an after photo the AI compares to the original. Several confirmations build a community confidence score.',
  },
  {
    icon: <Clock className="h-5 w-5" />,
    title: 'The evidence timeline',
    body: 'Every stage, from submitted through classified, prioritised, department assigned and verified to resolved, is stamped with a time, an actor and a confidence, so the whole case is auditable. Click a step to expand it.',
  },
]

export default function ReportDetail() {
  const { id = '' } = useParams()
  const tour = usePageTour('thirdeye:tour:report-detail:v1')
  const [searchParams] = useSearchParams()
  const autoVerify = searchParams.get('verify') === '1'
  const navigate = useNavigate()
  const toast = useToast()
  const { authThreshold, detectionThreshold } = useLocality()
  const { hasDemoData } = useDemoData()
  const { reports, getReport, attachAfterImage, setComparison, advanceStatus, addEvidence, addEvidencePhoto } =
    useStore()
  const report = getReport(id)

  const [verifying, setVerifying] = useState(false)
  const [stageIdx, setStageIdx] = useState(-1)
  const [pdf, setPdf] = useState<{ pct: number; label: string } | null>(null)
  const [addingPhoto, setAddingPhoto] = useState(false)
  const [photoStage, setPhotoStage] = useState(-1)
  const afterRef = useRef<HTMLDivElement>(null)

  const sampleVerdict = useMemo<Verdict>(() => {
    const r = seededRandom(`bias:${id}`)()
    return r < 0.6 ? 'resolved' : r < 0.85 ? 'partially_resolved' : 'not_resolved'
  }, [id])

  if (!report) {
    return (
      <EmptyState
        icon={<FileText className="h-5 w-5" />}
        title="Report not found"
        description={`No report matches “${id}”. It may have been reset.`}
        action={<Button size="sm" onClick={() => navigate('/history')}>Back to history</Button>}
      />
    )
  }

  const cat = CATEGORY_META[report.category]
  const upcoming = nextStatus(report.status)
  const canAdvanceManually = upcoming === 'under_review' || upcoming === 'awaiting_verification'
  const corro = corroborationOf(report, reports)

  const addPhoto = async (image: string) => {
    setAddingPhoto(true)
    setPhotoStage(0)
    const result = await analyzeIssue({
      seed: report.id,
      category: report.category,
      imageSource: 'camera',
      imageData: image,
      location: report.location,
      priorReports: reports
        .filter((r) => r.id !== report.id && r.status !== 'resolved')
        .map((r) => ({ category: r.category, location: r.location, flagged: r.detection?.authenticity?.verdict === 'review' })),
      priorHashes: reports
        .filter((r) => r.id !== report.id && r.detection?.authenticity?.phash)
        .map((r) => ({ hash: r.detection!.authenticity!.phash as string, ref: r.id })),
      authThreshold,
      detectionThreshold,
      relaxed: hasDemoData,
      onStage: (i) => setPhotoStage(i),
    })
    setPhotoStage(DETECTION_STAGES.length)
    addEvidencePhoto(report.id, image, result)
    await new Promise((r) => setTimeout(r, 400))
    setAddingPhoto(false)
    toast.success(
      result.authenticity?.verdict === 'review' ? 'Photo added, held for review' : 'Report verified',
      result.authenticity?.verdict === 'review'
        ? 'The photo raised authenticity flags. It is queued for a manual check.'
        : 'The photo passed the authenticity checks. This report now counts in analytics.',
    )
  }

  const runVerification = async (bias?: Verdict) => {
    setVerifying(true)
    setStageIdx(0)
    const comparison: Comparison = await verifyResolution({
      reportSeed: report.id,
      category: report.category,
      verdictBias: bias,
      onStage: (i) => setStageIdx(i),
    })
    setStageIdx(VERIFY_STAGES.length)
    setComparison(report.id, comparison)
    await new Promise((r) => setTimeout(r, 400))
    setVerifying(false)
    toast[comparison.verdict === 'not_resolved' ? 'info' : 'success'](
      `Verification: ${VERDICT_META[comparison.verdict].label}`,
      `${comparison.resolutionConfidence}% resolution confidence`,
    )
  }

  const handleAfterImage = async (dataUrl: string, bias?: Verdict) => {
    attachAfterImage(report.id, dataUrl)
    afterRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    await new Promise((r) => setTimeout(r, 300))
    await runVerification(bias)
  }

  const generatePdf = async () => {
    setPdf({ pct: 0, label: 'Starting…' })
    try {
      const { generateEvidencePdf } = await import('@/lib/pdf')
      const { blob, fileName } = await generateEvidencePdf(getReport(report.id)!, (pct, label) =>
        setPdf({ pct, label }),
      )
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      URL.revokeObjectURL(url)
      addEvidence(getReport(report.id)!)
      toast.success('Evidence report generated', fileName)
    } catch {
      toast.error('Could not generate PDF', 'Please try again.')
    } finally {
      setTimeout(() => setPdf(null), 900)
    }
  }

  return (
    <div className="space-y-6">
      <Walkthrough
        open={tour.open}
        onClose={tour.close}
        steps={TOUR_STEPS}
        title="Reading a report"
        finishLabel="Got it"
      />

      <Link
        to={report.isSample ? '/report' : '/history'}
        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-soft hover:text-navy"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {report.isSample ? 'Back to reporting' : 'All reports'}
      </Link>

      <PageHeader
        title={report.title}
        description={`${report.id} · reported ${fmtDateTime(report.createdAt)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TourButton onClick={() => tour.setOpen(true)} />
            {canAdvanceManually && upcoming && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  advanceStatus(report.id, upcoming)
                  toast.info('Status updated', `Moved to “${STATUS_META[upcoming].label}”`)
                }}
              >
                Move to {STATUS_META[upcoming].label} <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            )}
            {(report.status === 'resolved' || report.comparison) && (
              <Button size="sm" onClick={generatePdf} loading={!!pdf}>
                <Download className="h-3.5 w-3.5" /> Evidence report
              </Button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={report.status} />
        <Badge tone="civic">{cat.label}</Badge>
        {report.extraCategories?.map((c) => (
          <Badge key={c} tone="civic">
            {CATEGORY_META[c].label}
          </Badge>
        ))}
        <SeverityBadge severity={report.severity} />
        {report.comparison && <VerdictBadge verdict={report.comparison.verdict} />}
        {isUnderReview(report) && (
          <Badge tone="amber" dot>
            Pending authenticity review
          </Badge>
        )}
        {report.detection?.authenticity?.manualReview?.outcome === 'approved' && (
          <Badge tone="emerald" dot>
            Authenticity cleared by reviewer
          </Badge>
        )}
        {report.unverified && !corro.corroborated && (
          <Badge tone="amber" dot>
            Unverified · citizen report
          </Badge>
        )}
        {report.unverified && corro.corroborated && (
          <Badge tone="emerald" dot>
            Corroborated by {corro.count} citizens
          </Badge>
        )}
        {report.isSample && <Badge tone="amber">Sample · not saved to history</Badge>}
      </div>

      {report.unverified && (
        <div
          className={cn(
            'flex items-start gap-2.5 rounded-panel border px-4 py-3',
            corro.corroborated
              ? 'border-emerald/40 bg-emerald-soft text-emerald-ink'
              : 'border-amber/40 bg-amber-soft text-amber-ink',
          )}
        >
          <ShieldQuestion className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <p className="text-[12.5px] font-bold">
              {corro.corroborated
                ? `Corroborated by ${corro.count} nearby citizens`
                : 'Filed without a photo'}
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed">
              {corro.corroborated
                ? 'Enough independent nearby reports of the same thing. This report now counts in ward analytics and the trust score.'
                : `Shown on the map with location and time, but not counted in ward analytics or the trust score until ${
                    3 - corro.count
                  } more nearby ${3 - corro.count === 1 ? 'citizen reports' : 'citizens report'} the same thing, or a photo is added below.`}
            </p>
          </div>
        </div>
      )}

      {isUnderReview(report) && report.detection?.authenticity && (
        <div className="flex items-start gap-2.5 rounded-panel border border-amber/40 bg-amber-soft px-4 py-3 text-amber-ink">
          <ShieldQuestion className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <p className="text-[12.5px] font-bold">
              Authenticity score {report.detection.authenticity.score}/100. Held for manual review.
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed">
              {report.detection.authenticity.summary} It is in the Pending Authenticity Review queue,
              not rejected. The full checklist is in “Verification &amp; analysis” below.
            </p>
          </div>
        </div>
      )}

      {report.isSample && (
        <p className="rounded-xl border border-amber/30 bg-amber-soft px-4 py-2.5 text-[12px] leading-relaxed text-amber-ink">
          This is a practice report from a sample scene. It behaves exactly like a real one so you
          can try detection and community verification, but it stays out of your history, dashboard
          and the nearby map.
        </p>
      )}

      {pdf && (
        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between text-[12.5px]">
            <span className="font-semibold text-ink">Generating municipal evidence report…</span>
            <span className="text-ink-soft">{pdf.label}</span>
          </div>
          <ProgressBar value={pdf.pct} tone="navy" showLabel />
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          {report.unverified && !report.beforeImage && (
            <Card>
              <CardHeader
                title="Add a photo to verify"
                icon={<Upload className="h-[18px] w-[18px]" />}
                subtitle={addingPhoto ? DETECTION_MODEL : 'Optional, strengthens the report'}
              />
              <div className="p-5">
                {addingPhoto ? (
                  <div className="relative overflow-hidden rounded-xl border border-line bg-navy-900">
                    <div className="relative aspect-[3/2] w-full">
                      <AnalyzingOverlay
                        active
                        title="Checking and analysing the photo"
                        model={DETECTION_MODEL}
                        stages={DETECTION_STAGES.map((s) => s.label)}
                        currentIndex={photoStage}
                      />
                    </div>
                  </div>
                ) : (
                  <FileDropzone
                    label="Add a photo of the hazard"
                    hint="This runs the authenticity checks and, if it passes, verifies the report."
                    onImage={(d) => void addPhoto(d)}
                  />
                )}
              </div>
            </Card>
          )}

          {/* ── STAGE 1 · Detection & classification ── */}
          {(!report.unverified || report.beforeImage) && (
          <Card>
            <CardHeader
              title="Stage 1 · Detection & classification"
              icon={<ScanEye className="h-[18px] w-[18px]" />}
              subtitle={report.detection ? report.detection.model : 'Awaiting analysis'}
            />
            <div className="p-5">
              <div className="relative overflow-hidden rounded-xl border border-line bg-navy-900">
                <div className="relative aspect-[3/2] w-full">
                  <img src={report.beforeImage} alt="Before" className="absolute inset-0 h-full w-full object-cover" />
                  {report.detection && <BoundingBoxes boxes={report.detection.boxes} reveal={false} />}
                  <span className="absolute left-3 top-3 rounded-md bg-navy-900/70 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                    Before
                  </span>
                  {report.imageSource && (
                    <span className="absolute right-3 top-3 rounded-md bg-navy-900/70 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white/90">
                      {report.imageSource === 'camera'
                        ? 'App camera'
                        : report.imageSource === 'sample'
                          ? 'Sample scene'
                          : 'Uploaded file'}
                    </span>
                  )}
                </div>
              </div>
              {report.detection && report.detection.boxes.length > 0 && (
                <p className="mt-2 text-[11px] text-ink-faint">
                  {report.imageSource === 'sample'
                    ? 'Marked regions map to the defects in the sample scene.'
                    : 'The box is a guide to where the issue is, not an exact outline.'}
                </p>
              )}

              {report.detection?.issueFound === false ? (
                <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald/30 bg-emerald-soft/50 p-4">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald text-white">
                    ✓
                  </span>
                  <div>
                    <p className="text-[14px] font-extrabold text-emerald-ink">No civic issue detected</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink-soft">
                      {report.detection.notes[0] ?? 'The area appears normal.'}
                    </p>
                  </div>
                </div>
              ) : (
                report.detection && (
                  <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
                    <ConfidenceMeter
                      value={report.detection.detectionConfidence ?? report.detection.confidence}
                      label="Confidence"
                      size={84}
                    />
                    <div className="flex-1">
                      <p className="flex items-center gap-2 text-[15px] font-extrabold text-danger">
                        <span className="h-2.5 w-2.5 rounded-full bg-danger" />
                        {CATEGORY_META[report.category].detectLabel.toUpperCase()}
                      </p>
                      <ul className="mt-1.5 space-y-1">
                        {report.detection.notes.map((n, i) => (
                          <li key={i} className="flex gap-2 text-[12px] leading-relaxed text-ink-soft">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-faint" />
                            {n}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )
              )}

              {report.description && (
                <p className="mt-4 rounded-xl bg-canvas p-3 text-[12.5px] leading-relaxed text-ink-soft">
                  <span className="font-semibold text-ink">Reporter note: </span>
                  {report.description}
                </p>
              )}
            </div>

            {report.detection?.issueFound !== false &&
              (report.detection?.facts?.length || report.detection?.severityRationale) && (
                <Disclosure title="Detection details" summary="metrics · severity rationale">
                  {report.detection.facts && report.detection.facts.length > 0 && (
                    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
                      {report.detection.facts.map((f) => (
                        <div key={f.label} className="bg-paper px-3 py-2.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                            {f.label}
                          </p>
                          <p className="mt-0.5 text-[12.5px] font-bold text-ink">{f.value}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {report.detection.severityRationale && (
                    <p className="mt-4 flex items-start gap-2 rounded-xl bg-navy-50 p-3 text-[12px] leading-relaxed text-navy">
                      <ScanEye className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        <span className="font-semibold">Severity: </span>
                        {report.detection.severityRationale} Current grade:{' '}
                        <span className="font-semibold capitalize">{report.severity}</span>.
                      </span>
                    </p>
                  )}
                </Disclosure>
              )}
          </Card>
          )}

          {report.detection && <DetectionPipeline />}

          {/* ── STAGE 2 · Authenticity analysis (separate layer) ── */}
          {report.detection?.authenticity && (
            <Card>
              <CardHeader
                title="Stage 2 · Authenticity analysis"
                icon={<ShieldQuestion className="h-[18px] w-[18px]" />}
                subtitle="A separate verification layer. It never changes the Stage 1 result above."
              />
              <div className="p-4">
                <AuthenticityPanel check={report.detection.authenticity} />
              </div>
            </Card>
          )}

          {/* Primary: lightweight community verification */}
          <CommunityVerification report={report} autoVerify={autoVerify} />

          {/* Optional: matched photo comparison */}
          <div ref={afterRef}>
            <Card>
              <CardHeader
                title="Photo comparison"
                icon={<Sparkles className="h-[18px] w-[18px]" />}
                subtitle="Optional: upload a matched after photo for a side by side AI visual diff"
              />
              <div className="p-5">
                {!report.afterImage ? (
                  <div className="space-y-3">
                    <p className="text-[12.5px] leading-relaxed text-ink-soft">
                      A heavier alternative to community verification. If someone can photograph the
                      same spot from roughly the same angle, Third Eye runs detection again and
                      compares the two images directly.
                    </p>
                    <div className="relative">
                      <FileDropzone
                        label="Upload the after photo"
                        hint="Same spot, same framing if possible"
                        onImage={(d) => handleAfterImage(d)}
                      />
                      <AnalyzingOverlay
                        active={verifying}
                        title="Verifying resolution"
                        model={VERIFY_MODEL}
                        stages={VERIFY_STAGES.map((s) => s.label)}
                        currentIndex={stageIdx}
                      />
                    </div>
                    <button
                      onClick={() =>
                        handleAfterImage(
                          civicScene({
                            seed: report.id,
                            category: report.category,
                            condition:
                              sampleVerdict === 'resolved'
                                ? 'resolved'
                                : sampleVerdict === 'partially_resolved'
                                  ? 'partial'
                                  : 'issue',
                          }),
                          sampleVerdict,
                        )
                      }
                      className="mx-auto flex items-center gap-1.5 text-[12px] font-semibold text-civic hover:underline"
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Use a sample after photo
                    </button>
                  </div>
                ) : (
                  <div className="relative space-y-5">
                    <BeforeAfter
                      before={report.beforeImage}
                      after={report.afterImage}
                      changedRegions={report.comparison?.changedRegions ?? []}
                    />

                    <AnalyzingOverlay
                      active={verifying}
                      title="Verifying resolution"
                      model={VERIFY_MODEL}
                      stages={VERIFY_STAGES.map((s) => s.label)}
                      currentIndex={stageIdx}
                    />

                    {report.comparison ? (
                      <VerificationResult comparison={report.comparison} onRerun={() => runVerification()} />
                    ) : (
                      !verifying && (
                        <div className="flex items-center justify-between rounded-xl bg-canvas p-3">
                          <p className="text-[12.5px] text-ink-soft">After-image attached. Run the comparison.</p>
                          <Button size="sm" onClick={() => runVerification()}>Run verification</Button>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>

        {/* Right: timeline + meta */}
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Evidence timeline"
              subtitle="Every stage from report to resolution. Tap a step for details."
            />
            <EvidenceTimeline report={report} />
          </Card>

          <Card>
            <CardHeader title="Location & metadata" icon={<MapPin className="h-[18px] w-[18px]" />} />
            <div className="relative">
              <div className="relative h-36 map-grid">
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                  <span className="relative flex h-3 w-3">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger/60" />
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-danger ring-4 ring-white" />
                  </span>
                </div>
              </div>
              <dl className="divide-y divide-line text-[12.5px]">
                <Meta label="Coordinates" value={fmtCoords(report.location.lat, report.location.lng)} />
                <Meta label="Locality" value={report.location.label ?? 'Not recorded'} />
                <Meta
                  label="Fix accuracy"
                  value={
                    report.location.accuracy
                      ? `±${Math.round(report.location.accuracy)} m`
                      : 'Not recorded'
                  }
                />
                <Meta label="Reported by" value={report.reporter.name} />
                <Meta
                  label="Last updated"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-ink-faint" />
                      {fmtDateTime(report.updatedAt)}
                    </span>
                  }
                />
              </dl>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function VerificationResult({
  comparison,
  onRerun,
}: {
  comparison: Comparison
  onRerun: () => void
}) {
  const meta = VERDICT_META[comparison.verdict]
  const tone = meta.tone
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div
        className={
          'flex flex-wrap items-center gap-4 rounded-xl border p-4 ' +
          (tone === 'emerald'
            ? 'border-emerald/30 bg-emerald-soft'
            : tone === 'amber'
              ? 'border-amber/30 bg-amber-soft'
              : 'border-danger/30 bg-danger-soft')
        }
      >
        <div className="flex items-center gap-4">
          <ConfidenceMeter value={comparison.resolutionConfidence} label="Resolution" tone={tone} size={84} />
          <ConfidenceMeter value={comparison.similarity} label="Scene match" tone="civic" size={84} />
        </div>
        <div className="min-w-[180px] flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">Final verdict</p>
          <p
            className={
              'text-[20px] font-extrabold ' +
              (tone === 'emerald' ? 'text-emerald-ink' : tone === 'amber' ? 'text-amber-ink' : 'text-danger-ink')
            }
          >
            {meta.label}
          </p>
          <button onClick={onRerun} className="mt-1 text-[11.5px] font-semibold text-ink-soft hover:text-navy">
            Run verification again
          </button>
        </div>
      </div>

      <div className="rounded-xl border-l-4 border-navy bg-canvas p-4">
        <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">AI explanation</p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink">{comparison.explanation}</p>
        <p className="mt-2 text-[11px] text-ink-faint">
          {comparison.model} · {fmtDateTime(comparison.analyzedAt)}
        </p>
      </div>
    </motion.div>
  )
}

function Meta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-2.5">
      <dt className="text-ink-faint">{label}</dt>
      <dd className="text-right font-medium text-ink">{value}</dd>
    </div>
  )
}
