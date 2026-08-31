import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  Camera,
  Clock,
  Crosshair,
  Gauge,
  HelpCircle,
  ListChecks,
  MapPin,
  RefreshCw,
  RotateCcw,
  ScanEye,
  Sparkles,
} from 'lucide-react'
import { useStore } from '@/data/store'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useLocality } from '@/context/LocationContext'
import { useDemoData } from '@/lib/useDemoData'
import type { Detection, GeoPoint, ImageSource, IssueCategory, SafetyKind, Severity } from '@/types'
import { CATEGORY_META, CATEGORY_ORDER, SAFETY_KIND_META, SAFETY_KIND_ORDER, SEVERITY_META } from '@/lib/catalog'
import { analyzeIssue, DETECTION_STAGES, DETECTION_MODEL } from '@/lib/ai'
import { estimateRegions } from '@/lib/imageRegions'
import { imageStats, regularityScore } from '@/lib/imageForensics'
import { civicScene } from '@/lib/placeholders'
import { getCurrentLocation } from '@/lib/geo'
import { cn, fmtCoords, fmtDateTime, shortId } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { SeverityBadge } from '@/components/ui/Badge'
import { FileDropzone } from '@/components/ui/FileDropzone'
import { AnalyzingOverlay } from '@/components/ui/AnalyzingOverlay'
import { BoundingBoxes } from '@/components/ui/BoundingBoxes'
import { ConfidenceMeter } from '@/components/ui/ConfidenceMeter'
import { AuthenticityPanel } from '@/components/ui/AuthenticityPanel'
import { DetectionPipeline } from '@/components/ui/DetectionPipeline'
import { Disclosure } from '@/components/ui/Disclosure'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'

const TOUR_KEY = 'thirdeye:tour:report:v1'

const REPORT_STEPS: WalkStep[] = [
  {
    icon: <Camera className="h-5 w-5" />,
    title: 'Add a photo of the issue',
    body: "Use your camera or upload a picture. No photo handy? Tap 'Use a sample scene' and Third Eye fills in the category, title and description for you, so you can watch the whole flow first.",
  },
  {
    icon: <MapPin className="h-5 w-5" />,
    title: 'Location and time are automatic',
    body: 'Third Eye records where and when the photo was taken. You never type an address or a timestamp.',
  },
  {
    icon: <ListChecks className="h-5 w-5" />,
    title: 'Pick a category and a short title',
    body: 'Choose what kind of issue it is and give it a title. You do not set how serious it is, the AI grades severity from the photo.',
  },
  {
    icon: <ScanEye className="h-5 w-5" />,
    title: 'Submit and let the AI work',
    body: 'Third Eye checks the photo is genuine, locates the defect, and grades how serious it is. Later, nearby citizens confirm with one tap once it has been fixed.',
  },
]

interface FormValues {
  title: string
  description: string
  safetyKind: SafetyKind
}

/** severity when there is no photo to grade — inferred from the hazard type */
const SAFETY_SEVERITY: Record<SafetyKind, Severity> = {
  fire: 'high',
  gas_leak: 'high',
  flooding: 'high',
  fallen_tree: 'high',
  accident: 'high',
  accident_zone: 'high',
  road_obstruction: 'medium',
  road_closure: 'medium',
  unsafe_construction: 'medium',
  crowd: 'medium',
  public_disturbance: 'medium',
}

type Phase = 'form' | 'analyzing' | 'result'

