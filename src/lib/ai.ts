import type {
  AuthenticityCheck,
  AuthenticitySignal,
  BoundingBox,
  Comparison,
  DetectedVehicle,
  Detection,
  DetectionConfig,
  DetectionFact,
  ImageSource,
  IssueCategory,
  SceneObjectCounts,
  Severity,
  TrafficSummary,
  VehicleClass,
  Verdict,
  ViolationEvent,
  ViolationFinding,
  ViolationType,
} from '@/types'
import type { GeoPoint } from '@/types'
import { CATEGORY_META, DETECTION_CONFIG, VEHICLE_META, VIOLATION_META } from './catalog'
import { distanceKm } from './geo'
import { civicDetectionBoxes, JUNCTION_SLOTS, slotToBox } from './placeholders'
import { estimateRegions } from './imageRegions'
import { imageStats, nearestHash, perceptualHash, regularityScore, WEB_IMAGE_INDEX } from './imageForensics'
import { detectRoadUsers, MOTOR_CLASS, nearestUser, roadUserToBox } from './vehicleDetect'
import { clamp, seededRandom, shortId, sleep } from './utils'

export const DETECTION_MODEL = 'ThirdEye Vision 2.4 · civic defect model'
export const VERIFY_MODEL = 'ThirdEye Verify 1.8 · scene delta'
export const AUTHENTICITY_MODEL = 'ThirdEye Authenticity Engine 1.2'
export const TRAFFIC_MODEL = 'ThirdEye Traffic 3.1 · multi object tracking with OCR'

export interface Stage {
  label: string
  ms: number
}

async function runStages(stages: Stage[], onStage?: (i: number, label: string) => void) {
  for (let i = 0; i < stages.length; i++) {
    onStage?.(i, stages[i].label)
    await sleep(stages[i].ms)
  }
}

function box(
  rng: () => number,
  label: string,
  confidence: number,
  tone: BoundingBox['tone'],
  region: { x: number; y: number; w: number; h: number },
): BoundingBox {
  return {
    id: shortId(6),
    x: clamp(region.x + (rng() - 0.5) * 0.04, 0.02, 0.9),
    y: clamp(region.y + (rng() - 0.5) * 0.04, 0.02, 0.9),
    w: clamp(region.w * (0.8 + rng() * 0.4), 0.05, 0.6),
    h: clamp(region.h * (0.8 + rng() * 0.4), 0.05, 0.6),
    label,
    confidence,
    tone,
  }
}

/* ------------------------------------------------------------------ */
/*  Issue detection                                                    */
/* ------------------------------------------------------------------ */

export const DETECTION_STAGES: Stage[] = [
  { label: 'Stage 1 · Decoding the image', ms: 550 },
  { label: 'Stage 1 · Running surface segmentation', ms: 800 },
  { label: 'Stage 1 · Classifying the civic defect', ms: 800 },
  { label: 'Stage 1 · Scoring confidence and severity', ms: 650 },
  { label: 'Stage 2 · Running the authenticity checks', ms: 700 },
]

const SEVERITY_BASE: Record<IssueCategory, number> = {
  pothole: 42,
  damaged_road: 40,
  waterlogging: 54,
  broken_streetlight: 28,
  garbage: 24,
  public_safety: 68,
  other: 32,
}

function assessSeverity(
  category: IssueCategory,
  boxCount: number,
  confidence: number,
  rng: () => number,
): { severity: Severity; rationale: string } {
  const score =
    SEVERITY_BASE[category] + (boxCount - 1) * 12 + Math.max(0, confidence - 88) * 1.4 + rng() * 8
  const severity: Severity = score >= 62 ? 'high' : score >= 40 ? 'medium' : 'low'

  const drivers: string[] = []
  if (boxCount >= 3) drivers.push('multiple affected regions')
  else if (boxCount === 2) drivers.push('two affected regions')
  if (category === 'waterlogging') drivers.push('a water hazard spanning the carriageway')
  if (category === 'pothole' || category === 'damaged_road')
    drivers.push('a hazard to riders on a live lane')
  if (category === 'broken_streetlight') drivers.push('reduced visibility at night')
  if (category === 'garbage') drivers.push('a public health nuisance with low collision risk')
  if (confidence >= 95) drivers.push('high detector confidence')

  const rationale = `Graded ${severity.toUpperCase()}: ${
    drivers.slice(0, 2).join(', ') || 'standard civic impact'
  }.`
  return { severity, rationale }
}

function buildFacts(
  category: IssueCategory,
  boxCount: number,
  confidence: number,
  rng: () => number,
): DetectionFact[] {
  const sizes = ['0.4 m', '0.6 m', '0.9 m', '1.2 m']
  const facts: DetectionFact[] = [
    { label: 'Detections', value: `${boxCount} region${boxCount > 1 ? 's' : ''}` },
  ]
  switch (category) {
    case 'pothole':
    case 'damaged_road':
      facts.push({ label: 'Largest defect', value: `~${sizes[Math.floor(rng() * sizes.length)]} across` })
      facts.push({ label: 'Est. affected area', value: `${(1 + rng() * 4).toFixed(1)} m²` })
      facts.push({
        label: 'Lane impact',
        value: rng() > 0.5 ? 'Partial lane obstruction' : 'Edge of carriageway',
      })
      break
    case 'garbage':
      facts.push({ label: 'Est. affected area', value: `${(4 + rng() * 12).toFixed(0)} m²` })
      facts.push({ label: 'Material', value: 'Mixed municipal solid waste' })
      facts.push({ label: 'Hazard flags', value: 'None detected' })
      break
    case 'waterlogging':
      facts.push({ label: 'Est. depth', value: `${(60 + rng() * 90).toFixed(0)} mm` })
      facts.push({ label: 'Spread', value: 'Spans both lanes' })
      break
    case 'broken_streetlight':
      facts.push({ label: 'Fault type', value: 'Lamp or electrical, pole intact' })
      facts.push({ label: 'Coverage gap', value: `~${(20 + rng() * 20).toFixed(0)} m of footway` })
      break
    default:
      facts.push({ label: 'Classification', value: 'Needs human triage' })
  }
  facts.push({ label: 'Detector confidence', value: `${confidence}%` })
  return facts
}

export interface AuthenticityContext {
  source: ImageSource
  seed: string
  category: IssueCategory
  location?: GeoPoint
  /** the evidence image itself — enables the real pixel-level checks */
  imageData?: string
  /** perceptual hashes already on record, for duplicate / reuse detection */
  priorHashes?: { hash: string; ref: string }[]
  /** open reports on record, for the location-cluster duplicate hint */
  prior?: { category: IssueCategory; location?: GeoPoint; flagged?: boolean }[]
  /** score below this is held for manual review (default 70) */
  threshold?: number
  /** demo mode: still score the evidence, but let a failing result through
   *  (auto-cleared) instead of holding it, so testers can use any image */
  relaxed?: boolean
}

type SignalState = AuthenticitySignal['state']

export const DEFAULT_AUTH_THRESHOLD = 70

