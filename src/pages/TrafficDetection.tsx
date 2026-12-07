import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, Clapperboard, FileVideo, Loader2, RotateCcw, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { useStore } from '@/data/store'
import { useToast } from '@/context/ToastContext'
import { useAuth } from '@/context/AuthContext'
import { useLocality } from '@/context/LocationContext'
import { useDemoData } from '@/lib/useDemoData'
import { analyzeTraffic, TRAFFIC_STAGES, TRAFFIC_MODEL } from '@/lib/ai'
import { warmUpDetector } from '@/lib/vehicleDetect'
import { trafficClip, trafficPoster } from '@/lib/placeholders'
import { putSampleAnalysis, putVideo } from '@/lib/mediaCache'
import { cn, fmtRelative, fmtSeconds, shortId, trafficId } from '@/lib/utils'
import type { TrafficAnalysis, ViolationType } from '@/types'
import { VIOLATION_META } from '@/lib/catalog'
import { AiError, aiAvailable, failureText } from '@/lib/aiDetect'
import { fittedStyle, useImageRatio } from '@/components/ui/FittedImage'
import { prefetchForensicCues } from '@/lib/forensicAi'
import {
  detectTrafficViolations,
  TRAFFIC_AI_MIN_CONFIDENCE,
  type AiTrafficFinding,
  type AiTrafficScene,
} from '@/lib/trafficAi'
import { ruleCitation } from '@/data/trafficRules'

type TrafficAiState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'done'; scene: AiTrafficScene }
  | { status: 'ignored' }
  | { status: 'unavailable' | 'error'; message: string }

const TRAFFIC_AI_FAILURE = {
  unavailable:
    'AI reading is not switched on for this app yet, so nothing was detected. Pick the violation yourself below, and tap it on the image.',
  too_large: 'This image is too large for AI reading. Try a smaller one, or pick the violation yourself.',
  rate_limited: 'AI reading is busy right now. Try again in a minute, or pick the violation yourself.',
  refused: 'The AI declined to look at this image. Pick the violation yourself below.',
  failed: 'AI reading could not process this image. Pick the violation yourself below.',
} as const

/** the violations a citizen can plausibly tag from a single photo or short clip */
const TAGGABLE: ViolationType[] = [
  'seatbelt',
  'helmet',
  'triple_riding',
  'mobile_use',
  'signal_jump',
  'wrong_side',
  'wrong_lane',
  'illegal_parking',
  'no_entry',
  'overloading',
  'stop_line',
  'bus_lane',
  'footpath_driving',
  'plate_issue',
]
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { AnalyzingOverlay } from '@/components/ui/AnalyzingOverlay'
import { Disclosure } from '@/components/ui/Disclosure'
import { EmptyState } from '@/components/ui/EmptyState'