/** Pre-written details so the sample scene is a guided walk-through, not a form to fill. */
const SAMPLE_PRESETS: Record<IssueCategory, { title: string; description: string }> = {
  pothole: {
    title: 'Deep pothole on the main road',
    description:
      'Large pothole in the left lane near the bus stop. It gets worse after rain and two wheelers keep swerving around it into moving traffic.',
  },
  damaged_road: {
    title: 'Road surface cracked and breaking up',
    description:
      'The surface has cracked across most of the lane and loose chunks are coming out. It feels rough and unsafe at speed.',
  },
  garbage: {
    title: 'Garbage dumped on the footpath',
    description:
      'Waste has been piling up by the kerb for several days. It is spilling onto the walkway and starting to smell.',
  },
  waterlogging: {
    title: 'Water logging across the road',
    description:
      'This stretch floods after rain and the water stays for hours. Vehicles slow to a crawl and the footpath is unusable.',
  },
  broken_streetlight: {
    title: 'Streetlight not working at night',
    description:
      'This light has been dead for over a week. The stretch is very dark after sunset and feels unsafe to walk.',
  },
  public_safety: {
    title: 'Fallen tree blocking the road',
    description:
      'A large branch has come down across both lanes after the wind. Vehicles cannot pass and people are walking around it into traffic.',
  },
  other: {
    title: 'Civic issue that needs a look',
    description: 'Something here needs attention from the ward team. Adding a photo and location so it can be triaged.',
  },
}