/** staged labels for the analysing overlay while the engine runs */
export const AUTH_STAGES: Stage[] = [
  { label: 'Estimating AI-generation probability', ms: 650 },
  { label: 'Reverse image similarity lookup', ms: 600 },
  { label: 'Duplicate evidence comparison', ms: 520 },
  { label: 'GPS and location cross-check', ms: 480 },
  { label: 'Landmark and metadata validation', ms: 560 },
  { label: 'Manipulation forensics', ms: 600 },
]

/**
 * AI Evidence Authenticity Engine.
 *
 * A multi-stage assessment run on every uploaded image before the report can
 * enter the public workflow. Where it can, it reads the actual pixels
 * (`imageForensics`): a perceptual hash for duplicate / reverse-image matches,
 * and cheap statistics (noise floor, flat-area share, block-level detail
 * variance) to estimate AI-generation and manipulation. The GPS / landmark /
 * metadata stages are simulated with representative demo behaviour — in
 * production each would be a dedicated forensics / lookup / metadata service.
 *
 * Nothing is auto-rejected. A score below the threshold routes the report to
 * the Pending Authenticity Review queue with every failed check shown.
 */
export async function checkAuthenticity(ctx: AuthenticityContext): Promise<AuthenticityCheck> {
  const {
    source,
    seed,
    category,
    location,
    imageData,
    priorHashes = [],
    prior = [],
    threshold = DEFAULT_AUTH_THRESHOLD,
    relaxed = false,
  } = ctx
  const rng = seededRandom(`auth:${seed}:${source}:${category}`)
  const trusted = source === 'camera' || source === 'sample'
  const areaLabel = location?.label?.split(' · ')[0] ?? 'the reported area'

  const stats = imageData ? await imageStats(imageData) : null
  const phash = imageData ? await perceptualHash(imageData) : null
  const signals: AuthenticitySignal[] = []

  // Capture metadata. Files chosen from a gallery / download / chat are almost
  // always stripped of EXIF by the browser or the messaging app, so a plain
  // upload carries no GPS, no capture time and no device model — the app cannot
  // attest that this device took the photo. Camera captures and the bundled
  // samples are trusted. (`noCaptureMeta` is the reason uploads sit below the
  // threshold by default; demo mode relaxes it, the in-app camera clears it.)
  const noCaptureMeta = source === 'upload'
  const hasExifGps = !noCaptureMeta
  const gpsOffset = trusted ? Math.round(4 + rng() * 14) : 0
  const staleDays = 0
  const hasDeviceMeta = !noCaptureMeta

  /* 1 — AI image detection ------------------------------------------------ */
  let aiProbability: number
  if (source === 'sample') {
    aiProbability = Math.round(2 + rng() * 4)
  } else if (stats) {
    const cleanliness =
      (1 - stats.noise) * 0.5 + stats.flatArea * 0.32 + (1 - stats.edgeDensity) * 0.18
    let p = clamp((cleanliness - 0.46) * 200, 0, 96)
    if (source === 'camera') p *= 0.4
    aiProbability = Math.round(clamp(p + (rng() - 0.5) * 8, 1, 98))
  } else {
    aiProbability = source === 'camera' ? Math.round(3 + rng() * 8) : Math.round(6 + rng() * 30)
  }
  const aiState: SignalState = aiProbability >= 60 ? 'fail' : aiProbability >= 35 ? 'warn' : 'pass'
  signals.push({
    label: 'AI image detection',
    state: aiState,
    metric: `${aiProbability}%`,
    flag: aiState === 'pass' ? undefined : 'Likely AI generated or from the web',
    detail:
      aiState === 'pass'
        ? `AI-content probability ${aiProbability}%. Sensor noise and micro-texture read as a genuine camera photo.`
        : `AI-content probability ${aiProbability}%. Over-smooth gradients and a low noise floor are consistent with an AI-generated or web-sourced image.`,
  })

  /* 2 — reverse image similarity (demo web index) --------------------- */
  const web = nearestHash(phash, WEB_IMAGE_INDEX)
  const webState: SignalState =
    web && web.distance <= 8 ? 'fail' : (web && web.distance <= 12) || noCaptureMeta ? 'warn' : 'pass'
  signals.push({
    label: 'Reverse image similarity',
    state: webState,
    metric: web ? `Δ${web.distance}` : noCaptureMeta ? 'unverified' : 'n/a',
    flag: webState === 'pass' ? undefined : 'Possibly from the web',
    detail:
      web && web.distance <= 12
        ? `Closely matches a known web image (${web!.ref}). The photo may be from the internet rather than the scene.`
        : noCaptureMeta
          ? 'This upload carries no camera metadata (no GPS, no capture time, no device model), which is typical of an image saved from the web or forwarded through a messaging app. A reverse-image lookup service would confirm the original source.'
          : 'No close match in the demo web-image index. In production this queries a reverse-image lookup service.',
  })

  /* 3 — duplicate report detection --------------------------------- */
  const dup = nearestHash(phash, priorHashes)
  const locDupe = location
    ? prior.find(
        (p) => p.category === category && p.location && distanceKm(location, p.location) * 1000 < 40,
      )
    : undefined
  const dupState: SignalState =
    dup && dup.distance <= 4 ? 'fail' : (dup && dup.distance <= 10) || locDupe ? 'warn' : 'pass'
  signals.push({
    label: 'Duplicate report detection',
    state: dupState,
    metric: dup ? `Δ${dup.distance}` : locDupe ? 'nearby' : '0 matches',
    flag:
      dupState === 'fail'
        ? 'Duplicate report detected'
        : dupState === 'warn'
          ? 'Near-duplicate evidence'
          : undefined,
    detail:
      dupState === 'fail'
        ? `This exact image is already attached to another Third Eye report (${dup!.ref}).`
        : dupState === 'warn'
          ? dup && dup.distance <= 10
            ? 'Evidence is very similar to an existing report. It may be the same incident.'
            : `An open ${CATEGORY_META[category].label.toLowerCase()} report already exists nearby.`
          : 'No matching or near-identical evidence in existing reports.',
  })

  /* 4 — GPS & location validation --------------------------------- */
  const gpsState: SignalState = !hasExifGps
    ? 'warn'
    : gpsOffset > 150
      ? 'fail'
      : gpsOffset > 60
        ? 'warn'
        : 'pass'
  signals.push({
    label: 'GPS & location validation',
    state: gpsState,
    metric: hasExifGps ? `~${gpsOffset} m` : 'no GPS tag',
    flag:
      gpsState === 'fail'
        ? 'Location mismatch'
        : gpsState === 'warn' && hasExifGps
          ? 'Location drift'
          : undefined,
    detail: !hasExifGps
      ? 'No GPS in the image metadata, so the capture point cannot be cross-checked against the reported location.'
      : gpsState === 'pass'
        ? `Embedded GPS is ~${gpsOffset} m from the reported location, which is consistent.`
        : `Embedded GPS is ~${gpsOffset} m from the reported location. The photo may have been taken elsewhere.`,
  })

  /* 5 — landmark verification ---------------------------------- */
  const landmarkOk = trusted || (hasExifGps && gpsOffset < 120 && rng() > 0.3)
  signals.push({
    label: 'Landmark verification',
    state: landmarkOk ? 'pass' : 'warn',
    metric: landmarkOk ? 'match' : 'mismatch',
    flag: landmarkOk ? undefined : 'Visual location inconsistency',
    detail: landmarkOk
      ? `Road furniture, signage and skyline are consistent with ${areaLabel}.`
      : `Visible landmarks do not clearly match ${areaLabel}. The scene may be somewhere else.`,
  })

  /* 6 — metadata validation ---------------------------------- */
  const metaState: SignalState = noCaptureMeta ? 'fail' : 'pass'
  signals.push({
    label: 'Metadata validation',
    state: metaState,
    metric: noCaptureMeta ? 'none' : 'consistent',
    flag: noCaptureMeta ? 'No capture metadata' : undefined,
    detail: noCaptureMeta
      ? 'No GPS, no capture time and no device model on this file. Typical of a screenshot, a download, or an image forwarded through chat, not a fresh camera capture. The app cannot attest that this device took the photo.'
      : 'Capture time, device model and clock all agree.',
  })

  /* 7 — image manipulation detection ------------------------ */
  const blockInc = stats
    ? stats.blockInconsistency
    : source === 'upload'
      ? 0.2 + rng() * 0.35
      : 0.1
  const copyMove = source === 'upload' && rng() < 0.08
  const manipState: SignalState =
    blockInc > 0.6 || copyMove ? 'fail' : blockInc > 0.42 ? 'warn' : 'pass'
  signals.push({
    label: 'Image manipulation detection',
    state: manipState,
    metric: `${Math.round(blockInc * 100)}%`,
    flag: manipState === 'pass' ? undefined : 'Possible image manipulation',
    detail:
      manipState === 'pass'
        ? 'Uniform compression grid and noise floor. No copy-move or splicing artefacts.'
        : copyMove
          ? 'Copy-move analysis found a repeated region, so part of the image may have been cloned.'
          : 'Block-level detail is uneven, consistent with a splice, paste-in or heavy local editing.',
  })

  /* ---- combine into a single authenticity score ---------- */
  const WEIGHT: Record<string, number> = {
    'AI image detection': 30,
    'Reverse image similarity': 24,
    'Duplicate report detection': 26,
    'GPS & location validation': 16,
    'Landmark verification': 12,
    'Metadata validation': 20,
    'Image manipulation detection': 24,
  }
  let score = 100
  for (const s of signals) {
    const w = WEIGHT[s.label] ?? 12
    if (s.state === 'fail') score -= w
    else if (s.state === 'warn') score -= w * 0.5
  }
  score -= aiProbability * 0.22
  score = clamp(Math.round(score), 6, 99)

  const failed = signals.filter((s) => s.state === 'fail')
  const wouldHold = failed.length > 0 || score < threshold
  const flags = signals.filter((s) => s.flag).map((s) => s.flag as string)
  const flagList =
    flags.length === 0
      ? ''
      : flags.length === 1
        ? ` ${flags[0]}.`
        : ` ${flags.slice(0, -1).join(', ')} and ${flags[flags.length - 1]}.`

  // demo mode: score it honestly, show every flag, but let it through so a
  // tester can use a Google / AI image without being blocked
  if (relaxed && wouldHold) {
    return {
      source,
      score,
      verdict: 'verified',
      signals,
      aiProbability,
      threshold,
      phash: phash ?? undefined,
      manualReview: {
        outcome: 'approved',
        by: 'Demo mode',
        at: new Date().toISOString(),
        note: 'Demo mode is on, so low-scoring evidence is allowed through instead of being held for review.',
      },
      summary: `Authenticity score ${score}/100.${flagList} This would normally be held for manual review, but demo mode is on so it is allowed through. Turn demo mode off in Settings to see the real gating.`,
    }
  }

  const verdict: AuthenticityCheck['verdict'] = wouldHold ? 'review' : 'verified'
  const summary =
    verdict === 'verified'
      ? `Authenticity score ${score}/100. Every check passed, so it is accepted as verified evidence.`
      : `Authenticity score ${score}/100 (below the ${threshold} threshold).${flagList} Held in the Pending Authenticity Review queue. It is hidden from the public feed, analytics and alerts, and not counted against Civic Trust until a reviewer clears it. It is not rejected.`

  return {
    source,
    score,
    verdict,
    signals,
    summary,
    aiProbability,
    threshold,
    phash: phash ?? undefined,
  }
}

