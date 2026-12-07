import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, BadgeCheck, Check, Pause, Play, ShieldAlert, TriangleAlert, X } from 'lucide-react'
import { useStore } from '@/data/store'
import { getSampleAnalysis, getVideo } from '@/lib/mediaCache'
import { trafficClip } from '@/lib/placeholders'
import { VEHICLE_META, VIOLATION_META } from '@/lib/catalog'
import { fmtDateTime, fmtSeconds } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { BoundingBoxes } from '@/components/ui/BoundingBoxes'
import { FittedImage, fittedInParent } from '@/components/ui/FittedImage'
import { EmptyState } from '@/components/ui/EmptyState'
import { AuthenticityPanel, AuthenticityStamp } from '@/components/ui/AuthenticityPanel'
import { DetectionPipeline } from '@/components/ui/DetectionPipeline'

const WINDOW = 1.1

export default function TrafficDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { getTraffic } = useStore()
  const saved = getTraffic(id)
  const analysis = saved ?? getSampleAnalysis(id)
  const isSample = !saved && !!analysis
  const isImage = analysis?.mediaKind === 'image'

  // a real <video> element drives the clock; an uploaded still uses the synthetic one
  const media = getVideo(id)
  const videoUrl = isImage ? undefined : media
  const imageUrl = isImage ? media : undefined
  const videoRef = useRef<HTMLVideoElement>(null)
  const [time, setTime] = useState(0)
  // boxes are fractions of the frame, so the player must be exactly the video's shape
  const [videoRatio, setVideoRatio] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [activeEvent, setActiveEvent] = useState<string | null>(null)
  const rafRef = useRef<number>()
  const lastTs = useRef<number>(0)

  const duration = analysis?.durationSeconds ?? 1

  // player frame is rebuilt from the tracked vehicles (compliant green, violation red)
  const clipImage = useMemo(
    () =>
      analysis
        ? trafficClip(
            analysis.fileName,
            (analysis.vehicles ?? []).map((v) => ({
              vclass: v.vclass,
              box: { x: v.box.x, y: v.box.y, w: v.box.w, h: v.box.h },
              status: v.status,
              violation: v.violations[0]?.type,
              plate: v.plate?.number,
            })),
            analysis.durationSeconds,
          )
        : '',
    [analysis],
  )

  useEffect(() => {
    if (videoUrl || !playing) return
    const tick = (ts: number) => {
      if (!lastTs.current) lastTs.current = ts
      const dt = (ts - lastTs.current) / 1000
      lastTs.current = ts
      setTime((t) => {
        const next = t + dt
        if (next >= duration) {
          setPlaying(false)
          return duration
        }
        return next
      })
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      lastTs.current = 0
    }
  }, [playing, videoUrl, duration])

  const activeBoxes = useMemo(() => {
    if (!analysis) return []
    if (analysis.citizenReported) {
      // object model ran: show every detected road user (green) plus the flagged
      // one (red). Otherwise just the reporter's marker.
      if (analysis.partialAnalysis && (analysis.vehicles?.length ?? 0) > 0) {
        const vboxes = analysis.vehicles.map((v) => v.box)
        const extra = analysis.events
          .map((e) => e.box)
          .filter((b) => !vboxes.some((vb) => vb.id === b.id))
        return [...vboxes, ...extra]
      }
      return analysis.events.map((e) => e.box)
    }
    return analysis.events.filter((e) => Math.abs(e.tSeconds - time) <= WINDOW).map((e) => e.box)
  }, [analysis, time])

  if (!analysis) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-5 w-5" />}
        title="Analysis not found"
        description={`No traffic analysis matches “${id}”.`}
        action={
          <Button size="sm" onClick={() => navigate('/traffic')}>
            Back to traffic detection
          </Button>
        }
      />
    )
  }

  const seek = (t: number) => {
    setTime(t)
    if (videoRef.current) videoRef.current.currentTime = t
  }

  const togglePlay = () => {
    if (videoRef.current) {
      if (videoRef.current.paused) void videoRef.current.play()
      else videoRef.current.pause()
    } else {
      if (time >= duration) setTime(0)
      setPlaying((p) => !p)
    }
  }

  const s = analysis.summary
  const vehicles = analysis.vehicles ?? []
  const platesRead = vehicles.filter((v) => v.plate).length
  const clean = s.violations === 0
  const cfg = analysis.detection
  const unavailable = !!analysis.analysisUnavailable
  // the on-device object model ran: vehicle and person boxes are real, but there
  // is no rule engine, plate read or signal state on uploads
  const partial = !!analysis.partialAnalysis
  const auth = analysis.authenticity
  const citizen = !!analysis.citizenReported
  const reported = analysis.reportedViolations ?? []

  return (
    <div className="space-y-6">
      <Link
        to="/traffic"
        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-soft hover:text-navy"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Traffic detection
      </Link>

      <PageHeader
        title={
          citizen
            ? reported.length > 0
              ? reported.map((v) => VIOLATION_META[v]?.label ?? v).join(', ')
              : 'Traffic violation report'
            : analysis.fileName
        }
        kicker={citizen ? 'Citizen-reported violation' : 'Traffic analysis'}
        description={
          isSample
            ? `Sample analysis · ${s.vehiclesDetected} vehicles · ${s.violations} violations · not saved`
            : citizen
              ? `${analysis.id} · reported ${fmtDateTime(analysis.createdAt)}${analysis.reporter ? ' by ' + analysis.reporter.name : ''}`
              : unavailable
                ? `${analysis.id} · uploaded ${fmtDateTime(analysis.createdAt)} · frame checked for authenticity`
                : `${analysis.id} · analysed ${fmtDateTime(analysis.createdAt)} · ${s.vehiclesDetected} vehicles observed`
        }
        actions={
          <Button size="sm" variant="secondary" onClick={() => navigate('/traffic')}>
            <X className="h-3.5 w-3.5" /> Exit
          </Button>
        }
      />

      {citizen && analysis.violationFound === false && (
        <Card className="border-l-4 border-l-emerald">
          <div className="flex items-start gap-3 p-5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald text-white">
              ✓
            </span>
            <div>
              <p className="text-[15px] font-extrabold text-emerald-ink">No traffic violation flagged</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-ink-soft">
                Nothing was tagged or marked on this upload. The evidence was still checked for
                authenticity (right). An officer can categorise it if there is a violation.
              </p>
              {analysis.note && (
                <p className="mt-2 border-l-2 border-line pl-3 text-[12.5px] italic text-ink-soft">
                  “{analysis.note}”
                </p>
              )}
            </div>
          </div>
        </Card>
      )}

      {citizen && analysis.violationFound !== false && (
        <Card className="border-l-4 border-l-danger">
          <div className="border-b border-line px-5 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-danger">
                <ShieldAlert className="h-3.5 w-3.5" /> Stage 1 · Reported violation
              </p>
              <Badge tone="danger">Pending authority review</Badge>
            </div>
            {reported.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {reported.map((v) => (
                  <span
                    key={v}
                    className="rounded-lg bg-danger px-3 py-1.5 text-[14px] font-extrabold text-white"
                  >
                    {VIOLATION_META[v]?.label ?? v}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 text-[15px] font-extrabold text-ink">
                Type not specified
                <span className="ml-2 text-[12px] font-medium text-ink-faint">
                  an officer categorises it on review
                </span>
              </p>
            )}
          </div>
          <div className="space-y-2.5 px-5 py-4">
            {analysis.reporter && (
              <p className="text-[12px] text-ink-soft">
                Filed by <span className="font-semibold text-ink">{analysis.reporter.name}</span> ·{' '}
                {fmtDateTime(analysis.createdAt)}
              </p>
            )}
            {analysis.note && (
              <p className="border-l-2 border-line pl-3 text-[12.5px] italic text-ink-soft">
                “{analysis.note}”
              </p>
            )}
            <p className="text-[12px] leading-relaxed text-ink-soft">
              A citizen reported this from an uploaded {isImage ? 'photo' : 'clip'}. The AI verified
              the evidence automatically ({auth ? `authenticity ${auth.score}/100` : 'no check'},{' '}
              {auth?.verdict === 'review' ? 'held for review' : 'checked'}). See the stamp on the
              right.{' '}
              {analysis.aiRead
                ? 'An AI vision model read the violations below from the photo, so each one is a possible violation. A ward officer confirms it and issues the challan.'
                : partial
                  ? 'An on-device object model boxed the road users, but it cannot read a helmet, seat belt or signal, so a ward officer confirms the violation and issues the challan.'
                  : 'This build has no traffic vision model, so a ward officer confirms the violation and issues the challan.'}
            </p>
          </div>
          {analysis.aiRead && (
            <div className="border-t border-line bg-civic/5 px-5 py-4">
              <p className="text-[11.5px] font-bold text-civic">
                AI read of this photo · matched to the traffic rules list
              </p>
              <ul className="mt-2 space-y-3">
                {analysis.aiRead.findings.map((f) => (
                  <li key={f.ruleId} className="text-[12.5px] leading-relaxed text-ink-soft">
                    <span className="font-bold text-ink">{f.name}</span> · {f.confidence}% sure
                    {f.evidence && <span className="block text-ink-soft">{f.evidence}</span>}
                    <span className="block text-[11.5px] text-ink-faint">
                      {f.citation}. Reference fine {f.fine}. States can set their own amounts.
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] text-ink-faint">
                Read by {analysis.aiRead.model}. The AI never reads number plate characters, and it
                cannot judge things a photo cannot show, such as speed.
              </p>
            </div>
          )}
        </Card>
      )}

      {!isSample && !citizen && unavailable && (
        <div
          className={cn(
            'flex items-start gap-2.5 rounded-panel border px-4 py-3',
            auth?.verdict === 'review'
              ? 'border-amber/40 bg-amber-soft text-amber-ink'
              : 'border-line bg-canvas text-ink-soft',
          )}
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-[12px] leading-relaxed">
            <span className="font-bold">No traffic vision model in this build.</span> Vehicle
            tracking and violation detection run on the sample clip only. This uploaded{' '}
            {isImage ? 'image' : 'clip'} was checked for authenticity instead
            {auth ? ` (score ${auth.score}/100)` : ''}.
          </p>
        </div>
      )}

      {!isSample && !unavailable && partial && (
        <div className="flex items-start gap-2.5 rounded-panel border border-civic/40 bg-civic/10 px-4 py-3 text-navy">
          <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-civic" />
          <p className="text-[12px] leading-relaxed">
            <span className="font-bold">Real on-device detection.</span>{' '}
            {analysis.objectModel ?? 'An object model'} boxed {s.vehiclesDetected} road user
            {s.vehiclesDetected === 1 ? '' : 's'} in your {isImage ? 'image' : 'frame'}. It does not
            read helmet, seat belt or signal state.{' '}
            {analysis.aiRead
              ? 'The violations come from an AI read of the photo and the reporter\'s tags, and an officer confirms each one.'
              : 'The specific violation is the reporter\'s tag, confirmed by an officer.'}{' '}
            Authenticity is checked separately.
          </p>
        </div>
      )}

      {!isSample && !unavailable && !partial && (
        <div className="flex items-start gap-2.5 rounded-panel border border-amber/40 bg-amber-soft px-4 py-3 text-amber-ink">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-[12px] leading-relaxed">
            <span className="font-bold">Simulated result.</span> This build has no live vision model,
            so the detections, rule outcomes and confidence below are illustrative. They are not
            derived from your uploaded {isImage ? 'image' : 'clip'}.
          </p>
        </div>
      )}

      {clean && !unavailable && !partial && (
        <div className="flex items-center gap-3 rounded-panel border border-emerald/40 bg-emerald-soft px-4 py-3.5 text-emerald-ink">
          <BadgeCheck className="h-5 w-5 shrink-0" />
          <div>
            <p className="text-[13.5px] font-bold">No traffic violations detected</p>
            <p className="text-[12px] text-ink-soft">
              Detection ran on {s.vehiclesDetected} vehicles. The rule engine flagged none, so all
              are compliant.
            </p>
          </div>
        </div>
      )}

      {clean && partial && (
        <div className="flex items-center gap-3 rounded-panel border border-emerald/40 bg-emerald-soft px-4 py-3.5 text-emerald-ink">
          <BadgeCheck className="h-5 w-5 shrink-0" />
          <div>
            <p className="text-[13.5px] font-bold">No violation tagged</p>
            <p className="text-[12px] text-ink-soft">
              The object model boxed {s.vehiclesDetected} road user
              {s.vehiclesDetected === 1 ? '' : 's'}. The reporter did not tag a violation, so an
              officer decides if there is one.
            </p>
          </div>
        </div>
      )}

      {!isSample && <DetectionPipeline />}

      <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="relative aspect-video w-full bg-navy-900">
              {videoUrl ? (
                <div style={fittedInParent(videoRatio, 16 / 9)}>
                  <video
                    ref={videoRef}
                    src={videoUrl}
                    className="absolute inset-0 h-full w-full"
                    onLoadedMetadata={(e) => {
                      const { videoWidth: w, videoHeight: h } = e.currentTarget
                      if (w && h) setVideoRatio(w / h)
                    }}
                    onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    controls
                  />
                  <div className="pointer-events-none absolute inset-0">
                    <BoundingBoxes boxes={activeBoxes} reveal={false} />
                  </div>
                </div>
              ) : imageUrl ? (
                <FittedImage src={imageUrl} alt="Uploaded junction frame" inParent={16 / 9}>
                  <BoundingBoxes boxes={activeBoxes} reveal={false} />
                </FittedImage>
              ) : (
                <>
                  <img
                    src={clipImage}
                    alt="Junction scene with tracked vehicles"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  <BoundingBoxes boxes={activeBoxes} reveal={false} />
                </>
              )}
              {!videoUrl && (
                <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-navy-900/85 to-transparent p-3">
                  <button
                    onClick={togglePlay}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-paper text-navy"
                  >
                    {playing ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4 translate-x-0.5" />
                    )}
                  </button>
                  <span className="text-[11px] font-semibold tabular-nums text-white">
                    {fmtSeconds(time)} / {fmtSeconds(duration)}
                  </span>
                </div>
              )}
            </div>

            {/* Event track — AI-detected violations (sample / legacy only) */}
            {!unavailable && !citizen && (
            <div className="px-5 py-4">
              <div className="relative h-9 rounded-lg bg-navy-50">
                <div
                  className="absolute inset-y-0 left-0 rounded-l-lg bg-civic/15"
                  style={{ width: `${(time / duration) * 100}%` }}
                />
                <div
                  className="absolute top-0 h-full w-0.5 bg-civic"
                  style={{ left: `${(time / duration) * 100}%` }}
                />
                {analysis.events.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => {
                      seek(e.tSeconds)
                      setActiveEvent(e.id)
                    }}
                    className={cn(
                      'absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-danger shadow transition hover:scale-110',
                      activeEvent === e.id && 'ring-2 ring-navy',
                    )}
                    style={{ left: `${(e.tSeconds / duration) * 100}%` }}
                    title={`${VIOLATION_META[e.type].label} · ${fmtSeconds(e.tSeconds)}`}
                  />
                ))}
                {analysis.events.length === 0 && (
                  <span className="absolute inset-0 grid place-items-center text-[11.5px] text-ink-faint font-medium">
                    no violations on the timeline
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex justify-between text-[10.5px] tabular-nums text-ink-faint">
                <span>0:00</span>
                <span>{fmtSeconds(duration)}</span>
              </div>
            </div>
            )}
            {citizen && (
              <div className="border-t border-line bg-danger-soft/40 px-5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-danger px-2 py-0.5 text-[11.5px] font-bold text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-white" /> Violation reported
                  </span>
                  {reported.length > 0 ? (
                    reported.map((v) => (
                      <span
                        key={v}
                        className="rounded-md border border-danger/40 px-2 py-0.5 text-[11.5px] font-bold text-danger-ink"
                      >
                        {VIOLATION_META[v]?.label ?? v}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11.5px] text-ink-soft">
                      Type not tagged, an officer categorises it on review.
                    </span>
                  )}
                </div>
                {activeBoxes.length > 0 && (
                  <p className="mt-1.5 text-[10.5px] text-ink-faint">
                    {partial
                      ? 'Green boxes are road users found by the on-device model. Red boxes are the ones the AI flagged or the reporter tapped, labelled with the possible violation, pending officer confirmation.'
                      : analysis.aiRead
                        ? 'Red boxes mark where the AI saw a possible violation, or where the reporter tapped. Labels are possible violations, pending officer confirmation.'
                        : "The red box marks where the reporter tapped. The label is the reporter's tag, pending officer confirmation."}
                  </p>
                )}
              </div>
            )}
          </Card>

          {/* Compliance summary — sample / legacy uploads only */}
          {!unavailable && (
            <Card>
              <CardHeader
                title={partial ? 'Detection summary' : 'Compliance summary'}
                kicker={
                  partial
                    ? `${analysis.objectModel ?? 'on-device object model'} · ${analysis.objects.people} ${
                        analysis.objects.people === 1 ? 'person' : 'people'
                      } in frame`
                    : `Threshold ${cfg.confidenceThreshold}% · confirmed across ${cfg.persistenceFrames}+ frames`
                }
              />
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-b-card bg-line sm:grid-cols-4">
                <SummaryStat label={partial ? 'Vehicles found' : 'Vehicles detected'} value={s.vehiclesDetected} />
                <SummaryStat
                  label={partial ? 'Flagged by reporter' : 'Violations'}
                  value={s.violations}
                  tone={s.violations > 0 ? 'danger' : 'ink'}
                />
                <SummaryStat label={partial ? 'Not flagged' : 'Violation-free'} value={s.violationFreeVehicles} tone="emerald" />
                <SummaryStat label={partial ? 'Unflagged rate' : 'Compliance rate'} value={`${s.complianceRate}%`} tone="emerald" />
              </div>
              {partial ? (
                <div className="border-t border-line px-5 py-3 text-[11.5px] text-ink-faint font-medium">
                  not read by this model: signal state · stop lines · lane lines · helmet count · number plates
                </div>
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-[11.5px] text-ink-faint font-medium">
                  <span className="text-ink-soft">
                    {isSample ? `plates read ${platesRead}/${vehicles.length}` : 'ANPR in authority build only'}
                  </span>
                  <span>signal {analysis.objects.signalState}</span>
                  <span>lights {analysis.objects.trafficLights}</span>
                  <span>stop lines {analysis.objects.stopLines}</span>
                  <span>lanes {analysis.objects.lanesMarked}</span>
                  <span>helmets worn {analysis.objects.helmetsWorn}</span>
                </div>
              )}
            </Card>
          )}

          {unavailable && (
            <Card>
              <CardHeader title={citizen ? 'What happens next' : 'Vehicle detection'} />
              <div className="p-5 text-[12.5px] leading-relaxed text-ink-soft">
                {citizen ? (
                  <>
                    This citizen report goes to the ward traffic desk. An officer confirms the
                    violation from the {isImage ? 'photo' : 'clip'}, issues the challan if it stands,
                    and the reporter earns Civic Trust once it is upheld. Automatic vehicle tracking
                    and plate reads need the traffic vision model, shown on the sample clip.
                  </>
                ) : (
                  <>
                    Vehicle tracking, rule checks, plate reads and the compliance rate are not run on
                    uploaded media in this build. There is no traffic vision model. Use the sample
                    clip to see the full detection flow. Your upload was still checked for
                    authenticity.
                  </>
                )}
              </div>
            </Card>
          )}
        </div>

        {/* Right column: authenticity + real object detections for citizen
            uploads, the sample / legacy vehicle track list otherwise */}
        {citizen ? (
          <div className="space-y-4">
            {auth && (
              <div>
                <p className="eyebrow mb-2">Stage 2 · Authenticity (separate layer)</p>
                <AuthenticityStamp check={auth} />
              </div>
            )}
            {partial && vehicles.length > 0 && (
              <Card>
                <CardHeader
                  title="Detected road users"
                  subtitle={`${analysis.objectModel ?? 'On-device object model'}. Green is a detected road user, red is the one the reporter flagged.`}
                />
                <ul className="max-h-[520px] divide-y divide-line overflow-auto">
                  {vehicles.map((v) => {
                    const flagged = v.status === 'violation'
                    return (
                      <li
                        key={v.id}
                        className={cn('flex items-center gap-3 p-3.5', flagged && 'bg-danger-soft/40')}
                      >
                        <span
                          className={cn(
                            'grid h-6 w-6 shrink-0 place-items-center rounded-[6px] text-white',
                            flagged ? 'bg-danger' : 'bg-emerald',
                          )}
                        >
                          {flagged ? (
                            <TriangleAlert className="h-3.5 w-3.5" />
                          ) : (
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[12.5px] font-semibold text-ink">
                              {VEHICLE_META[v.vclass]?.label ?? v.vclass}
                            </p>
                            <span className="font-mono text-[10px] tabular-nums text-ink-faint">
                              det {v.confidence}%
                            </span>
                          </div>
                          {flagged ? (
                            <p className="mt-1 text-[11.5px] font-bold text-danger-ink">
                              {reported.length
                                ? reported.map((r) => VIOLATION_META[r]?.label ?? r).join(' + ')
                                : 'Flagged by reporter'}{' '}
                              · pending officer review
                            </p>
                          ) : (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-[4px] bg-emerald-soft px-1.5 py-0.5 text-[11.5px] font-bold text-emerald-ink">
                              <Check className="h-2.5 w-2.5" strokeWidth={3} /> No flag
                            </span>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
                {analysis.objects.people > 0 && (
                  <div className="border-t border-line px-5 py-2.5 text-[11.5px] text-ink-faint font-medium">
                    plus {analysis.objects.people} {analysis.objects.people === 1 ? 'person' : 'people'}{' '}
                    detected on foot
                  </div>
                )}
              </Card>
            )}
            {!auth && !partial && (
              <Card>
                <EmptyState
                  className="m-4"
                  icon={<ShieldAlert className="h-5 w-5" />}
                  title="No authenticity check"
                  description="The frame could not be read for an authenticity assessment."
                />
              </Card>
            )}
          </div>
        ) : unavailable ? (
          auth ? (
            <div>
              <AuthenticityPanel check={auth} />
            </div>
          ) : (
            <Card>
              <EmptyState
                className="m-4"
                icon={<ShieldAlert className="h-5 w-5" />}
                title="No authenticity check"
                description="The frame could not be read for an authenticity assessment."
              />
            </Card>
          )
        ) : (
          <Card>
            <CardHeader
              title="Detected vehicles"
              subtitle="Detection is not a violation. Each track is cleared or flagged by the rule engine."
            />
            <ul className="max-h-[560px] divide-y divide-line overflow-auto">
              {vehicles.map((v, i) => {
              const flagged = v.status === 'violation'
              return (
                <motion.li
                  key={v.id}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i * 0.03, 0.3) }}
                  className={cn('flex gap-3 p-3.5', flagged && 'bg-danger-soft/40')}
                >
                  <span
                    className={cn(
                      'mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-[6px] text-white',
                      flagged ? 'bg-danger' : 'bg-emerald',
                    )}
                  >
                    {flagged ? (
                      <TriangleAlert className="h-3.5 w-3.5" />
                    ) : (
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12.5px] font-semibold text-ink">
                        {VEHICLE_META[v.vclass].label}
                      </p>
                      <span className="font-mono text-[10px] tabular-nums text-ink-faint">
                        det {v.confidence}%
                      </span>
                    </div>

                    {flagged ? (
                      <div className="mt-1.5 space-y-1.5">
                        {v.violations.map((f) => (
                          <button
                            key={f.id}
                            onClick={() => {
                              seek(f.tSeconds)
                              setActiveEvent(f.id)
                            }}
                            className={cn(
                              'flex w-full items-center justify-between gap-2 rounded-[5px] border border-danger/30 bg-danger-soft px-2 py-1 text-left',
                              activeEvent === f.id && 'ring-1 ring-danger',
                            )}
                          >
                            <span className="text-[11.5px] font-bold text-danger-ink">
                              {VIOLATION_META[f.type].label}
                            </span>
                            <span className="font-mono text-[10.5px] font-bold tabular-nums text-danger-ink">
                              {f.confidence}%
                            </span>
                          </button>
                        ))}
                        <p className="text-[11px] leading-snug text-ink-soft">
                          {v.violations[0].rule} · held {v.violations[0].framesObserved} frames at{' '}
                          {fmtSeconds(v.violations[0].tSeconds)}
                        </p>
                      </div>
                    ) : (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-[4px] bg-emerald-soft px-1.5 py-0.5 text-[11.5px] font-bold text-emerald-ink">
                        <Check className="h-2.5 w-2.5" strokeWidth={3} /> Compliant
                      </span>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11.5px] font-bold text-ink-faint">
                        Plate
                      </span>
                      {v.plate ? (
                        <>
                          <span className="inline-flex items-center rounded-[4px] border border-ink/40 bg-white px-1.5 py-0.5 text-[11px] font-bold text-[#111]">
                            {v.plate.number}
                          </span>
                          <span className="font-mono text-[10px] tabular-nums text-ink-faint">
                            ANPR {v.plate.confidence}%
                          </span>
                          {flagged && (
                            <span className="inline-flex items-center gap-0.5 text-[11.5px] font-bold text-emerald-ink">
                              <BadgeCheck className="h-3 w-3" /> logged for review
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="inline-flex items-center rounded-[4px] border border-dashed border-ink/30 px-1.5 py-0.5 font-mono text-[10px] text-ink-faint">
                          {isSample
                            ? flagged
                              ? 'plate not readable in frame'
                              : 'not flagged, plate not pulled'
                            : 'no ANPR in this build'}
                        </span>
                      )}
                    </div>
                  </div>
                </motion.li>
              )
            })}
            </ul>
          </Card>
        )}
      </div>
    </div>
  )
}

function SummaryStat({
  label,
  value,
  tone = 'ink',
}: {
  label: string
  value: number | string
  tone?: 'ink' | 'emerald' | 'danger'
}) {
  return (
    <div className="bg-paper px-4 py-3.5 text-center">
      <p
        className={cn(
          'font-mono text-[22px] font-bold tabular-nums',
          tone === 'emerald' ? 'text-emerald-ink' : tone === 'danger' ? 'text-danger' : 'text-ink',
        )}
      >
        {value}
      </p>
      <p className="eyebrow mt-0.5">{label}</p>
    </div>
  )
}