export default function ReportIssue() {
  const navigate = useNavigate()
  const { addReport, setDetection, setSeverity, reports } = useStore()
  const { user } = useAuth()
  const toast = useToast()

  const [image, setImage] = useState<string | null>(null)
  const [imageSource, setImageSource] = useState<ImageSource>('upload')
  const [sampleSeed, setSampleSeed] = useState<string | null>(null)
  const [marker, setMarker] = useState<{ x: number; y: number } | null>(null)
  const [markerSuggested, setMarkerSuggested] = useState(false)
  const [gridWarning, setGridWarning] = useState(false)
  const [pickedCats, setPickedCats] = useState<Set<IssueCategory>>(() => new Set(['pothole']))
  const [tourOpen, setTourOpen] = useState(false)
  const [location, setLocation] = useState<GeoPoint | null>(null)
  const [locating, setLocating] = useState(true)
  const [capturedAt, setCapturedAt] = useState<string>(() => new Date().toISOString())

  const [phase, setPhase] = useState<Phase>('form')
  const [stageIdx, setStageIdx] = useState(-1)
  const [detection, setLocalDetection] = useState<Detection | null>(null)
  const [severity, setLocalSeverity] = useState<Severity>('medium')
  const newReportId = useRef<string | null>(null)

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset: resetForm,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: { title: '', description: '', safetyKind: 'road_obstruction' },
  })
  const safetyKind = watch('safetyKind')
  // the first-picked category is the primary one (drives detection + severity)
  const category = [...pickedCats][0] ?? 'pothole'
  const extraCategories = [...pickedCats].filter((c) => c !== category)
  const canGoPhotoless = pickedCats.has('public_safety')
  const { strictCamera, authThreshold, detectionThreshold } = useLocality()
  const { hasDemoData } = useDemoData()

  const toggleCategory = (c: IssueCategory) =>
    setPickedCats((prev) => {
      const next = new Set(prev)
      if (next.has(c)) {
        if (next.size > 1) next.delete(c)
      } else {
        next.add(c)
      }
      return next
    })

  const fetchLocation = async () => {
    setLocating(true)
    const loc = await getCurrentLocation()
    setLocation(loc)
    setCapturedAt(new Date().toISOString())
    setLocating(false)
  }

  useEffect(() => {
    void fetchLocation()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // first visit: show the short walkthrough before they touch the form
  useEffect(() => {
    try {
      if (!localStorage.getItem(TOUR_KEY)) setTourOpen(true)
    } catch {
      /* ignore */
    }
  }, [])

  const closeTour = () => {
    setTourOpen(false)
    try {
      localStorage.setItem(TOUR_KEY, '1')
    } catch {
      /* ignore */
    }
  }

  const loadSample = () => {
    const seed = shortId(6)
    setSampleSeed(seed)
    setImageSource('sample')
    setImage(civicScene({ seed, category, condition: 'issue' }))
    // fill the form so the sample is a guided demo, not a blank form
    setValue('title', SAMPLE_PRESETS[category].title, { shouldValidate: true, shouldDirty: true })
    setValue('description', SAMPLE_PRESETS[category].description, { shouldDirty: true })
  }

  // keep the sample scene and its pre-filled details in step with the chosen category
  useEffect(() => {
    if (imageSource !== 'sample' || !sampleSeed || phase !== 'form') return
    setImage(civicScene({ seed: sampleSeed, category, condition: 'issue' }))
    setValue('title', SAMPLE_PRESETS[category].title, { shouldValidate: true, shouldDirty: true })
    setValue('description', SAMPLE_PRESETS[category].description, { shouldDirty: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category])

  const clearImage = () => {
    setImage(null)
    setImageSource('upload')
    setSampleSeed(null)
    setMarker(null)
    setMarkerSuggested(false)
    setGridWarning(false)
  }

  // full reset back to a blank form (used by "Report another" on the result)
  const resetAll = () => {
    clearImage()
    setPhase('form')
    setStageIdx(-1)
    setLocalDetection(null)
    setLocalSeverity('medium')
    setPickedCats(new Set(['pothole']))
    newReportId.current = null
    resetForm({ title: '', description: '', safetyKind: 'road_obstruction' })
  }

  // leave the sample walk-through and go back to a blank report
  const backToReporting = () => {
    clearImage()
    setValue('title', '', { shouldValidate: false, shouldDirty: false })
    setValue('description', '', { shouldDirty: false })
  }

  // when a real photo is added, pre-place a suggested marker from the on-device
  // saliency pass so the reporter can accept or nudge it instead of hunting.
  const suggestMarker = async (dataUrl: string) => {
    setGridWarning(false)
    try {
      // Pothole and road damage cannot be told apart from a drain grate, a
      // grille or a round manhole cover without a trained detector. For these
      // two categories the app never auto-marks a spot: the reporter taps the
      // real defect. If the surface reads as a regular structure, say so.
      if (category === 'pothole' || category === 'damaged_road') {
        const s = await imageStats(dataUrl)
        if (s && regularityScore(s) >= 0.5) setGridWarning(true)
        return
      }
      const regions = await estimateRegions(dataUrl, category, 'suggest', 1)
      if (regions.length) {
        const r = regions[0]
        setMarker({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
        setMarkerSuggested(true)
      }
    } catch {
      /* leave it to a manual tap */
    }
  }

  const onSubmit = async (v: FormValues) => {
    if (!location) return

    // photoless safety alert — no image to analyse, held as an unverified report
    if (!image) {
      if (!canGoPhotoless) return
      const sev = SAFETY_SEVERITY[v.safetyKind] ?? 'medium'
      const report = addReport({
        title: v.title,
        category,
        extraCategories: extraCategories.length ? extraCategories : undefined,
        description: v.description || undefined,
        severity: sev,
        location,
        beforeImage: '',
        safetyKind: v.safetyKind,
        unverified: true,
        reporter: { name: user?.name ?? 'Citizen', email: user?.email ?? 'citizen@thirdeye.city' },
      })
      newReportId.current = report.id
      setLocalDetection(null)
      setLocalSeverity(sev)
      setPhase('result')
      toast.info(
        'Safety alert sent',
        'Shown as an unverified citizen report. It is trusted once nearby people report the same, or once a photo is added.',
      )
      return
    }

    const report = addReport({
      title: v.title,
      category,
      extraCategories: extraCategories.length ? extraCategories : undefined,
      description: v.description || undefined,
      severity: 'medium', // placeholder — the AI grade below replaces it
      location,
      beforeImage: image,
      imageSource,
      isSample: imageSource === 'sample',
      safetyKind: pickedCats.has('public_safety') ? v.safetyKind : undefined,
      reporter: { name: user?.name ?? 'Citizen', email: user?.email ?? 'citizen@thirdeye.city' },
    })
    newReportId.current = report.id
    setPhase('analyzing')
    setStageIdx(0)

    const result = await analyzeIssue({
      seed: report.id,
      category,
      imageSource,
      imageData: image,
      sceneSeed: imageSource === 'sample' && sampleSeed ? sampleSeed : undefined,
      location: location ?? undefined,
      priorReports: reports
        .filter((r) => r.id !== report.id && r.status !== 'resolved')
        .map((r) => ({
          category: r.category,
          location: r.location,
          flagged: r.detection?.authenticity?.verdict === 'review',
        })),
      priorHashes: reports
        .filter((r) => r.id !== report.id && r.detection?.authenticity?.phash)
        .map((r) => ({ hash: r.detection!.authenticity!.phash as string, ref: r.id })),
      authThreshold,
      detectionThreshold,
      relaxed: hasDemoData,
      marker: imageSource !== 'sample' ? marker : null,
      markerAuto: markerSuggested,
      onStage: (i) => setStageIdx(i),
    })
    setStageIdx(DETECTION_STAGES.length)
    setDetection(report.id, result)
    setLocalDetection(result)
    setLocalSeverity(result.severity ?? 'medium')
    await new Promise((r) => setTimeout(r, 400))
    setPhase('result')
    if (result.authenticity?.verdict === 'review') {
      const f = result.authenticity.signals.filter((s) => s.flag).map((s) => s.flag as string)
      const list =
        f.length === 0
          ? ''
          : f.length === 1
            ? `${f[0]}. `
            : `${f.slice(0, -1).join(', ')} and ${f[f.length - 1]}. `
      toast.info(
        `Held for review · authenticity ${result.authenticity.score}/100`,
        `${list}It is in the Pending Authenticity Review queue and will not appear on the public map, in analytics or in alerts until a reviewer clears it.`,
      )
    } else {
      toast.success(
        `Report submitted · authenticity ${result.authenticity?.score ?? 100}/100`,
        `${report.id} · analysis complete`,
      )
    }
  }

  const overrideSeverity = (s: Severity) => {
    setLocalSeverity(s)
    if (newReportId.current) setSeverity(newReportId.current, s)
  }

  return (
    <div className="space-y-6">
      <Walkthrough
        open={tourOpen}
        onClose={closeTour}
        steps={REPORT_STEPS}
        title="Reporting an issue"
        finishLabel="Start reporting"
      />

      <PageHeader
        title="Report a civic issue"
        description="Capture or upload a photo. Location and time are recorded automatically, then Third Eye checks the image and grades it."
        actions={
          <>
            {image && (
              <button
                onClick={resetAll}
                className="flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-[12.5px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {phase === 'result' ? 'Report another' : 'Start over'}
              </button>
            )}
            <button
              onClick={() => setTourOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-[12.5px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
            >
              <HelpCircle className="h-3.5 w-3.5" /> How it works
            </button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        {/* Left: capture + analysis */}
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Evidence photo"
              subtitle={image ? 'This image will be analysed on submit' : 'Upload, drag and drop, or use your camera'}
              action={
                image && phase === 'form' ? (
                  <button
                    onClick={clearImage}
                    className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft hover:border-danger hover:text-danger"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Choose a different photo
                  </button>
                ) : image && phase === 'result' ? (
                  <button
                    onClick={resetAll}
                    className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Report another
                  </button>
                ) : null
              }
            />
            <div className="p-4">
              {!image && phase !== 'form' ? (
                <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-line bg-canvas/50 px-6 py-12 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-soft text-amber-ink">
                    <Sparkles className="h-6 w-6" />
                  </span>
                  <p className="mt-3 text-[14px] font-bold text-ink">Sent without a photo</p>
                  <p className="mt-1 max-w-xs text-[12px] leading-relaxed text-ink-soft">
                    Shown as an unverified citizen report. Add a photo from the report page any time to
                    have it analysed and verified.
                  </p>
                </div>
              ) : !image ? (
                <div className="space-y-3">
                  <FileDropzone
                    onImage={(d, src) => {
                      setImage(d)
                      setImageSource(src)
                      setMarker(null)
                      setMarkerSuggested(false)
                      void suggestMarker(d)
                    }}
                    label="Add a photo of the issue"
                    cameraOnly={strictCamera}
                  />
                  <button
                    onClick={loadSample}
                    className="mx-auto flex items-center gap-1.5 text-[12px] font-semibold text-civic hover:underline"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> No photo handy? Use a sample scene
                  </button>
                  <p className="text-center text-[11px] text-ink-faint">
                    {canGoPhotoless
                      ? 'For an accident, fight or other emergency you can send this without a photo.'
                      : 'Photos taken with the app camera get the strongest authenticity score.'}
                  </p>
                </div>
              ) : (
                <div>
                  <div className="relative overflow-hidden rounded-xl border border-line bg-navy-900">
                    <div
                      className={cn(
                        'relative aspect-[3/2] w-full',
                        phase === 'form' && imageSource !== 'sample' && 'cursor-crosshair',
                      )}
                      onClick={
                        phase === 'form' && imageSource !== 'sample'
                          ? (e) => {
                              const r = e.currentTarget.getBoundingClientRect()
                              setMarker({
                                x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
                                y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
                              })
                              setMarkerSuggested(false)
                              setGridWarning(false)
                            }
                          : undefined
                      }
                    >
                      <img src={image} alt="Issue evidence" className="absolute inset-0 h-full w-full object-cover" />
                      {phase === 'result' && detection && <BoundingBoxes boxes={detection.boxes} />}
                      {phase === 'form' && marker && imageSource !== 'sample' && (
                        <>
                          <span
                            className={cn(
                              'pointer-events-none absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 bg-danger/10',
                              markerSuggested ? 'border-dashed border-amber' : 'border-danger',
                            )}
                            style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%` }}
                          />
                          <span
                            className={cn(
                              'pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(50%+34px)] whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-eyebrow text-white',
                              markerSuggested ? 'bg-amber-ink' : 'bg-danger',
                            )}
                            style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%` }}
                          >
                            {markerSuggested ? 'Suggested spot' : CATEGORY_META[category].detectLabel}
                          </span>
                        </>
                      )}
                      {phase === 'form' && !marker && imageSource !== 'sample' && (
                        <span className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center font-mono text-[10px] font-bold uppercase tracking-eyebrow text-white/70">
                          Tap the issue on the photo
                        </span>
                      )}
                      <AnalyzingOverlay
                        active={phase === 'analyzing'}
                        title="Checking and analysing the image"
                        model={DETECTION_MODEL}
                        stages={DETECTION_STAGES.map((s) => s.label)}
                        currentIndex={stageIdx}
                      />
                    </div>
                    <span className="absolute left-3 top-3 rounded-md bg-navy-900/70 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                      {imageSource === 'camera'
                        ? 'App camera'
                        : imageSource === 'sample'
                          ? 'Sample scene'
                          : 'Uploaded file'}
                    </span>
                  </div>
                  {phase === 'form' && imageSource !== 'sample' && gridWarning && !marker && (
                    <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber/40 bg-amber-soft/60 px-3 py-2 text-[11.5px] leading-relaxed text-amber-ink">
                      <span className="mt-0.5 shrink-0">⚠</span>
                      <span>
                        This reads as a regular structure, most likely a drain grate, a grille or a
                        round manhole cover, not a {CATEGORY_META[category].detectLabel.toLowerCase()}. If there
                        is a real {CATEGORY_META[category].detectLabel.toLowerCase()} in the frame, tap it on the
                        photo. Otherwise pick a different category or photo.
                      </span>
                    </div>
                  )}
                  {phase === 'form' && imageSource !== 'sample' && (
                    <p className="mt-2 flex items-center justify-between gap-2 text-[11px] text-ink-faint">
                      <span
                        className={cn(
                          marker && !markerSuggested && 'font-semibold text-danger-ink',
                          markerSuggested && 'font-semibold text-amber-ink',
                        )}
                      >
                        {markerSuggested
                          ? 'Suggested spot placed. Tap the photo to move it to the real issue.'
                          : marker
                            ? '✓ Marked. The report will point to this spot.'
                            : 'Tap the photo to mark where the issue is.'}
                      </span>
                      {marker && (
                        <button
                          type="button"
                          onClick={() => {
                            setMarker(null)
                            setMarkerSuggested(false)
                          }}
                          className="font-semibold text-ink-faint hover:text-danger"
                        >
                          Clear
                        </button>
                      )}
                    </p>
                  )}
                  {phase === 'result' && detection && detection.boxes.length > 0 && (
                    <p className="mt-2 text-[11px] text-ink-faint">
                      {imageSource === 'sample'
                        ? 'Marked regions map to the defects in the sample scene.'
                        : marker
                          ? 'The box is where you marked the issue.'
                          : 'Regions are estimated from image contrast and texture. They are a guide, not an exact outline.'}
                    </p>
                  )}
                  {imageSource === 'sample' && phase === 'form' && (
                    <div className="mt-3 rounded-xl bg-civic/10 p-3">
                      <div className="flex items-start gap-2">
                        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-civic" />
                        <p className="text-[11.5px] leading-relaxed text-navy">
                          This is a sample scene to show you the flow. Category, title and description
                          are filled in for you. Press{' '}
                          <span className="font-semibold">Submit and analyse</span> to watch Third Eye
                          check the image and grade it.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={backToReporting}
                        className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-civic hover:underline"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" /> Back to reporting my own issue
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Card>

          {phase === 'result' && detection && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4"
            >
              {/* ── STAGE 1 · Detection & Classification ── */}
              <Card>
                <CardHeader
                  title="Stage 1 · Detection & classification"
                  icon={<Sparkles className="h-[18px] w-[18px]" />}
                  subtitle={detection.model}
                />
                {detection.issueFound === false ? (
                  <div className="flex items-start gap-3 border-t border-emerald/30 bg-emerald-soft/50 p-5">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald text-white">
                      ✓
                    </span>
                    <div>
                      <p className="text-[15px] font-extrabold text-emerald-ink">
                        No civic issue detected
                      </p>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-soft">
                        {detection.notes[0] ??
                          'The area appears normal. Tap the photo on the left to point at an issue if there is one.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
                      <ConfidenceMeter
                        value={detection.detectionConfidence ?? detection.confidence}
                        label="Confidence"
                        tone="civic"
                      />
                      <div className="flex-1">
                        <p className="flex items-center gap-2 text-[16px] font-extrabold text-danger">
                          <span className="h-2.5 w-2.5 rounded-full bg-danger" />
                          {CATEGORY_META[detection.category].detectLabel.toUpperCase()}
                        </p>
                        <ul className="mt-2 space-y-1.5">
                          {detection.notes.map((n, i) => (
                            <li
                              key={i}
                              className="flex gap-2 text-[12.5px] leading-relaxed text-ink-soft"
                            >
                              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-faint" />
                              {n}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line px-5 py-3">
                      <SeverityBadge severity={severity} />
                      <span className="text-[11.5px] font-medium text-ink-faint">Override:</span>
                      {(Object.keys(SEVERITY_META) as Severity[]).map((sv) => (
                        <button
                          key={sv}
                          onClick={() => overrideSeverity(sv)}
                          className={
                            'rounded-lg border px-2 py-0.5 text-[11px] font-semibold capitalize transition ' +
                            (severity === sv
                              ? 'border-navy bg-navy-50 text-navy'
                              : 'border-line text-ink-soft hover:border-civic')
                          }
                        >
                          {SEVERITY_META[sv].label}
                        </button>
                      ))}
                    </div>
                    {(detection.facts?.length || detection.severityRationale) && (
                      <Disclosure title="Analysis details" summary={`${detection.facts?.length ?? 0} metrics`}>
                        {detection.facts && detection.facts.length > 0 && (
                          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
                            {detection.facts.map((f) => (
                              <div key={f.label} className="bg-paper px-4 py-3">
                                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-faint">
                                  {f.label}
                                </p>
                                <p className="mt-0.5 text-[13px] font-bold text-ink">{f.value}</p>
                              </div>
                            ))}
                          </div>
                        )}
                        {detection.severityRationale && (
                          <p className="mt-3 flex gap-2 text-[12.5px] leading-relaxed text-ink-soft">
                            <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0 text-civic" />
                            {detection.severityRationale}
                          </p>
                        )}
                      </Disclosure>
                    )}
                  </>
                )}
              </Card>

              <DetectionPipeline />

              {/* ── STAGE 2 · Authenticity Analysis (separate layer) ── */}
              {detection.authenticity && (
                <Card>
                  <CardHeader
                    title="Stage 2 · Authenticity analysis"
                    icon={<ScanEye className="h-[18px] w-[18px]" />}
                    subtitle="A separate verification layer. It never changes the Stage 1 result above."
                  />
                  <div className="p-4">
                    <AuthenticityPanel check={detection.authenticity} />
                  </div>
                </Card>
              )}

              <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <p className="text-[12px] text-ink-soft">
                  Report <span className="font-semibold text-ink">{newReportId.current}</span> created
                  and queued for triage.
                </p>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={resetAll}>
                    <RotateCcw className="h-3.5 w-3.5" /> Report another
                  </Button>
                  <Button size="sm" onClick={() => navigate(`/reports/${newReportId.current}`)}>
                    Open full report
                  </Button>
                </div>
              </Card>
            </motion.div>
          )}

          {phase === 'result' && !detection && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <Card>
                <div className="flex items-start gap-3 p-5">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-soft text-amber-ink">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[14px] font-bold text-ink">Safety alert sent as an unverified report</p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
                      Report <span className="font-semibold text-ink">{newReportId.current}</span> is on
                      the map with your location and time. It is not counted in ward analytics until
                      nearby citizens report the same thing, or you add a photo.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5">
                  <Button size="sm" variant="secondary" onClick={resetAll}>
                    <RotateCcw className="h-3.5 w-3.5" /> Report another
                  </Button>
                  <Button size="sm" onClick={() => navigate(`/reports/${newReportId.current}`)}>
                    Open full report
                  </Button>
                </div>
              </Card>
            </motion.div>
          )}
        </div>

        {/* Right: metadata form */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Card>
            <CardHeader title="Captured automatically" icon={<Crosshair className="h-[18px] w-[18px]" />} />
            <div className="space-y-3 p-5">
              <div className="flex items-start gap-3 rounded-xl bg-canvas p-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-civic" />
                <div className="min-w-0 flex-1">
                  {locating ? (
                    <p className="text-[12.5px] text-ink-soft">Acquiring GPS fix…</p>
                  ) : location ? (
                    <>
                      <p className="text-[12.5px] font-semibold text-ink">{location.label}</p>
                      <p className="text-[11.5px] tabular-nums text-ink-soft">
                        {fmtCoords(location.lat, location.lng)}
                        {location.accuracy ? ` · ±${Math.round(location.accuracy)} m` : ''}
                      </p>
                    </>
                  ) : (
                    <p className="text-[12.5px] text-danger">Location unavailable</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={fetchLocation}
                  className="rounded-md p-1.5 text-ink-faint hover:bg-paper hover:text-navy"
                  aria-label="Refresh location"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${locating ? 'animate-spin' : ''}`} />
                </button>
              </div>
              <div className="flex items-center gap-3 rounded-xl bg-canvas p-3">
                <Clock className="h-4 w-4 shrink-0 text-civic" />
                <p className="text-[12.5px] font-semibold text-ink">{fmtDateTime(capturedAt)}</p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Issue details" />
            <div className="space-y-4 p-5">
              <div>
                <span className="label">
                  Category
                  <span className="ml-1.5 font-normal text-ink-faint">
                    pick one or more · {pickedCats.size} selected
                  </span>
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {CATEGORY_ORDER.map((c) => {
                    const on = pickedCats.has(c)
                    const primary = category === c && pickedCats.size > 1
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => toggleCategory(c)}
                        className={
                          'relative rounded-xl border px-3 py-2.5 text-left text-[12.5px] font-semibold transition ' +
                          (on
                            ? 'border-navy bg-navy-50 text-navy'
                            : 'border-line bg-paper text-ink-soft hover:border-civic')
                        }
                      >
                        {on && (
                          <span className="absolute right-2 top-2 text-[11px] text-navy">
                            {primary ? '★' : '✓'}
                          </span>
                        )}
                        {CATEGORY_META[c].label}
                        <span className="mt-0.5 block text-[10.5px] font-normal text-ink-faint">
                          {CATEGORY_META[c].blurb}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {pickedCats.has('public_safety') && (
                <div>
                  <span className="label">Safety hazard type</span>
                  <div className="flex flex-wrap gap-1.5">
                    {SAFETY_KIND_ORDER.map((k) => {
                      const on = safetyKind === k
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setValue('safetyKind', k)}
                          className={
                            'rounded-pill border px-2.5 py-1 text-[11.5px] font-semibold transition ' +
                            (on
                              ? 'border-danger bg-danger-soft text-danger-ink'
                              : 'border-line text-ink-soft hover:border-civic')
                          }
                        >
                          {SAFETY_KIND_META[k].icon} {SAFETY_KIND_META[k].label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="label" htmlFor="title">Title</label>
                <input
                  id="title"
                  className="field"
                  placeholder="e.g. Deep pothole near the bus stop"
                  {...register('title', { required: true, minLength: 6 })}
                />
                {errors.title && <p className="mt-1 text-[11.5px] text-danger">Give the issue a short title (6+ characters).</p>}
              </div>

              <div>
                <label className="label" htmlFor="description">Description <span className="font-normal text-ink-faint">(optional)</span></label>
                <textarea
                  id="description"
                  rows={3}
                  className="field resize-none"
                  placeholder="Anything that helps the ward team locate and prioritise this."
                  {...register('description')}
                />
              </div>

              <div className="flex items-start gap-2 rounded-xl bg-navy-50 p-3">
                <Gauge className="mt-0.5 h-4 w-4 shrink-0 text-navy" />
                <p className="text-[11.5px] leading-relaxed text-navy">
                  Severity is graded automatically from the image after you submit. You can override
                  it on the result.
                </p>
              </div>
            </div>
            <div className="border-t border-line p-4">
              <Button
                type="submit"
                block
                size="lg"
                loading={phase === 'analyzing'}
                disabled={(!image && !canGoPhotoless) || !location || phase !== 'form'}
              >
                {phase === 'analyzing'
                  ? 'Analysing…'
                  : phase === 'result'
                    ? 'Submitted'
                    : image
                      ? 'Submit and analyse'
                      : 'Send safety alert without a photo'}
              </Button>
              {!image && !canGoPhotoless && (
                <p className="mt-2 text-center text-[11.5px] text-ink-faint">Add a photo to continue.</p>
              )}
              {!image && canGoPhotoless && (
                <p className="mt-2 text-center text-[11.5px] leading-relaxed text-ink-faint">
                  No time for a photo? Send it now with your location and time. It shows as an
                  <span className="font-semibold text-amber-ink"> unverified citizen report</span> until
                  nearby people report the same or you add a photo.
                </p>
              )}
            </div>
          </Card>
        </form>
      </div>
    </div>
  )
}