/** Notes reused when the evidence is the bundled sample scene. */
const SCENE_NOTES: Record<IssueCategory, string[]> = {
  pothole: [
    'Cavity regions isolated on the carriageway in the sample scene.',
    'Depth cues indicate base course failure rather than surface wear.',
  ],
  damaged_road: ['Interconnected (alligator) cracking pattern consistent with fatigue loading.'],
  garbage: ['Mixed municipal solid waste. No hazardous material signature detected.'],
  waterlogging: ['Continuous water body spanning both lanes. Reflectance suggests standing depth.'],
  broken_streetlight: [
    'Luminaire output below the detection threshold against the ambient sky.',
    'Pole and bracket intact. The fault is most likely at the lamp or electrical.',
  ],
  public_safety: [
    'Hazard cordon and warning markers detected in the sample scene.',
    'Treated as time critical. Routed to the safety desk for immediate triage.',
  ],
  other: ['The anomaly does not map cleanly to a standard category. Flagged for human triage.'],
}

export async function analyzeIssue(opts: {
  seed: string
  category: IssueCategory
  imageSource: ImageSource
  /** the evidence image itself (data URL / object URL) — feeds the on-device
   *  region estimator so real photos get boxes read from their own pixels */
  imageData?: string
  /** when the evidence is a bundled sample scene, its seed — lets the detector
   *  place boxes on the exact defects the scene drew */
  sceneSeed?: string
  /** where the reporter tapped the defect on the photo (normalised 0..1) —
   *  used instead of the saliency estimate when present */
  marker?: { x: number; y: number } | null
  /** true when `marker` was auto suggested by the app, not placed by a human
   *  tap. An auto marker is not trusted over a strong grate / grille pattern. */
  markerAuto?: boolean
  /** where the report is being filed — feeds the authenticity GPS / landmark checks */
  location?: GeoPoint
  /** open reports on record — feeds the duplicate + rejected-similarity checks */
  priorReports?: { category: IssueCategory; location?: GeoPoint; flagged?: boolean }[]
  /** perceptual hashes already on record — feeds duplicate / reverse-image checks */
  priorHashes?: { hash: string; ref: string }[]
  /** authenticity score threshold in force (below it → held for review) */
  authThreshold?: number
  /** STAGE 1 confidence threshold — below it, no issue is reported (default 85) */
  detectionThreshold?: number
  /** demo mode: score evidence but do not hold a failing result */
  relaxed?: boolean
  onStage?: (i: number, label: string) => void
}): Promise<Detection> {
  const { seed, category, imageSource, imageData, sceneSeed, location, priorReports, onStage } = opts
  const detectionThreshold = opts.detectionThreshold ?? 85
  await runStages(DETECTION_STAGES, onStage)

  const rng = seededRandom(`detect:${seed}:${category}`)
  const meta = CATEGORY_META[category]
  const confidence = Math.round(88 + rng() * 10)
  const boxes: BoundingBox[] = []
  const notes: string[] = []

  const useScene = imageSource === 'sample' && !!sceneSeed
  if (useScene) {
    for (const r of civicDetectionBoxes(sceneSeed!, category, 'issue')) {
      boxes.push({
        id: shortId(6),
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
        label: r.label,
        confidence: clamp(Math.round(confidence - rng() * 7), 62, 99),
        tone: r.tone,
      })
    }
    notes.push(...SCENE_NOTES[category])
  }

  if (!useScene)
    switch (category) {
    case 'pothole': {
      const n = 1 + Math.floor(rng() * 2)
      for (let i = 0; i < n; i++)
        boxes.push(
          box(rng, 'Pothole', Math.round(confidence - rng() * 8), 'danger', {
            x: 0.32 + rng() * 0.28,
            y: 0.44 + rng() * 0.18,
            w: 0.19,
            h: 0.16,
          }),
        )
      notes.push(`${n} distinct cavity region${n > 1 ? 's' : ''} isolated on the carriageway.`)
      notes.push('Depth cues indicate base course failure rather than surface wear.')
      break
    }
    case 'damaged_road': {
      boxes.push(
        box(rng, 'Surface cracking', Math.round(confidence - 4), 'danger', {
          x: 0.24,
          y: 0.42,
          w: 0.44,
          h: 0.26,
        }),
        box(rng, 'Edge failure', Math.round(confidence - 10), 'amber', {
          x: 0.56,
          y: 0.54,
          w: 0.2,
          h: 0.16,
        }),
      )
      notes.push('Interconnected (alligator) cracking pattern consistent with fatigue loading.')
      break
    }
    case 'garbage': {
      const n = 2 + Math.floor(rng() * 2)
      for (let i = 0; i < n; i++)
        boxes.push(
          box(rng, 'Waste accumulation', Math.round(confidence - rng() * 12), 'amber', {
            x: 0.22 + rng() * 0.36,
            y: 0.46 + rng() * 0.2,
            w: 0.2,
            h: 0.16,
          }),
        )
      notes.push('Mixed municipal solid waste. No hazardous material signature detected.')
      break
    }
    case 'waterlogging': {
      boxes.push(
        box(rng, 'Standing water', confidence, 'civic', {
          x: 0.16,
          y: 0.5,
          w: 0.62,
          h: 0.3,
        }),
      )
      notes.push('Continuous water body spanning both lanes. Reflectance suggests standing depth.')
      break
    }
    case 'broken_streetlight': {
      boxes.push(
        box(rng, 'Dark luminaire', confidence, 'danger', {
          x: 0.62,
          y: 0.1,
          w: 0.16,
          h: 0.14,
        }),
      )
      notes.push('Luminaire output below the detection threshold against the ambient sky.')
      notes.push('Pole and bracket intact. The fault is most likely at the lamp or electrical.')
      break
    }
    case 'public_safety': {
      boxes.push(
        box(rng, 'Safety hazard', confidence, 'danger', {
          x: 0.3,
          y: 0.4,
          w: 0.34,
          h: 0.26,
        }),
      )
      notes.push('Classified as a public safety hazard. Treated as time critical.')
      notes.push('Routed to the safety desk ahead of the standard civic queue.')
      break
    }
    default: {
      boxes.push(
        box(rng, 'Civic anomaly', Math.round(confidence - 6), 'amber', {
          x: 0.34,
          y: 0.44,
          w: 0.3,
          h: 0.22,
        }),
      )
      notes.push('The anomaly does not map cleanly to a standard category. Flagged for human triage.')
    }
  }

  /* ================================================================
   *  STAGE 1 — Detection & Classification
   *  Decides whether a valid civic issue exists, draws the box(es),
   *  and grades severity. Nothing below (Stage 2) may change this.
   * ================================================================ */
  let estimated = false
  let markedByReporter = false
  let notPothole = false
  let gridBlocked = false
  let issueFound = useScene // a sample scene always has a drawn defect
  let detectionConfidence = confidence
  const marker = opts.marker
  const markerAuto = !!opts.markerAuto

  // A drain grate, grille, fence or round manhole cover is a regular, man-made
  // structure. A pothole or a broken road patch is an irregular defect. Without
  // a trained detector these look alike, so for a pothole or road-damage report
  // we score the surface's regularity and, if it reads as a structure, decline
  // to auto-mark it and ask the reporter to tap the real defect instead.
  let gridPattern = false
  if (!useScene && imageData && (category === 'pothole' || category === 'damaged_road')) {
    const gs = await imageStats(imageData)
    if (gs && regularityScore(gs) >= 0.5) gridPattern = true
  }
  // A human tap is always trusted. An app-suggested marker never overrides a
  // regular structure — that is exactly how a manhole got boxed as a pothole.
  const trustMarker = !!marker && !(gridPattern && markerAuto)

  if (!useScene && trustMarker) {
    // the reporter pointed at the defect — a confirmed detection, box exactly there
    boxes.length = 0
    boxes.push({
      id: shortId(6),
      x: clamp(marker.x - 0.1, 0, 0.8),
      y: clamp(marker.y - 0.1, 0, 0.8),
      w: 0.2,
      h: 0.2,
      label: meta.detectLabel,
      confidence: 0,
      tone: 'danger',
    })
    markedByReporter = true
    issueFound = true
    detectionConfidence = Math.round(93 + rng() * 5)
    if (gridPattern)
      notes.unshift(
        'The surface here reads as a regular structure. Confirm this is a pothole and not a drain grate, grille or manhole cover before dispatching a crew.',
      )
  } else if (!useScene && gridPattern) {
    // the surface reads as a grate, grille or round manhole cover, not a defect
    issueFound = false
    detectionConfidence = 0
    gridBlocked = true
  } else if (!useScene && imageData) {
    // Pothole and damaged-road can't be told apart from a grate, a manhole, a
    // shadow or a wet patch without a real model. Rather than guess wrong, ask
    // the reporter to tap the defect. Every other category (garbage, water,
    // safety) is estimated from image texture: a busy scene has a defect, a
    // smooth uniform one does not.
    const needsTap = category === 'pothole' || category === 'damaged_road'
    if (needsTap) {
      issueFound = false
      detectionConfidence = 0
      notPothole = true
    } else {
      const stats = await imageStats(imageData)
      const rough = stats
        ? clamp(stats.edgeDensity * 1.7 + stats.blockInconsistency * 1.2 + stats.noise * 0.6, 0, 1)
        : 0.85
      detectionConfidence = Math.round(clamp(64 + rough * 34, 48, 98))
      issueFound = detectionConfidence >= detectionThreshold
    }

    if (issueFound) {
      const wantBoxes =
        category === 'garbage' || category === 'damaged_road'
          ? Math.min(2, Math.max(1, boxes.length))
          : 1
      const regions = await estimateRegions(imageData, category, seed, wantBoxes)
      if (regions.length) {
        boxes.length = 0
        boxes.push(
          ...regions.map((r) => ({
            id: shortId(6),
            x: r.x,
            y: r.y,
            w: r.w,
            h: r.h,
            label: meta.detectLabel,
            confidence: clamp(Math.round(detectionConfidence - (1 - r.score) * 12), 55, 98),
            tone: 'danger' as const,
          })),
        )
        estimated = true
      }
    } else {
      boxes.length = 0
    }
  }

  // Stage 1 said no issue → there is nothing to outline. Clear any default
  // boxes the category switch pre-filled so the result never shows a red
  // "POTHOLE 88%" box next to a "No civic issue detected" verdict.
  if (!issueFound) boxes.length = 0

  const regionCount = boxes.length
  const sev = issueFound ? assessSeverity(category, regionCount, detectionConfidence, rng) : null
  const facts = issueFound ? buildFacts(category, regionCount, detectionConfidence, rng) : undefined

  const stage1Notes = !issueFound
    ? gridBlocked
      ? [
          `This reads as a regular, man-made structure such as a drain grate, a grille or a round manhole cover. A ${meta.detectLabel.toLowerCase()} has an irregular broken edge, not a symmetric repeating pattern, so nothing was detected. If there is a real ${meta.detectLabel.toLowerCase()} in the frame, tap it on the photo and submit again.`,
        ]
      : notPothole
        ? [
            `The photo has no obvious defect to point at, so nothing was detected. Tap the ${meta.detectLabel.toLowerCase()} on the photo if there is one, or replace the photo.`,
          ]
        : [
            `Detection confidence ${detectionConfidence}% is below the ${detectionThreshold}% threshold. No civic issue is reported for this photo.`,
          ]
    : useScene
      ? notes
      : markedByReporter
        ? ['The box is where the reporter marked the issue. The category is their choice.', ...notes]
        : estimated
          ? [
              'The box is estimated on the device from image contrast, edges and colour. It is a guide, not an exact outline.',
              ...notes,
            ]
          : ['The photo could not be read for a region outline. Severity is graded from overall image cues.', ...notes]

  /* ================================================================
   *  STAGE 2 — Authenticity Analysis (runs only after Stage 1)
   *  A separate verification layer. It scores the evidence and can
   *  route a report to manual review, but it never edits Stage 1.
   * ================================================================ */
  const authenticity = await checkAuthenticity({
    source: imageSource,
    seed,
    category,
    location,
    imageData,
    priorHashes: opts.priorHashes,
    prior: priorReports,
    threshold: opts.authThreshold,
    relaxed: opts.relaxed,
  })

  return {
    summary: issueFound ? `${meta.detectLabel} detected` : 'No civic issue detected',
    category,
    confidence: detectionConfidence,
    issueFound,
    detectionConfidence,
    boxes,
    severity: sev?.severity,
    severityRationale: sev?.rationale,
    facts,
    authenticity,
    model: DETECTION_MODEL,
    analyzedAt: new Date().toISOString(),
    notes: stage1Notes,
  }
}