export default function TrafficDetection() {
  const navigate = useNavigate()
  const toast = useToast()
  const { traffic, addTraffic, removeTraffic } = useStore()
  const { authThreshold } = useLocality()
  const { hasDemoData } = useDemoData()
  const { user } = useAuth()
  const [picked, setPicked] = useState<Set<ViolationType>>(new Set())
  const [note, setNote] = useState('')
  const [marker, setMarker] = useState<{ x: number; y: number } | null>(null)
  const [ai, setAi] = useState<TrafficAiState>({ status: 'idle' })
  const aiRun = useRef(0)
  // findings the AI was unsure about that the reporter chose to add anyway
  const [accepted, setAccepted] = useState<Set<string>>(new Set())
  /** shown as part of the report: confident enough, or added by hand */
  const isShown = (f: AiTrafficFinding) => f.confidence >= TRAFFIC_AI_MIN_CONFIDENCE || accepted.has(f.rule.id)
  /** also has a violation type the app can file */
  const isUsed = (f: AiTrafficFinding) => isShown(f) && !!f.appType
  const [aiAvail, setAiAvail] = useState<boolean | null>(null)
  useEffect(() => {
    void aiAvailable().then(setAiAvail)
  }, [])

  const [video, setVideo] = useState<{
    url: string
    name: string
    duration: number
    kind: 'video' | 'image' | 'sample'
  } | null>(null)

  // boxes are fractions of the original still, so the preview must be exactly the still's shape
  const stillShape = useImageRatio(video?.kind === 'image' ? video.url : null)

  // sample analyses live in memory only — never let them into the record
  const clips = traffic.filter((t) => !t.isSample && !/^junction-sample-/i.test(t.fileName))
  const [analyzing, setAnalyzing] = useState(false)
  const [stageIdx, setStageIdx] = useState(-1)
  const [camOpen, setCamOpen] = useState(false)
  const [camError, setCamError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const camVideoRef = useRef<HTMLVideoElement | null>(null)
  const camStreamRef = useRef<MediaStream | null>(null)
  // a blob handed to the media cache must outlive this page — don't revoke it
  const committedUrl = useRef<string | null>(null)

  useEffect(() => {
    return () => {
      if (video?.url.startsWith('blob:') && video.url !== committedUrl.current) {
        URL.revokeObjectURL(video.url)
      }
    }
  }, [video])

  // start pulling the on-device object model while the reporter picks a file
  useEffect(() => {
    warmUpDetector()
  }, [])

  const stopCam = () => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop())
    camStreamRef.current = null
  }
  useEffect(() => () => stopCam(), [])

  // wire the stream to the <video> the instant it mounts
  const attachCamVideo = (node: HTMLVideoElement | null) => {
    camVideoRef.current = node
    if (node && camStreamRef.current && node.srcObject !== camStreamRef.current) {
      node.srcObject = camStreamRef.current
      void node.play().catch(() => {})
    }
  }

  const startCam = async () => {
    setCamError(null)
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCamError(
        'The camera needs HTTPS. It works on localhost and on the deployed site, but not over a plain http:// address. Use Browse files, or open the deployed URL.',
      )
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      camStreamRef.current = stream
      setCamOpen(true)
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ''
      setCamError(
        name === 'NotAllowedError'
          ? 'Camera permission was blocked. Allow it in the browser address bar, then try again.'
          : name === 'NotFoundError'
            ? 'No camera was found on this device. Use Browse files instead.'
            : name === 'NotReadableError'
              ? 'The camera is already in use by another app. Close it and try again.'
              : 'Could not start the camera. Use Browse files instead.',
      )
    }
  }

  const snapFrame = () => {
    const v = camVideoRef.current
    if (!v) return
    const w = v.videoWidth || 1280
    const h = v.videoHeight || 720
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    c.getContext('2d')?.drawImage(v, 0, 0, w, h)
    c.toBlob(
      (blob) => {
        if (!blob) return
        stopCam()
        setCamOpen(false)
        handleFile(
          new File([blob], `junction-capture-${shortId(4)}.jpg`, { type: 'image/jpeg' }),
        )
      },
      'image/jpeg',
      0.9,
    )
  }

  // Read the photo against the traffic rules list. It only ever adds possible
  // violations for an officer to confirm, and the reporter can still tag by hand.
  const runAi = async (dataUrl?: string) => {
    if (!dataUrl) return
    const run = ++aiRun.current
    setAi({ status: 'running' })
    try {
      const scene = await detectTrafficViolations(dataUrl)
      if (run !== aiRun.current) return
      setAi({ status: 'done', scene })
      const usable = scene.findings.filter((f) => f.confidence >= TRAFFIC_AI_MIN_CONFIDENCE && f.appType)
      if (usable.length)
        setPicked((prev) => {
          const next = new Set(prev)
          for (const f of usable) next.add(f.appType as ViolationType)
          return next
        })
    } catch (e) {
      if (run !== aiRun.current) return
      const kind = e instanceof AiError ? e.kind : 'failed'
      setAi({
        status: kind === 'unavailable' ? 'unavailable' : 'error',
        message: failureText(TRAFFIC_AI_FAILURE[kind], e),
      })
    }
  }
  const resetAi = () => {
    aiRun.current++
    setAccepted(new Set())
    setAi({ status: 'idle' })
  }

  const handleFile = (file?: File) => {
    if (!file) return
    const isVideo = file.type.startsWith('video/')
    const isImage = file.type.startsWith('image/')
    if (!isVideo && !isImage) {
      toast.error('Unsupported file', 'Upload a video clip, or an image / screenshot of a junction.')
      return
    }
    if (file.size > 60 * 1024 * 1024) {
      toast.error('File too large', 'Keep it under 60 MB.')
      return
    }
    const url = URL.createObjectURL(file)
    setMarker(null)
    setPicked(new Set())
    setNote('')
    resetAi()
    setVideo({
      url,
      name: file.name,
      duration: isVideo ? 20 : 8,
      kind: isVideo ? 'video' : 'image',
    })
    // a still is read right away. A clip is read from the frame the reporter pauses on.
    if (isImage) {
      // the authenticity read runs in the background on its own, apart from the violation AI
      void prefetchForensicCues(url)
      void runAi(url)
    }
  }

  // an uploaded clip is read automatically: jump to a frame about a third of the way in and read that one
  const autoRead = useRef(false)
  const onLoadedMeta = () => {
    const v = videoRef.current
    const d = v?.duration
    if (d && isFinite(d)) setVideo((cur) => (cur ? { ...cur, duration: Math.min(45, Math.round(d)) } : cur))
    if (v && d && isFinite(d) && aiAvail) {
      autoRead.current = true
      v.currentTime = Math.min(d * 0.35, 12)
    }
  }
  const onSeeked = () => {
    if (!autoRead.current) return
    autoRead.current = false
    void runAi(grabFrame())
  }

  const loadSample = () => {
    setVideo({
      url: `sample:${shortId(5)}`,
      name: `junction-sample-${shortId(4)}.mp4`,
      duration: 22,
      kind: 'sample',
    })
  }

  // a still to run region estimation against — the uploaded image itself, or the
  // current frame of the uploaded clip
  const grabFrame = (): string | undefined => {
    if (!video || video.kind === 'sample') return undefined
    if (video.kind === 'image') return video.url
    const v = videoRef.current
    if (!v || !v.videoWidth) return undefined
    try {
      const c = document.createElement('canvas')
      c.width = v.videoWidth
      c.height = v.videoHeight
      c.getContext('2d')?.drawImage(v, 0, 0)
      return c.toDataURL('image/jpeg', 0.7)
    } catch {
      return undefined
    }
  }

  const run = async () => {
    if (!video) return
    const isSample = video.kind === 'sample'
    setAnalyzing(true)
    setStageIdx(0)
    const result = await analyzeTraffic({
      seed: video.name + video.duration,
      durationSeconds: video.duration,
      mode: isSample ? 'sample' : 'upload',
      frameData: grabFrame(),
      priorHashes: traffic
        .filter((t) => t.authenticity?.phash)
        .map((t) => ({ hash: t.authenticity!.phash as string, ref: t.id })),
      authThreshold,
      relaxed: hasDemoData,
      reportedViolations: [...picked],
      marker,
      aiFindings:
        ai.status === 'done'
          ? ai.scene.findings.filter(isUsed)
          : undefined,
      aiSignal: ai.status === 'done' ? ai.scene.signalState : undefined,
      onStage: (i) => setStageIdx(i),
    })
    setStageIdx(TRAFFIC_STAGES.length)
    const scene = result.vehicles.map((v) => ({
      vclass: v.vclass,
      box: { x: v.box.x, y: v.box.y, w: v.box.w, h: v.box.h },
      status: v.status,
      violation: v.violations[0]?.type,
      plate: v.plate?.number,
    }))
    const poster = trafficPoster(video.name, scene)

    let id: string
    if (isSample) {
      // samples are for learning the feature — show the result, never save it
      const analysis: TrafficAnalysis = {
        id: trafficId(),
        fileName: video.name,
        durationSeconds: video.duration,
        createdAt: new Date().toISOString(),
        status: 'complete',
        posterImage: poster,
        events: result.events,
        vehicles: result.vehicles,
        summary: result.summary,
        objects: result.objects,
        detection: result.detection,
        isSample: true,
      }
      putSampleAnalysis(analysis)
      id = analysis.id
    } else {
      const analysis = addTraffic({
        fileName: video.name,
        durationSeconds: video.duration,
        posterImage: poster,
        events: result.events,
        vehicles: result.vehicles,
        summary: result.summary,
        objects: result.objects,
        detection: result.detection,
        mediaKind: video.kind === 'image' ? 'image' : 'video',
        authenticity: result.authenticity,
        analysisUnavailable: result.analysisUnavailable,
        partialAnalysis: result.partialAnalysis,
        objectModel: result.objectModel,
        citizenReported: true,
        reportedViolations: [...picked],
        aiRead:
          ai.status === 'done' && ai.scene.findings.some(isShown)
            ? {
                model: ai.scene.model,
                sceneSummary: ai.scene.sceneSummary,
                findings: ai.scene.findings
                  .filter(isShown)
                  .map((f) => ({
                    ruleId: f.rule.id,
                    name: f.rule.name,
                    citation: ruleCitation(f.rule),
                    fine: f.rule.fine.first,
                    confidence: f.confidence,
                    evidence: f.evidence,
                  })),
              }
            : undefined,
        note: note.trim() || undefined,
        reporter: user ? { name: user.name, email: user.email } : undefined,
      })
      putVideo(analysis.id, video.url)
      committedUrl.current = video.url
      id = analysis.id
    }

    await new Promise((r) => setTimeout(r, 400))
    if (isSample) {
      const { violations, vehiclesDetected } = result.summary
      toast.success(
        'Sample analysed',
        violations === 0
          ? `${vehiclesDetected} vehicles detected · all compliant`
          : `${violations} violation${violations === 1 ? '' : 's'} across ${vehiclesDetected} vehicles`,
      )
    } else {
      const a = result.authenticity
      const held = a && a.verdict === 'review'
      const found = result.summary.vehiclesDetected
      toast[held ? 'info' : 'success'](
        held ? `Report filed, held for review · ${a!.score}/100` : 'Violation report filed',
        held
          ? 'The AI ran the authenticity check and the evidence did not pass, so it is in the Pending Authenticity Review queue for an officer.'
          : `${found} road user${found === 1 ? '' : 's'} detected on device${a ? ` · authenticity ${a.score}/100` : ''}${picked.size ? ` · ${picked.size} violation${picked.size === 1 ? '' : 's'} tagged` : ''}. Pending authority review.`,
      )
    }
    navigate(`/traffic/${id}`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Traffic"
        title="Traffic violation detection"
        description="Capture a frame with your camera, or upload a short junction clip or still. Third Eye tracks vehicles and riders, flags violations, and reads number plates for authority review."
      />

      <input
        ref={inputRef}
        type="file"
        accept="video/*,image/*"
        className="sr-only"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader
            title="Source clip"
            icon={<Clapperboard className="h-[18px] w-[18px]" />}
            action={
              video && !analyzing ? (
                <button
                  onClick={() => { setVideo(null); setMarker(null); setPicked(new Set()); setNote(""); resetAi() }}
                  className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-soft hover:text-navy"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Choose another
                </button>
              ) : null
            }
          />
          <div className="p-5">
            {camOpen ? (
              <div className="overflow-hidden rounded-card border border-line bg-navy-900">
                <div className="relative aspect-video w-full">
                  <video
                    ref={attachCamVideo}
                    playsInline
                    muted
                    autoPlay
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-4 rounded-lg border border-white/30" />
                  <button
                    onClick={() => {
                      stopCam()
                      setCamOpen(false)
                    }}
                    className="absolute right-3 top-3 rounded-full bg-black/40 p-1.5 text-white hover:bg-black/60"
                    aria-label="Close camera"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex items-center justify-center gap-3 bg-paper p-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      stopCam()
                      setCamOpen(false)
                    }}
                  >
                    Cancel
                  </Button>
                  <Button size="sm" onClick={snapFrame}>
                    <Camera className="h-4 w-4" /> Capture frame
                  </Button>
                </div>
              </div>
            ) : !video ? (
              <div className="space-y-3">
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    handleFile(e.dataTransfer.files?.[0])
                  }}
                  className="dropzone"
                >
                  <div className="dropzone-icon">
                    <FileVideo className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-[16px] font-semibold tracking-tight text-ink">Capture, upload or drop a junction clip</p>
                  <p className="mt-1 text-[12.5px] text-ink-soft">
                    Use your camera for a live frame, or an MP4/MOV/WebM clip (~30s) or a PNG/JPG still
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <Button size="sm" onClick={startCam}>
                      <Camera className="h-4 w-4" /> Use camera
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
                      <Upload className="h-4 w-4" /> Browse files
                    </Button>
                    <Button size="sm" variant="secondary" onClick={loadSample}>
                      <Sparkles className="h-4 w-4" /> Use sample clip
                    </Button>
                  </div>
                  {camError && <p className="mt-3 text-[12px] font-medium text-danger">{camError}</p>}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-xl border border-line bg-navy-900">
                  <div
                    className={cn(
                      'relative',
                      video.kind !== 'image' && 'aspect-video w-full',
                      video.kind === 'image' && !analyzing && 'cursor-crosshair',
                    )}
                    style={video.kind === 'image' ? fittedStyle(stillShape.ratio, 16 / 9) : undefined}
                    onClick={
                      video.kind === 'image' && !analyzing
                        ? (e) => {
                            const r = e.currentTarget.getBoundingClientRect()
                            setMarker({
                              x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
                              y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
                            })
                          }
                        : undefined
                    }
                  >
                    {video.kind === 'video' ? (
                      <video
                        ref={videoRef}
                        src={video.url}
                        controls
                        onLoadedMetadata={onLoadedMeta}
                        onSeeked={onSeeked}
                        className="absolute inset-0 h-full w-full object-contain"
                      />
                    ) : video.kind === 'image' ? (
                      <img
                        src={video.url}
                        alt="Uploaded junction frame"
                        onLoad={stillShape.onLoad}
                        className="absolute inset-0 h-full w-full object-contain"
                      />
                    ) : (
                      <img
                        src={trafficClip(video.name, [], video.duration)}
                        alt="Sample junction with vehicles and flagged violations"
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    )}
                    {video.kind !== 'video' && (
                      <span className="absolute left-3 top-3 rounded-md bg-navy-900/70 px-2 py-1 text-[11.5px] font-bold text-white">
                        {video.kind === 'image' ? 'Still frame' : 'Sample footage'}
                      </span>
                    )}
                    {video.kind === 'image' &&
                      !analyzing &&
                      ai.status === 'done' &&
                      ai.scene.findings
                        .filter(isShown)
                        .map((f, i) => (
                          <span
                            key={i}
                            className="pointer-events-none absolute rounded-md border-2 border-dashed border-amber bg-amber/10"
                            style={{
                              left: `${f.region.x * 100}%`,
                              top: `${f.region.y * 100}%`,
                              width: `${f.region.w * 100}%`,
                              height: `${f.region.h * 100}%`,
                            }}
                          >
                            <span className="absolute left-0 top-0 max-w-full truncate rounded-br bg-amber-ink px-1.5 py-0.5 text-[11.5px] font-bold text-white">
                              AI: {f.rule.app ? VIOLATION_META[f.rule.app].label : f.rule.name}
                            </span>
                          </span>
                        ))}
                    {marker && video.kind === 'image' && (
                      <>
                        <span
                          className="pointer-events-none absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 border-danger bg-danger/10"
                          style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%` }}
                        />
                        <span
                          className="pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(50%+34px)] whitespace-nowrap rounded bg-danger px-1.5 py-0.5 text-[11.5px] font-bold text-white"
                          style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%` }}
                        >
                          Violation here
                        </span>
                      </>
                    )}
                    {video.kind === 'image' && !analyzing && !marker && (
                      <span className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[11.5px] font-bold text-white/70">
                        Tap the violation on the image
                      </span>
                    )}
                    <AnalyzingOverlay
                      active={analyzing}
                      title="Analysing traffic clip"
                      model={TRAFFIC_MODEL}
                      stages={TRAFFIC_STAGES.map((s) => s.label)}
                      currentIndex={stageIdx}
                    />
                  </div>
                </div>
                {video.kind === 'sample' && (
                  <p className="text-[11.5px] leading-relaxed text-ink-soft">
                    A stand-in junction so you can see the flow: cars in both directions, a rider
                    going against traffic, and a vehicle parked on the crossing. Analysing it shows
                    how Third Eye tags each violation with a timestamp and plate.
                  </p>
                )}
                {video.kind !== 'sample' && (
                  <div className="space-y-3 rounded-lg border border-line bg-canvas/50 p-3">
                    <p className="text-[12px] leading-relaxed text-ink-soft">
                      <span className="font-bold text-ink">An on-device model finds the road
                      users.</span>{' '}
                      On submit it boxes every vehicle and person in your{' '}
                      {video.kind === 'image' ? 'image' : 'frame'} for real, and runs the authenticity
                      engine separately. When AI reading is on, the photo is also checked against
                      the India traffic rules list and anything it clearly sees is filled in
                      for you. Otherwise pick the violation below
                      {video.kind === 'image' ? ' and tap the rider or vehicle it applies to' : ''}.
                      An officer then confirms it.
                    </p>
                    {video.kind === 'image' && (
                      <div className="flex items-center justify-between gap-2 rounded-md border border-line bg-paper px-2.5 py-1.5 text-[11.5px]">
                        <span className={marker ? 'font-semibold text-danger-ink' : 'text-ink-soft'}>
                          {marker
                            ? '✓ Violation marked on the image'
                            : 'Tap the image above to mark where the violation is'}
                        </span>
                        {marker && (
                          <button
                            type="button"
                            onClick={() => setMarker(null)}
                            className="font-semibold text-ink-faint hover:text-danger"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}
                    {ai.status === 'running' && (
                      <div className="flex items-center gap-2 rounded-lg border border-civic/30 bg-civic/10 px-3 py-2 text-[11.5px] font-semibold text-navy">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> AI is checking the photo against the traffic rules list…
                      </div>
                    )}
                    {video.kind === 'video' && aiAvail && ai.status !== 'running' && (
                      <button
                        type="button"
                        onClick={() => void runAi(grabFrame())}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-civic/40 bg-civic/10 px-3 py-2 text-[12px] font-semibold text-navy hover:bg-civic/20"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Read a different frame: pause on it, then tap here
                      </button>
                    )}
                    {ai.status === 'done' && (
                      <div className="rounded-xl border border-civic/30 bg-civic/10 p-3">
                        <div className="flex items-start gap-2">
                          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-civic" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[12.5px] font-bold text-navy">AI read of this {video.kind === 'image' ? 'image' : 'frame'}</p>
                            {ai.scene.findings.length === 0 ? (
                              <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                                The AI did not clearly see any violation from the traffic rules list.
                                {ai.scene.sceneSummary ? ` It sees: ${ai.scene.sceneSummary}` : ''} If you saw one,
                                pick it below. A photo cannot show some offences, such as speeding or drunk
                                driving, so an officer or other evidence is needed for those.
                              </p>
                            ) : (
                              <ul className="mt-1 space-y-2">
                                {ai.scene.findings.map((f, i) => {
                                  const added = isUsed(f)
                                  return (
                                    <li key={i} className="text-[12px] leading-relaxed text-ink-soft">
                                      <span className="font-semibold text-ink">{f.rule.name}</span>
                                      {` · ${f.confidence}% sure`}
                                      {!added && <span className="text-amber-ink">{' · not added yet'}</span>}
                                      {!added && f.appType && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setAccepted((prev) => new Set(prev).add(f.rule.id))
                                            setPicked((prev) => new Set(prev).add(f.appType as ViolationType))
                                          }}
                                          className="ml-2 rounded-md border border-civic px-2 py-0.5 text-[11px] font-semibold text-civic hover:bg-civic/10"
                                        >
                                          Add to report
                                        </button>
                                      )}
                                      {f.evidence && <span className="block text-[11.5px] text-ink-faint">{f.evidence}</span>}
                                      <span className="block text-[11px] text-ink-faint">
                                        {ruleCitation(f.rule)}. Reference fine {f.rule.fine.first}.
                                      </span>
                                      {f.plate === 'missing_or_covered' && (
                                        <span className="block text-[11px] text-amber-ink">
                                          Number plate looks missing or covered. The AI never reads plate characters.
                                        </span>
                                      )}
                                    </li>
                                  )
                                })}
                              </ul>
                            )}
                            {!ai.scene.verified && (
                              <p className="mt-2 rounded-md bg-amber-soft/70 px-2 py-1.5 text-[11.5px] leading-relaxed text-amber-ink">
                                The AI's second check did not run, so nothing was filled in for you. Tap Add
                                on a suggestion above if it is right, or pick the violation yourself.
                              </p>
                            )}
                            <p className="mt-2 text-[11.5px] leading-relaxed text-navy">
                              These are possible violations only, and an officer confirms every one. Each one was
                              checked a second time before it was shown. Fines are central reference amounts, and
                              states can set their own.
                            </p>
                            <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-ink-faint">
                              <span className="truncate">Read by {ai.scene.model}</span>
                              <button
                                type="button"
                                onClick={resetAi}
                                className="shrink-0 font-semibold hover:text-danger"
                              >
                                Ignore AI
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                    {(ai.status === 'unavailable' || ai.status === 'error') && (
                      <p className="rounded-lg bg-canvas px-3 py-2 text-[11.5px] leading-relaxed text-ink-soft">{ai.message}</p>
                    )}
                    <div>
                      <p className="eyebrow mb-1.5">
                        Violation seen{' '}
                        {picked.size > 0 ? (
                          <span className="ml-1 text-danger">· {picked.size} selected</span>
                        ) : (
                          <span className="ml-1 text-danger">· pick at least one</span>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {TAGGABLE.map((v) => {
                          const on = picked.has(v)
                          return (
                            <button
                              key={v}
                              type="button"
                              onClick={() =>
                                setPicked((prev) => {
                                  const n = new Set(prev)
                                  if (n.has(v)) n.delete(v)
                                  else n.add(v)
                                  return n
                                })
                              }
                              className={cn(
                                'inline-flex items-center gap-1 rounded-pill border px-2.5 py-1 text-[11.5px] font-semibold transition',
                                on
                                  ? 'border-danger bg-danger text-white shadow-sm'
                                  : 'border-line text-ink-soft hover:border-civic',
                              )}
                            >
                              {on && <span className="text-[10px]">✓</span>}
                              {VIOLATION_META[v].label}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      rows={2}
                      placeholder="Optional: where, when, anything an officer should know."
                      className="w-full resize-none rounded-lg border border-line bg-paper px-2.5 py-2 text-[12px] placeholder:text-ink-faint focus:border-civic focus:outline-none"
                    />
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[12px] font-semibold text-ink">{video.name}</p>
                    <p className="text-[11.5px] text-ink-faint">
                      {video.kind === 'sample'
                        ? 'sample clip · queued for analysis'
                        : video.kind === 'image'
                          ? 'still frame · pending authority review'
                          : `≈ ${fmtSeconds(video.duration)} · pending authority review`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!analyzing && (
                      <button
                        onClick={() => { setVideo(null); setMarker(null); setPicked(new Set()); setNote(""); resetAi() }}
                        className="rounded-lg p-2 text-ink-faint hover:bg-canvas hover:text-ink"
                        aria-label="Remove clip"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                    <Button
                      onClick={run}
                      arrow
                      loading={analyzing}
                      disabled={video.kind !== 'sample' && picked.size === 0}
                    >
                      {analyzing
                        ? video.kind === 'sample'
                          ? 'Analysing…'
                          : 'Filing…'
                        : video.kind === 'sample'
                          ? 'Analyse clip'
                          : 'File & verify'}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="What Third Eye looks for"
            subtitle={`${Object.keys(VIOLATION_META).length} violation types, plus number plate recognition`}
          />
          <div className="px-5 py-4">
            <p className="text-[12px] font-medium text-ink-faint">
              Marked in the sample scene
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Object.entries(VIOLATION_META)
                .filter(([, v]) => v.showcase)
                .map(([k, v]) => (
                  <span
                    key={k}
                    className="rounded-md bg-danger-soft px-2 py-1 text-[11.5px] font-semibold text-danger"
                  >
                    {v.label}
                  </span>
                ))}
            </div>
          </div>
          <Disclosure title="See the full detection list">
            <ul className="divide-y divide-line rounded-xl border border-line">
              {Object.entries(VIOLATION_META).map(([k, v]) => (
                <li key={k} className="flex items-start gap-3 bg-paper px-4 py-3">
                  <span
                    className={cn(
                      'mt-1 h-2 w-2 shrink-0 rounded-full',
                      v.showcase ? 'bg-danger' : 'bg-ink-faint',
                    )}
                  />
                  <div>
                    <p className="text-[12.5px] font-semibold text-ink">{v.label}</p>
                    <p className="text-[11.5px] text-ink-soft">{v.blurb}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Disclosure>
          <div className="border-t border-line px-5 py-3 text-[11.5px] text-ink-faint">
            Number plates are recognised and structured for review only (ANPR). Third Eye does not
            issue challans or process payments.
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Analysed clips"
          subtitle={`${clips.length} on record`}
        />
        {clips.length === 0 ? (
          <EmptyState className="m-4" title="No clips analysed yet" description="Upload a junction clip to get started." />
        ) : (
          <ul className="grid gap-4 p-4 sm:grid-cols-2">
            <AnimatePresence>
            {clips.map((t, i) => (
              <motion.li
                key={t.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ delay: i * 0.05 }}
                className="group relative"
              >
                <Link
                  to={`/traffic/${t.id}`}
                  className="block overflow-hidden rounded-card border border-line bg-paper transition-shadow hover:shadow-float"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-navy-900">
                    <img src={t.posterImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-navy-900/80 to-transparent p-3">
                      {t.summary.violations === 0 ? (
                        <Badge tone="emerald">All compliant</Badge>
                      ) : (
                        <Badge tone="danger">
                          {t.summary.violations} / {t.summary.vehiclesDetected} flagged
                        </Badge>
                      )}
                      <span className="text-[11px] font-semibold text-white/90">{fmtSeconds(t.durationSeconds)}</span>
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    <p className="truncate text-[13px] font-semibold text-ink">{t.fileName}</p>
                    <p className="text-[11.5px] text-ink-faint">
                      {t.id} · {fmtRelative(t.createdAt)}
                    </p>
                  </div>
                </Link>
                <button
                  onClick={() => {
                    removeTraffic(t.id)
                    toast.info('Clip removed', t.fileName)
                  }}
                  className="absolute right-2 top-2 rounded-lg bg-navy-900/70 p-1.5 text-white opacity-0 transition group-hover:opacity-100 hover:bg-danger focus-visible:opacity-100"
                  aria-label={`Remove ${t.fileName}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </motion.li>
            ))}
            </AnimatePresence>
          </ul>
        )}
      </Card>
    </div>
  )
}