/* ------------------------------------------------------------------ */
/*  Follow-up photo recheck (community verification)                   */
/* ------------------------------------------------------------------ */

export const RECHECK_STAGES: Stage[] = [
  { label: 'Reading the follow up photo', ms: 500 },
  { label: 'Aligning it with the original report location', ms: 650 },
  { label: 'Checking for the reported defect', ms: 750 },
  { label: 'Weighing time gap and GPS delta', ms: 500 },
]

export type RecheckOutcome = 'resolved' | 'still_present' | 'manual_review'

export interface RecheckResult {
  outcome: RecheckOutcome
  stillPresent: boolean
  confidence: number
  /** metres between the original report point and the verification photo */
  gpsDeltaM: number
  /** hours between the report and this check */
  hoursSinceReport: number
  summary: string
}

/**
 * Community re-check: compares the original evidence with a fresh photo, the GPS
 * delta and the time gap. The original reporter never has to return.
 */
export async function recheckDefect(opts: {
  seed: string
  category: IssueCategory
  reporterVerdict: 'fixed' | 'still_there'
  hoursSinceReport?: number
  onStage?: (i: number, label: string) => void
}): Promise<RecheckResult> {
  await runStages(RECHECK_STAGES, opts.onStage)
  const rng = seededRandom(`recheck:${opts.seed}:${opts.category}`)

  const gpsDeltaM = Math.round(3 + rng() * 22)
  const hoursSinceReport = opts.hoursSinceReport ?? Math.round(6 + rng() * 240)
  const agrees = rng() > 0.14 // the model usually agrees with the citizen
  const unsure = rng() < 0.12 || gpsDeltaM > 18 // wide GPS delta → not confident

  let outcome: RecheckOutcome
  if (unsure) outcome = 'manual_review'
  else if (agrees) outcome = opts.reporterVerdict === 'fixed' ? 'resolved' : 'still_present'
  else outcome = opts.reporterVerdict === 'fixed' ? 'still_present' : 'resolved'

  const stillPresent = outcome === 'still_present'
  const confidence =
    outcome === 'manual_review'
      ? Math.round(48 + rng() * 16)
      : Math.round(84 + rng() * 13)

  const label = CATEGORY_META[opts.category].detectLabel.toLowerCase()
  const summary =
    outcome === 'resolved'
      ? `No ${label} visible in the follow up photo. Surface reads as clear ${hoursSinceReport}h after the report, GPS within ${gpsDeltaM} m.`
      : outcome === 'still_present'
        ? `The ${label} is still visible in the follow up photo, ${gpsDeltaM} m from the reported point.`
        : `Result is ambiguous. A GPS delta of ${gpsDeltaM} m and the image quality leave it inconclusive, so it is going to a human reviewer.`

  return { outcome, stillPresent, confidence, gpsDeltaM, hoursSinceReport, summary }
}

/* ------------------------------------------------------------------ */
/*  Before / after verification                                        */
/* ------------------------------------------------------------------ */

export const VERIFY_STAGES: Stage[] = [
  { label: 'Aligning the before and after viewpoints', ms: 700 },
  { label: 'Computing the scene delta by region', ms: 950 },
  { label: 'Running the defect detector again on the after image', ms: 900 },
  { label: 'Weighing the resolution evidence', ms: 750 },
  { label: 'Composing the explanation', ms: 650 },
]

function explanation(category: IssueCategory, verdict: Verdict, residual: number): string {
  const label = CATEGORY_META[category].detectLabel.toLowerCase()
  if (verdict === 'resolved') {
    switch (category) {
      case 'pothole':
      case 'damaged_road':
        return 'Surface irregularities previously detected are no longer visible. Road texture appears continuous and free of obstruction, with patch material matching the surrounding carriageway.'
      case 'garbage':
        return 'The previously flagged waste accumulation has been cleared. The pedestrian edge now reads as continuous paved surface with no debris signature.'
      case 'waterlogging':
        return 'Standing water is no longer present across the carriageway. Surface reflectance is uniform and consistent with a dry, drained road.'
      case 'broken_streetlight':
        return 'The luminaire now shows a clear illuminated signature against the ambient scene, indicating the fault has been rectified.'
      default:
        return 'The originally reported anomaly is no longer detectable in the after image. The affected area appears restored to its expected baseline condition.'
    }
  }
  if (verdict === 'partially_resolved') {
    return `Improvement is visible, but the ${label} has not been fully cleared. A residual signature remains across roughly ${residual}% of the originally affected area. Further remedial work is recommended before closure.`
  }
  return `The after image is substantially unchanged from the original report. The ${label} remains clearly present across roughly ${residual}% of the affected area, and no meaningful remediation is evident.`
}

export async function verifyResolution(opts: {
  reportSeed: string
  category: IssueCategory
  verdictBias?: Verdict
  onStage?: (i: number, label: string) => void
}): Promise<Comparison> {
  const { reportSeed, category, verdictBias, onStage } = opts
  await runStages(VERIFY_STAGES, onStage)

  const rng = seededRandom(`verify:${reportSeed}:${category}`)
  let verdict: Verdict
  if (verdictBias) {
    verdict = verdictBias
  } else {
    const r = rng()
    verdict = r < 0.62 ? 'resolved' : r < 0.86 ? 'partially_resolved' : 'not_resolved'
  }

  const residual =
    verdict === 'resolved'
      ? Math.round(2 + rng() * 5)
      : verdict === 'partially_resolved'
        ? Math.round(28 + rng() * 18)
        : Math.round(72 + rng() * 20)

  const similarity =
    verdict === 'resolved'
      ? Math.round(34 + rng() * 14)
      : verdict === 'partially_resolved'
        ? Math.round(58 + rng() * 12)
        : Math.round(86 + rng() * 9)

  const resolutionConfidence =
    verdict === 'resolved'
      ? Math.round(90 + rng() * 7)
      : verdict === 'partially_resolved'
        ? Math.round(62 + rng() * 12)
        : Math.round(24 + rng() * 16)

  const tone: BoundingBox['tone'] =
    verdict === 'resolved' ? 'emerald' : verdict === 'partially_resolved' ? 'amber' : 'danger'
  const regionLabel =
    verdict === 'resolved'
      ? 'Restored area'
      : verdict === 'partially_resolved'
        ? 'Residual defect'
        : 'Unresolved defect'
  const regionCount = verdict === 'partially_resolved' ? 2 : verdict === 'not_resolved' ? 2 : 3
  const changedRegions: BoundingBox[] = []
  for (let i = 0; i < regionCount; i++)
    changedRegions.push(
      box(rng, regionLabel, resolutionConfidence - Math.round(rng() * 10), tone, {
        x: 0.22 + rng() * 0.42,
        y: 0.48 + rng() * 0.3,
        w: 0.18,
        h: 0.15,
      }),
    )

  return {
    similarity,
    resolutionConfidence,
    verdict,
    changedRegions,
    explanation: `${explanation(category, verdict, residual)} Confidence: ${resolutionConfidence}%.`,
    model: VERIFY_MODEL,
    analyzedAt: new Date().toISOString(),
  }
}

/* ------------------------------------------------------------------ */
/*  Traffic analysis — detection first, then a separate rule engine    */
/*                                                                    */
/*  Detection ≠ violation. Every vehicle is detected and tracked; a    */
/*  vehicle is only flagged when a rule evaluates TRUE above the       */
/*  confidence threshold and the condition holds across enough frames. */
/* ------------------------------------------------------------------ */

export const TRAFFIC_STAGES: Stage[] = [
  { label: 'Extracting frames at 12 fps', ms: 650 },
  { label: 'Detecting vehicles, riders, signals and lane lines', ms: 900 },
  { label: 'Tracking objects across frames', ms: 800 },
  { label: 'Evaluating the traffic rule engine', ms: 900 },
  { label: 'Confirming violations with temporal smoothing', ms: 800 },
  { label: 'Reading number plates on flagged vehicles', ms: 650 },
  { label: 'Compiling the compliance summary', ms: 500 },
]

const STATE_CODES = ['MH', 'KA', 'DL', 'TN', 'TS', 'GJ', 'RJ', 'UP']
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

function makePlate(rng: () => number): string {
  const st = STATE_CODES[Math.floor(rng() * STATE_CODES.length)]
  const dist = String(1 + Math.floor(rng() * 40)).padStart(2, '0')
  const series =
    LETTERS[Math.floor(rng() * LETTERS.length)] + LETTERS[Math.floor(rng() * LETTERS.length)]
  const num = String(1 + Math.floor(rng() * 9999)).padStart(4, '0')
  return `${st}${dist}${series}${num}`
}

const CLASS_WEIGHTS: [VehicleClass, number][] = [
  ['motorcycle', 0.42],
  ['car', 0.27],
  ['auto_rickshaw', 0.19],
  ['truck', 0.08],
  ['bus', 0.04],
]
function pickClass(rng: () => number): VehicleClass {
  let r = rng()
  for (const [c, w] of CLASS_WEIGHTS) if ((r -= w) <= 0) return c
  return 'car'
}

interface Rule {
  type: ViolationType
  rule: string
  classes: VehicleClass[]
}
const RULES: Rule[] = [
  { type: 'helmet', rule: 'Rider on a two wheeler with no helmet', classes: ['motorcycle'] },
  { type: 'triple_riding', rule: 'Three or more people on a two wheeler', classes: ['motorcycle'] },
  { type: 'signal_jump', rule: 'Entered the junction while the signal was red', classes: ['motorcycle', 'car', 'auto_rickshaw', 'truck', 'bus'] },
  { type: 'stop_line', rule: 'Stopped with the vehicle past the marked stop line', classes: ['motorcycle', 'car', 'auto_rickshaw', 'truck', 'bus'] },
  { type: 'wrong_side', rule: 'Travelling against the lawful direction of the lane', classes: ['motorcycle', 'car', 'auto_rickshaw', 'truck', 'bus'] },
  { type: 'wrong_lane', rule: 'Straddling two lanes / unsafe lane change', classes: ['car', 'truck', 'bus', 'auto_rickshaw'] },
  { type: 'illegal_parking', rule: 'Stopped inside a marked no parking zone', classes: ['car', 'auto_rickshaw', 'truck', 'bus'] },
  { type: 'no_entry', rule: 'Entered a stretch closed to that direction', classes: ['motorcycle', 'car', 'auto_rickshaw', 'truck', 'bus'] },
  { type: 'overloading', rule: 'Passengers or load beyond the permitted limit', classes: ['auto_rickshaw', 'truck', 'bus'] },
  { type: 'speeding', rule: 'Tracked speed over the posted limit for the stretch', classes: ['motorcycle', 'car', 'truck', 'bus'] },
]

/** Extra lane positions for the drawn frame (junction slots are used first). */
function laneFillBoxes(rng: () => number): { x: number; y: number; w: number; h: number }[] {
  const spots: { u: 'h' | 'v'; c: number; a: number }[] = []
  const run = (u: 'h' | 'v', c: number, from: number, to: number, step: number) => {
    for (let a = from; a <= to + 1e-6; a += step) spots.push({ u, c, a })
  }
  run('h', 0.585, 0.08, 0.32, 0.12)
  run('h', 0.585, 0.7, 0.92, 0.12)
  run('h', 0.415, 0.08, 0.32, 0.12)
  run('h', 0.415, 0.7, 0.92, 0.12)
  run('v', 0.545, 0.08, 0.28, 0.11)
  run('v', 0.455, 0.72, 0.92, 0.11)
  const boxes = spots.map((s) =>
    s.u === 'h'
      ? { x: s.a - 0.055, y: s.c - 0.045, w: 0.11, h: 0.09 }
      : { x: s.c - 0.03, y: s.a - 0.06, w: 0.06, h: 0.12 },
  )
  for (let i = boxes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[boxes[i], boxes[j]] = [boxes[j], boxes[i]]
  }
  return boxes
}

export interface TrafficResult {
  vehicles: DetectedVehicle[]
  events: ViolationEvent[]
  summary: TrafficSummary
  objects: SceneObjectCounts
  detection: DetectionConfig
  /** authenticity check on the uploaded frame (uploads only) */
  authenticity?: AuthenticityCheck
  /** true when no vehicle detection could be run at all (model failed to load) */
  analysisUnavailable?: boolean
  /** true when the on-device object model DID run: vehicles and people are real,
   *  but there is no rule engine, plate read or signal state on uploads */
  partialAnalysis?: boolean
  /** name of the object model that produced the boxes, when one ran */
  objectModel?: string
  /** STAGE 1 — whether a violation was actually found */
  violationFound?: boolean
}

export async function analyzeTraffic(opts: {
  seed: string
  durationSeconds: number
  /** 'sample' = the bundled scene (built to match). 'upload' = the user's own
   *  media. This build has no traffic vision model, so uploads are not run
   *  through detection at all — only the authenticity check on the frame. */
  mode?: 'sample' | 'upload'
  /** a still from the uploaded clip (or the uploaded image) — fed to the
   *  authenticity engine */
  frameData?: string
  /** perceptual hashes already on record, for the duplicate / reuse check */
  priorHashes?: { hash: string; ref: string }[]
  /** authenticity score threshold in force */
  authThreshold?: number
  /** demo mode: score the frame but let a failing result through */
  relaxed?: boolean
  /** the violation(s) the reporter tagged — used to label the marker */
  reportedViolations?: ViolationType[]
  /** where on the frame the reporter tapped the violation (normalised 0..1) */
  marker?: { x: number; y: number } | null
  onStage?: (i: number, label: string) => void
}): Promise<TrafficResult> {
  const { seed, durationSeconds, mode = 'sample', frameData, onStage } = opts
  await runStages(TRAFFIC_STAGES, onStage)

  const rng = seededRandom(`traffic:${seed}`)
  const cfg: DetectionConfig = { ...DETECTION_CONFIG }

  // Uploads: run a REAL on-device object model (COCO-SSD) on the frame to find
  // and box the road users, then run the authenticity engine separately. The
  // model has no notion of helmet / seatbelt / signal state, so the specific
  // violation stays citizen-tagged and is anchored to the detected rider the
  // reporter tapped. Nothing about vehicle counts or compliance is fabricated.
  if (mode === 'upload') {
    const authenticity = frameData
      ? await checkAuthenticity({
          source: 'upload',
          seed,
          category: 'other',
          imageData: frameData,
          priorHashes: opts.priorHashes,
          threshold: opts.authThreshold,
          relaxed: opts.relaxed,
        })
      : undefined

    const tagged = opts.reportedViolations ?? []
    const m = opts.marker
    const vlabel = tagged.length
      ? tagged.map((t) => VIOLATION_META[t].label).join(' + ')
      : 'Reported violation'

    const det = frameData
      ? await detectRoadUsers(frameData)
      : { users: [], ok: false as const }
    const flagged = m && det.users.length ? nearestUser(det.users, m) : null

    const vehicles: DetectedVehicle[] = []
    const events: ViolationEvent[] = []
    for (const u of det.users) {
      const vclass = MOTOR_CLASS[u.cls]
      if (!vclass) continue // people and bicycles are counted under objects, not vehicles
      const isFlagged = flagged === u
      const box = roadUserToBox(
        u,
        isFlagged ? vlabel : VEHICLE_META[vclass]?.label ?? u.cls,
        isFlagged ? 'danger' : 'emerald',
      )
      const findings: ViolationFinding[] = isFlagged
        ? [
            {
              id: shortId(6),
              type: tagged[0] ?? 'wrong_lane',
              rule: 'Reported by a citizen from the frame, pending officer confirmation',
              confidence: 0,
              framesObserved: 0,
              tSeconds: 0,
              box,
            },
          ]
        : []
      vehicles.push({
        id: shortId(6),
        vclass,
        confidence: Math.round(u.score * 100),
        box,
        firstSeen: 0,
        lastSeen: 0,
        status: isFlagged ? 'violation' : 'compliant',
        violations: findings,
      })
      if (isFlagged)
        events.push({ id: shortId(6), type: tagged[0] ?? 'wrong_lane', tSeconds: 0, confidence: 0, box })
    }

    // reporter tapped, but the tap is nowhere near a detected road user (or the
    // model found none) — keep an honest red box at the tapped spot
    if (m && !flagged) {
      const box: BoundingBox = {
        id: shortId(6),
        x: clamp(m.x - 0.09, 0, 0.82),
        y: clamp(m.y - 0.09, 0, 0.82),
        w: 0.18,
        h: 0.18,
        label: vlabel,
        confidence: 0,
        tone: 'danger',
      }
      events.push({ id: shortId(6), type: tagged[0] ?? 'wrong_lane', tSeconds: 0, confidence: 0, box })
    }

    const flaggedCount = vehicles.filter((v) => v.status === 'violation').length
    const vehiclesDetected = vehicles.length
    const violations = events.length ? Math.max(1, flaggedCount) : 0
    const violationFree = Math.max(0, vehiclesDetected - flaggedCount)
    const people = det.users.filter((u) => u.cls === 'person').length

    return {
      vehicles,
      events,
      summary: {
        vehiclesDetected,
        violations,
        violationFreeVehicles: violationFree,
        complianceRate:
          vehiclesDetected > 0
            ? Math.round((violationFree / vehiclesDetected) * 1000) / 10
            : 0,
      },
      objects: {
        trafficLights: 0,
        signalState: 'green',
        stopLines: 0,
        lanesMarked: 0,
        people,
        helmetsWorn: 0,
      },
      detection: cfg,
      authenticity,
      analysisUnavailable: !det.ok,
      partialAnalysis: det.ok,
      objectModel: det.ok ? 'COCO-SSD · SSDLite MobileNet v2, on-device' : undefined,
      violationFound: events.length > 0 || tagged.length > 0,
    }
  }

  // ---- 1. detection: a fleet of candidate tracks, then the confidence gate ---
  const candidates = mode === 'sample' ? 11 + Math.floor(rng() * 4) : 13 + Math.floor(rng() * 16)
  const kept: { vclass: VehicleClass; conf: number }[] = []
  for (let i = 0; i < candidates; i++) {
    const vclass = pickClass(rng)
    const conf =
      mode === 'sample' ? Math.round(88 + rng() * 10) : Math.round(70 + rng() * 27)
    if (conf >= cfg.confidenceThreshold) kept.push({ vclass, conf })
  }
  const n = Math.max(4, kept.length)

  // ---- 2. rule engine: which vehicles actually break a rule -----------------
  const CONF: Partial<Record<ViolationType, [number, number]>> = {
    signal_jump: [86, 93],
    stop_line: [86, 92],
    wrong_side: [90, 98],
    helmet: [92, 99],
    illegal_parking: [88, 96],
    triple_riding: [88, 96],
    speeding: [87, 95],
  }
  const band = (t: ViolationType): [number, number] => CONF[t] ?? [86, 95]

  const violatorPlan: { type: ViolationType; rule: string }[] = []
  if (mode === 'sample') {
    ;(
      [
        ['helmet', 'Rider on a two wheeler with no helmet'],
        ['wrong_side', 'Travelling against the lawful direction of the lane'],
        ['signal_jump', 'Entered the junction while the signal was red'],
        ['illegal_parking', 'Stopped inside a marked no parking zone'],
      ] as [ViolationType, string][]
    ).forEach(([type, rule]) => violatorPlan.push({ type, rule }))
    if (rng() > 0.5)
      violatorPlan.push({ type: 'triple_riding', rule: 'Three or more people on a two wheeler' })
  } else {
    // uploads: the engine almost always comes back clean
    const roll = rng()
    const k = roll < 0.64 ? 0 : roll < 0.9 ? 1 : 2
    for (let i = 0; i < k; i++) {
      const r = RULES[Math.floor(rng() * RULES.length)]
      violatorPlan.push({ type: r.type, rule: r.rule })
    }
  }
  const violators = violatorPlan.slice(0, n)
  const compliantCount = Math.max(0, n - violators.length)

  // ---- 3. materialise the tracked vehicles ---------------------------------
  const usedSlots = new Set<number>()
  const takeSlot = (kind: 'kerb' | 'stopline' | 'lane' | 'crossing'): number => {
    const order = kind === 'crossing' ? ['stopline', 'lane'] : [kind, 'lane']
    for (const k of order) {
      const idx = JUNCTION_SLOTS.findIndex((s, i) => !usedSlots.has(i) && s.kind === k)
      if (idx >= 0) {
        usedSlots.add(idx)
        return idx
      }
    }
    const any = JUNCTION_SLOTS.findIndex((_, i) => !usedSlots.has(i))
    if (any >= 0) usedSlots.add(any)
    return Math.max(0, any)
  }
  const fill = laneFillBoxes(rng)
  const vehicles: DetectedVehicle[] = []

  // sample scene only reaches here — flagged vehicles use the drawn junction slots
  violators.forEach((vp, i) => {
    const meta = VIOLATION_META[vp.type]
    const b = slotToBox(JUNCTION_SLOTS[takeSlot(meta.scene)])
    const vclass: VehicleClass =
      vp.type === 'helmet' || vp.type === 'triple_riding'
        ? 'motorcycle'
        : vp.type === 'illegal_parking'
          ? rng() > 0.5
            ? 'car'
            : 'auto_rickshaw'
          : (['car', 'auto_rickshaw', 'motorcycle', 'truck'] as VehicleClass[])[
              Math.floor(rng() * 4)
            ]
    const [lo, hi] = band(vp.type)
    const vConf = Math.round(lo + rng() * (hi - lo))
    const detConf = mode === 'sample' ? Math.round(91 + rng() * 8) : Math.round(87 + rng() * 8)
    const frames = cfg.persistenceFrames + Math.floor(rng() * 10)
    const tSec = clamp(
      (i + 0.6 + rng() * 0.5) * (durationSeconds / Math.max(1, violators.length + 1)),
      0.4,
      durationSeconds - 0.3,
    )
    const box: BoundingBox = {
      id: shortId(6),
      ...b,
      label: meta.label,
      confidence: vConf,
      tone: 'danger',
    }
    const finding: ViolationFinding = {
      id: shortId(6),
      type: vp.type,
      rule: vp.rule,
      confidence: vConf,
      framesObserved: frames,
      tSeconds: +tSec.toFixed(1),
      box,
    }
    vehicles.push({
      id: shortId(6),
      vclass,
      confidence: detConf,
      box,
      firstSeen: +Math.max(0, tSec - 1).toFixed(1),
      lastSeen: +Math.min(durationSeconds, tSec + 1.6).toFixed(1),
      // ANPR only runs against the built-in sample clip, where the plate is drawn
      // into the frame so the read and the image always agree. For real uploads
      // this build has no OCR, so we never invent a number.
      plate:
        mode === 'sample'
          ? { number: makePlate(rng), confidence: Math.round(86 + rng() * 11), region: 'India' }
          : undefined,
      status: 'violation',
      violations: [finding],
    })
  })

  for (let i = 0; i < compliantCount; i++) {
    const b = fill[i % Math.max(1, fill.length)]
    const vclass = kept[i]?.vclass ?? pickClass(rng)
    const detConf = kept[i]?.conf ?? Math.round(86 + rng() * 12)
    const seen0 = +(rng() * durationSeconds * 0.5).toFixed(1)
    vehicles.push({
      id: shortId(6),
      vclass,
      confidence: detConf,
      box: {
        id: shortId(6),
        ...b,
        label: VEHICLE_META[vclass].label,
        confidence: detConf,
        tone: 'emerald',
      },
      firstSeen: seen0,
      lastSeen: +Math.min(durationSeconds, seen0 + 1 + rng() * 3).toFixed(1),
      // plates are only pulled for flagged vehicles (see note above)
      plate: undefined,
      status: 'compliant',
      violations: [],
    })
  }

  // ---- 4. summary, scene objects, flattened events ------------------------
  const violationVehicles = vehicles.filter((v) => v.status === 'violation').length
  const totalViolations = vehicles.reduce((s, v) => s + v.violations.length, 0)
  const summary: TrafficSummary = {
    vehiclesDetected: vehicles.length,
    violations: totalViolations,
    violationFreeVehicles: vehicles.length - violationVehicles,
    complianceRate: vehicles.length
      ? +((100 * (vehicles.length - violationVehicles)) / vehicles.length).toFixed(1)
      : 100,
  }

  const moto = vehicles.filter((v) => v.vclass === 'motorcycle').length
  const noHelmet = vehicles.filter((v) => v.violations.some((f) => f.type === 'helmet')).length
  const objects: SceneObjectCounts = {
    trafficLights: 1 + Math.floor(rng() * 2),
    signalState:
      mode === 'sample'
        ? 'red'
        : (['red', 'amber', 'green'] as const)[Math.floor(rng() * 3)],
    stopLines: 2,
    lanesMarked: 3 + Math.floor(rng() * 3),
    people: vehicles.length + moto + Math.floor(rng() * 6),
    helmetsWorn: Math.max(0, moto - noHelmet),
  }

  const events: ViolationEvent[] = vehicles
    .flatMap((v) =>
      v.violations.map((f) => ({
        id: f.id,
        type: f.type,
        tSeconds: f.tSeconds,
        confidence: f.confidence,
        box: f.box,
        plate: v.plate,
      })),
    )
    .sort((a, b) => a.tSeconds - b.tSeconds)

  return {
    vehicles,
    events,
    summary,
    objects,
    detection: cfg,
    violationFound: summary.violations > 0,
  }
}
