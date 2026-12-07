/**
 * A self-contained "sample city" the user can load with one tap to see every
 * feature populated with realistic data: the map, ward analytics, the trust
 * score, evidence packs, community verification, the authenticity engine and
 * history. Everything here is deterministic and prefixed so `removeDemoData`
 * can pull it back out cleanly. Nothing in here talks to the AI pipeline.
 */
import type {
  AuthenticityCheck,
  Comparison,
  DetectedVehicle,
  Detection,
  EvidenceRecord,
  GeoPoint,
  IssueCategory,
  IssueStatus,
  Report,
  SafetyKind,
  Severity,
  TimelineEvent,
  TrafficAnalysis,
  ViolationEvent,
  ViolationType,
} from '@/types'
import { civicDetectionBoxes, civicScene, trafficPoster } from './placeholders'
import { VIOLATION_META } from './catalog'
import { enrichLocation, localityById, pointInLocality } from './localities'

export const DEMO_REPORT_PREFIX = 'TE-DEMO-'
export const DEMO_TRAFFIC_PREFIX = 'TE-TRF-DEMO-'
export const DEMO_EVIDENCE_PREFIX = 'EV-DEMO-'

export function isDemoId(id: string): boolean {
  return (
    id.startsWith(DEMO_REPORT_PREFIX) ||
    id.startsWith(DEMO_TRAFFIC_PREFIX) ||
    id.startsWith(DEMO_EVIDENCE_PREFIX)
  )
}

const REPORTER = { name: 'Demo citizen', email: 'demo@thirdeye.app' }

/** A small cast of citizens so the community feed reads like a real locality. */
const CITIZENS: { name: string; email: string }[] = [
  { name: 'Asha Reddy', email: 'asha.reddy@example.in' },
  { name: 'Ravi Teja', email: 'ravi.teja@example.in' },
  { name: 'Priya Nair', email: 'priya.nair@example.in' },
  { name: 'Imran Sheikh', email: 'imran.sheikh@example.in' },
  { name: 'Sunita Rao', email: 'sunita.rao@example.in' },
  { name: 'Karthik Varma', email: 'karthik.varma@example.in' },
  { name: 'Meena Kumari', email: 'meena.kumari@example.in' },
]

/** report numbers attributed to the signed-in user (so "others see me" works) */
const MINE = new Set([1, 5, 8, 19, 23])

function reporterFor(s: Seed, me?: { name: string; email: string }): { name: string; email: string } {
  if (me && MINE.has(s.n)) return me
  return CITIZENS[s.n % CITIZENS.length]
}

const now = () => Date.now()
const ago = (hours: number) => new Date(now() - hours * 3_600_000).toISOString()
const D = 24 // hours per day

/** Place a report a short distance inside one of the demo localities. `k` spreads
 *  successive points around the town so the map and clustering stay legible. */
function spot(localityId: string, k: number): GeoPoint {
  return pointInLocality(localityById(localityId), k, 0.018)
}

/** A single accident-prone junction in Zahirabad. Several records land within a
 *  ~120 m radius here so the risk-zone engine has a clear HIGH cluster to show. */
function hotspot(jitterK: number): GeoPoint {
  const base = localityById('zahirabad')
  const a = jitterK * 2.399963
  return enrichLocation({
    lat: +(base.lat + 0.006 + Math.cos(a) * 0.0007).toFixed(6),
    lng: +(base.lng - 0.004 + Math.sin(a) * 0.0007).toFixed(6),
    accuracy: 9,
  })
}

/** The dark, isolated stretch in Zahirabad used for the sample "poorly lit" and "feels unsafe" warnings. */
function darkSpot(jitterK: number): GeoPoint {
  const base = localityById('zahirabad')
  const a = jitterK * 2.399963
  return enrichLocation({
    lat: +(base.lat - 0.0045 + Math.cos(a) * 0.0006).toFixed(6),
    lng: +(base.lng + 0.0055 + Math.sin(a) * 0.0006).toFixed(6),
    accuracy: 11,
  })
}

type AuthKind = 'exif' | 'ai' | 'web'

const PASS = (label: string, metric: string, detail: string): AuthenticityCheck['signals'][number] => ({
  label,
  state: 'pass',
  metric,
  detail,
})

function verifiedAuthenticity(source: 'camera' | 'sample'): AuthenticityCheck {
  return {
    source,
    score: 96,
    verdict: 'verified',
    aiProbability: 3,
    threshold: 70,
    summary: 'Authenticity score 96/100. Every check passed, so it is accepted as verified evidence.',
    signals: [
      PASS('AI image detection', '3%', 'AI-content probability 3%. Sensor noise and micro-texture read as a genuine camera photo.'),
      PASS('Reverse image similarity', 'n/a', 'No close match in the demo web-image index.'),
      PASS('Duplicate report detection', '0 matches', 'No matching or near-identical evidence in existing reports.'),
      PASS('GPS & location validation', '~9 m', 'Embedded GPS is ~9 m from the reported location, which is consistent.'),
      PASS('Landmark verification', 'match', 'Road furniture, signage and skyline are consistent with the reported area.'),
      PASS('Metadata validation', 'consistent', 'Capture time, device model and clock all agree.'),
      PASS('Image manipulation detection', '11%', 'Uniform compression grid and noise floor. No copy-move or splicing artefacts.'),
    ],
  }
}

/** A flagged demo report, in one of three shapes so every flag type is showable. */
function flaggedAuthenticity(kind: AuthKind = 'exif'): AuthenticityCheck {
  const base = {
    source: 'upload' as const,
    verdict: 'review' as const,
    threshold: 70,
  }
  if (kind === 'ai') {
    return {
      ...base,
      score: 31,
      aiProbability: 88,
      summary:
        'Authenticity score 31/100 (below the 70 threshold). Likely AI-generated or from the web, and possible image manipulation. Held in the Pending Authenticity Review queue.',
      signals: [
        { label: 'AI image detection', state: 'fail', metric: '88%', flag: 'Likely AI-generated or from the web', detail: 'AI-content probability 88%. Over-smooth gradients and a near-zero noise floor are consistent with a diffusion-generated image.' },
        PASS('Reverse image similarity', 'Δ19', 'No close match in the demo web-image index.'),
        PASS('Duplicate report detection', '0 matches', 'No matching evidence in existing reports.'),
        { label: 'GPS & location validation', state: 'warn', metric: 'no GPS tag', flag: undefined, detail: 'No GPS in the image metadata, so the capture point cannot be cross-checked.' },
        { label: 'Landmark verification', state: 'warn', metric: 'mismatch', flag: 'Visual location inconsistency', detail: 'Visible landmarks do not clearly match the reported area.' },
        { label: 'Metadata validation', state: 'warn', metric: 'stripped', flag: 'Metadata inconsistent', detail: 'EXIF/device metadata has been stripped, so provenance cannot be confirmed.' },
        { label: 'Image manipulation detection', state: 'warn', metric: '47%', flag: 'Possible image manipulation', detail: 'Block-level detail is uneven, consistent with heavy local editing.' },
      ],
    }
  }
  if (kind === 'web') {
    return {
      ...base,
      score: 39,
      aiProbability: 22,
      summary:
        'Authenticity score 39/100 (below the 70 threshold). Possible reused image, near-duplicate evidence and visual location inconsistency. Held in the Pending Authenticity Review queue.',
      signals: [
        { label: 'AI image detection', state: 'warn', metric: '22%', flag: undefined, detail: 'AI-content probability 22%. Mostly photographic, some re-compression artefacts.' },
        { label: 'Reverse image similarity', state: 'fail', metric: 'Δ5', flag: 'Possible reused image', detail: 'Closely matches a known web image (stock: wet asphalt close-up). The photo may be from the internet rather than the scene.' },
        { label: 'Duplicate report detection', state: 'warn', metric: 'Δ8', flag: 'Near-duplicate evidence', detail: 'Evidence is very similar to an existing report. It may be the same incident, or a shared forward.' },
        { label: 'GPS & location validation', state: 'warn', metric: 'no GPS tag', flag: undefined, detail: 'No GPS in the image metadata (typical of a forwarded image).' },
        { label: 'Landmark verification', state: 'warn', metric: 'mismatch', flag: 'Visual location inconsistency', detail: 'Visible landmarks do not clearly match the reported area.' },
        PASS('Metadata validation', 'consistent', 'File timestamps are internally consistent.'),
        PASS('Image manipulation detection', '18%', 'No copy-move or splicing artefacts.'),
      ],
    }
  }
  return {
    ...base,
    score: 44,
    aiProbability: 19,
    summary:
      'Authenticity score 44/100 (below the 70 threshold). Location mismatch and metadata inconsistent. Held in the Pending Authenticity Review queue.',
    signals: [
      PASS('AI image detection', '19%', 'AI-content probability 19%. Reads as a real photograph.'),
      PASS('Reverse image similarity', 'n/a', 'No close match in the demo web-image index.'),
      PASS('Duplicate report detection', '0 matches', 'No matching evidence in existing reports.'),
      { label: 'GPS & location validation', state: 'fail', metric: '~310 m', flag: 'Location mismatch', detail: 'Embedded GPS is ~310 m from the reported location. The photo may have been taken elsewhere.' },
      { label: 'Landmark verification', state: 'warn', metric: 'mismatch', flag: 'Visual location inconsistency', detail: 'Visible landmarks do not clearly match the reported area.' },
      { label: 'Metadata validation', state: 'warn', metric: '4d old', flag: 'Metadata inconsistent', detail: 'Capture time is ~4 days before this report, so it may predate the current condition.' },
      PASS('Image manipulation detection', '21%', 'No copy-move or splicing artefacts.'),
    ],
  }
}

function detection(
  seed: string,
  category: IssueCategory,
  _condition: 'issue' | 'resolved',
  severity: Severity,
  auth: AuthenticityCheck,
  drawBoxes: boolean,
): Detection {
  // detection always describes the ORIGINAL report photo (the before image),
  // which shows the defect even after the case is resolved
  const boxes = drawBoxes
    ? civicDetectionBoxes(seed, category, 'issue').map((b, i) => ({
        id: `${seed}-b${i}`,
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        label: b.label,
        confidence: 88 + ((i * 7) % 9),
        tone: b.tone,
      }))
    : []
  const sevText: Record<Severity, string> = {
    high: 'Wide area, affects moving traffic. Priority repair.',
    medium: 'Localised but worsening. Schedule within the week.',
    low: 'Minor and contained. Routine queue.',
  }
  return {
    summary: drawBoxes
      ? `${boxes.length || 'No'} defect region${boxes.length === 1 ? '' : 's'} isolated in the frame.`
      : 'Category and severity graded from the photo.',
    category,
    // spread 86 to 97 deterministically so the feed doesn't read a flat "AI 92%"
    confidence: 86 + (Array.from(seed).reduce((a, c) => a + c.charCodeAt(0), 0) % 12),
    boxes,
    model: 'ThirdEye Vision 2.4',
    analyzedAt: seed.includes('resolved') ? ago(2) : ago(1),
    notes: drawBoxes
      ? ['Location and capture time read from the photo.', 'Severity graded from the image, not entered by the citizen.']
      : ['No live vision model in this build, so defect regions are not outlined on a real photo.', 'Severity graded from overall image cues, not entered by the citizen.'],
    severity,
    severityRationale: sevText[severity],
    facts: [
      { label: 'Surface', value: category === 'garbage' ? 'Footpath / kerb' : 'Carriageway' },
      { label: 'Extent', value: severity === 'high' ? 'Lane width' : 'Under 1 m' },
    ],
    authenticity: auth,
  }
}

function comparison(): Comparison {
  return {
    similarity: 19,
    resolutionConfidence: 94,
    verdict: 'resolved',
    changedRegions: [],
    explanation: 'The defect region is gone in the after image and the surrounding scene matches, with the same kerb line and the same signage.',
    model: 'ThirdEye Compare 1.3',
    analyzedAt: ago(2),
  }
}

function timeline(status: IssueStatus, createdH: number, opts: { community?: boolean; comparison?: boolean } = {}): TimelineEvent[] {
  const t: TimelineEvent[] = [{ status: 'submitted', at: ago(createdH), note: 'Report submitted with photo, GPS and timestamp.' }]
  if (status === 'submitted') return t
  t.push({ status: 'under_review', at: ago(createdH - 3), note: 'AI classified the issue and graded severity. Routed to the ward desk.', actor: 'ThirdEye' })
  if (status === 'under_review') return t
  t.push({ status: 'awaiting_verification', at: ago(createdH - 20), note: 'Marked fixed by the department. Nearby citizens asked to confirm.', actor: 'Ward desk' })
  if (status === 'awaiting_verification') return t
  t.push({
    status: 'resolved',
    at: ago(Math.max(1, createdH - 40)),
    note: opts.comparison
      ? 'Before/after comparison confirmed the fix. Evidence pack generated.'
      : opts.community
        ? 'Three nearby citizens confirmed the fix. Case closed.'
        : 'Marked resolved.',
    actor: opts.comparison ? 'ThirdEye Compare' : 'Community',
  })
  return t
}

type Seed = {
  n: number
  title: string
  category: IssueCategory
  safetyKind?: SafetyKind
  loc: string
  k: number
  /** pin at the shared Zahirabad accident junction instead of a spread point */
  hot?: boolean
  /** pin inside a small demo cluster of reports about one dark, isolated stretch */
  dark?: boolean
  /** filed without a photo, held as an unverified citizen report */
  photoless?: boolean
  status: IssueStatus
  severity: Severity
  ageH: number
  resolvedVia?: 'community' | 'comparison'
  flagged?: boolean
  /** which authenticity failure shape to use when `flagged` */
  authKind?: AuthKind
  confirmations?: number
}

const REPORT_SEEDS: Seed[] = [
  // Zahirabad, the demo "home" locality
  { n: 1, title: 'Deep pothole on the main road', category: 'pothole', loc: 'zahirabad', k: 1, status: 'submitted', severity: 'high', ageH: 3 },
  { n: 2, title: 'Garbage piling up on the footpath', category: 'garbage', loc: 'zahirabad', k: 2, status: 'under_review', severity: 'medium', ageH: 1 * D },
  { n: 3, title: 'Fallen tree blocking the bypass', category: 'public_safety', safetyKind: 'fallen_tree', loc: 'zahirabad', k: 3, status: 'submitted', severity: 'high', ageH: 6 },
  { n: 4, title: 'Streetlight dead for over a week', category: 'broken_streetlight', loc: 'zahirabad', k: 4, status: 'awaiting_verification', severity: 'medium', ageH: 5 * D, confirmations: 2 },
  { n: 5, title: 'Waterlogging across the RTC junction', category: 'waterlogging', loc: 'zahirabad', k: 5, status: 'awaiting_verification', severity: 'high', ageH: 3 * D },
  { n: 6, title: 'Recurring accidents at the NH-161 crossing', category: 'public_safety', safetyKind: 'accident_zone', loc: 'zahirabad', k: 6, hot: true, status: 'under_review', severity: 'high', ageH: 30 },
  { n: 19, title: 'Two-wheeler skid on the NH-161 curve', category: 'public_safety', safetyKind: 'accident', loc: 'zahirabad', k: 9, hot: true, status: 'resolved', severity: 'high', ageH: 12 * D, resolvedVia: 'community', confirmations: 2 },
  { n: 20, title: 'Auto and car collision at the junction', category: 'public_safety', safetyKind: 'accident', loc: 'zahirabad', k: 11, hot: true, status: 'under_review', severity: 'high', ageH: 4 * D },
  { n: 21, title: 'Damaged median at the accident junction', category: 'damaged_road', loc: 'zahirabad', k: 13, hot: true, status: 'submitted', severity: 'medium', ageH: 8 * D },
  { n: 7, title: 'Road surface broken up near the school', category: 'damaged_road', loc: 'zahirabad', k: 7, status: 'resolved', severity: 'high', ageH: 8 * D, resolvedVia: 'comparison' },
  { n: 8, title: 'Overflowing bins by the bus stand', category: 'garbage', loc: 'zahirabad', k: 8, status: 'resolved', severity: 'low', ageH: 20 * D, resolvedVia: 'community', confirmations: 3 },

  // Sangareddy, the "walk to another town" locality
  { n: 9, title: 'Gas leak reported near the market', category: 'public_safety', safetyKind: 'gas_leak', loc: 'sangareddy', k: 1, status: 'submitted', severity: 'high', ageH: 2 },
  { n: 10, title: 'Pothole cluster outside the collectorate', category: 'pothole', loc: 'sangareddy', k: 2, status: 'under_review', severity: 'medium', ageH: 18 },
  { n: 11, title: 'Road closed for drain work on Main Road', category: 'public_safety', safetyKind: 'road_closure', loc: 'sangareddy', k: 3, status: 'awaiting_verification', severity: 'medium', ageH: 2 * D },
  { n: 12, title: 'Drain overflow floods the lane', category: 'waterlogging', loc: 'sangareddy', k: 4, status: 'resolved', severity: 'medium', ageH: 26 * D, resolvedVia: 'comparison' },
  { n: 13, title: 'Streetlight flickering all night', category: 'broken_streetlight', loc: 'sangareddy', k: 5, status: 'submitted', severity: 'low', ageH: 40 * D },
  { n: 14, title: 'Pothole reported from a forwarded photo', category: 'pothole', loc: 'sangareddy', k: 6, status: 'under_review', severity: 'high', ageH: 26 * D, flagged: true, authKind: 'web' },
  { n: 26, title: 'Garbage pile with an AI-generated look', category: 'garbage', loc: 'sangareddy', k: 8, status: 'under_review', severity: 'medium', ageH: 9, flagged: true, authKind: 'ai' },

  // Sadasivpet + Patancheru, spread for the map and ward analytics
  { n: 15, title: 'Crowd congestion outside the temple', category: 'public_safety', safetyKind: 'crowd', loc: 'sadasivpet', k: 1, status: 'submitted', severity: 'medium', ageH: 10 },
  { n: 16, title: 'Edge of the carriageway collapsing', category: 'damaged_road', loc: 'sadasivpet', k: 2, status: 'under_review', severity: 'high', ageH: 50 * D },
  { n: 17, title: 'Garbage dump beside the school wall', category: 'garbage', loc: 'patancheru', k: 1, status: 'submitted', severity: 'medium', ageH: 55 * D },
  { n: 18, title: 'Unsafe scaffolding over the footpath', category: 'public_safety', safetyKind: 'unsafe_construction', loc: 'patancheru', k: 2, status: 'resolved', severity: 'high', ageH: 60 * D, resolvedVia: 'comparison' },

  // Photoless safety alerts, filed on the go, no picture
  { n: 22, title: 'Public fight near the bus stand', category: 'public_safety', safetyKind: 'public_disturbance', loc: 'sangareddy', k: 7, photoless: true, status: 'submitted', severity: 'medium', ageH: 1 },
  // A corroborated cluster: three citizens report the same fire within minutes
  { n: 23, title: 'Smoke and fire near the timber yard', category: 'public_safety', safetyKind: 'fire', loc: 'zahirabad', k: 20, hot: true, photoless: true, status: 'submitted', severity: 'high', ageH: 1.5 },
  { n: 24, title: 'Fire at the timber yard, spreading', category: 'public_safety', safetyKind: 'fire', loc: 'zahirabad', k: 21, hot: true, photoless: true, status: 'submitted', severity: 'high', ageH: 1.2 },
  { n: 25, title: 'Timber yard fire, smoke over the road', category: 'public_safety', safetyKind: 'fire', loc: 'zahirabad', k: 22, hot: true, photoless: true, status: 'under_review', severity: 'high', ageH: 0.8 },

  // One dark, isolated stretch. Two streetlight outages and three residents saying it feels unsafe,
  // so the Nearby map has a "poorly lit" and a "feels unsafe" warning to show. Sample data only.
  { n: 27, title: 'Lane behind the school is pitch dark at night', category: 'broken_streetlight', loc: 'zahirabad', k: 31, dark: true, status: 'submitted', severity: 'medium', ageH: 6 * D },
  { n: 28, title: 'Two streetlights out along the back lane', category: 'broken_streetlight', loc: 'zahirabad', k: 32, dark: true, status: 'under_review', severity: 'medium', ageH: 4 * D },
  { n: 29, title: 'Isolated stretch, feels unsafe to walk alone after dark', category: 'public_safety', safetyKind: 'unsafe_area', loc: 'zahirabad', k: 33, dark: true, photoless: true, status: 'submitted', severity: 'medium', ageH: 5 * D },
  { n: 30, title: 'Residents avoid this lane after sunset', category: 'public_safety', safetyKind: 'unsafe_area', loc: 'zahirabad', k: 34, dark: true, photoless: true, status: 'submitted', severity: 'medium', ageH: 3 * D },
  { n: 31, title: 'No one around here after dark, feels unsafe', category: 'public_safety', safetyKind: 'unsafe_area', loc: 'zahirabad', k: 35, dark: true, photoless: true, status: 'under_review', severity: 'medium', ageH: 2 * D },
]

function buildReport(s: Seed, me?: { name: string; email: string }): Report {
  const id = `${DEMO_REPORT_PREFIX}${String(s.n).padStart(2, '0')}`
  const seed = id.toLowerCase()
  const isResolved = s.status === 'resolved'

  if (s.photoless) {
    return {
      id,
      title: s.title,
      category: s.category,
      safetyKind: s.safetyKind,
      description: `${s.title}. Filed from the demo dataset without a photo to show the unverified safety-report flow.`,
      status: s.status,
      severity: s.severity,
      createdAt: ago(s.ageH),
      updatedAt: ago(s.ageH),
      location: s.hot ? hotspot(s.k) : s.dark ? darkSpot(s.k) : spot(s.loc, s.k),
      beforeImage: '',
      unverified: true,
      timeline: [
        { status: 'submitted', at: ago(s.ageH), note: 'Safety alert filed without a photo. Location and time captured.', actor: 'Third Eye' },
        ...(s.status === 'under_review'
          ? [{ status: 'under_review' as const, at: ago(Math.max(0.2, s.ageH - 0.3)), note: 'Corroborated by nearby reports. Routed to the safety desk.', actor: 'Third Eye' }]
          : []),
      ],
      reporter: reporterFor(s, me),
    }
  }
  // demo photos are generated scenes, so their detection boxes line up with the
  // drawn defect whether the report is presented as a sample or an upload
  const imgSource: 'sample' | 'upload' = s.flagged ? 'upload' : 'sample'
  const auth = s.flagged ? flaggedAuthenticity(s.authKind) : verifiedAuthenticity('sample')
  const det = detection(seed, s.category, isResolved ? 'resolved' : 'issue', s.severity, auth, true)

  const confirmations = s.confirmations
    ? Array.from({ length: s.confirmations }).map((_, i) => ({
        id: `${id}-c${i}`,
        verdict: 'fixed' as const,
        by: ['A. Rao', 'S. Menon', 'K. Iyer', 'M. Fernandes'][i % 4],
        at: ago(Math.max(1, s.ageH - 22 - i * 3)),
        distanceM: 40 + i * 35,
        note: i === 0 ? 'Walked past this morning. The surface is smooth again.' : undefined,
        aiCheck:
          i === 0
            ? {
                outcome: 'resolved' as const,
                stillPresent: false,
                confidence: 91,
                gpsDeltaM: 12,
                summary: 'After photo matches the original framing and the defect region is clear.',
              }
            : undefined,
      }))
    : undefined

  return {
    id,
    title: s.title,
    category: s.category,
    safetyKind: s.safetyKind,
    description: `${s.title}. Logged from the demo dataset so you can see how a report moves through Third Eye.`,
    status: s.status,
    severity: s.severity,
    createdAt: ago(s.ageH),
    updatedAt: ago(Math.max(1, s.ageH - (isResolved ? 40 : s.status === 'submitted' ? 0 : 4))),
    location: s.hot ? hotspot(s.k) : s.dark ? darkSpot(s.k) : spot(s.loc, s.k),
    beforeImage: civicScene({ seed, category: s.category, condition: 'issue' }),
    afterImage: s.resolvedVia === 'comparison' ? civicScene({ seed: `${seed}:after`, category: s.category, condition: 'resolved' }) : undefined,
    imageSource: imgSource,
    detection: det,
    comparison: s.resolvedVia === 'comparison' ? comparison() : undefined,
    confirmations,
    resolvedVia: s.resolvedVia,
    timeline: timeline(s.status, s.ageH, { community: s.resolvedVia === 'community', comparison: s.resolvedVia === 'comparison' }),
    reporter: reporterFor(s, me),
  }
}

// ---- traffic -----------------------------------------------------------------

const CFG = { confidenceThreshold: 85, persistenceFrames: 4, fps: 12 }

function box(i: number, tone: 'danger' | 'emerald') {
  const cols = 4
  const x = 0.08 + (i % cols) * 0.22
  const y = 0.16 + Math.floor(i / cols) * 0.26
  return { id: `bx${i}`, x, y, w: 0.14, h: 0.13, label: 'vehicle', confidence: 90, tone }
}

function plate(i: number) {
  const st = ['MH', 'KA', 'DL', 'TS', 'GJ', 'RJ'][i % 6]
  return { number: `${st}${10 + i}${String.fromCharCode(65 + i)}${String.fromCharCode(70 + (i % 5))}${1000 + i * 137}`, confidence: 88 + (i % 8), region: 'India' }
}

function vehicle(i: number, vclass: DetectedVehicle['vclass'], violation?: ViolationType): DetectedVehicle {
  const flagged = !!violation
  const b = box(i, flagged ? 'danger' : 'emerald')
  const findings = violation
    ? [
        {
          id: `vf${i}`,
          type: violation,
          rule: VIOLATION_META[violation].blurb,
          confidence: 90 + (i % 6),
          framesObserved: CFG.persistenceFrames + (i % 8),
          tSeconds: +(1.5 + i * 1.3).toFixed(1),
          box: b,
        },
      ]
    : []
  return {
    id: `veh${i}`,
    vclass,
    confidence: 86 + (i % 12),
    box: b,
    firstSeen: +(i * 0.4).toFixed(1),
    lastSeen: +(i * 0.4 + 2.5).toFixed(1),
    plate: flagged ? plate(i) : undefined,
    status: flagged ? 'violation' : 'compliant',
    violations: findings,
  }
}

function buildTraffic(
  n: number,
  fileName: string,
  ageH: number,
  loc: string,
  spec: { vclass: DetectedVehicle['vclass']; violation?: ViolationType }[],
  mediaKind: 'video' | 'image' = 'video',
  hot = false,
): TrafficAnalysis {
  const id = `${DEMO_TRAFFIC_PREFIX}${String(n).padStart(2, '0')}`
  const vehicles = spec.map((v, i) => vehicle(i, v.vclass, v.violation))
  const events: ViolationEvent[] = vehicles.flatMap((v) =>
    v.violations.map((f) => ({ id: f.id, type: f.type, tSeconds: f.tSeconds, confidence: f.confidence, box: f.box, plate: v.plate })),
  )
  const violations = events.length
  const scene = vehicles.map((v) => ({
    vclass: v.vclass,
    box: { x: v.box.x, y: v.box.y, w: v.box.w, h: v.box.h },
    status: v.status,
    violation: v.violations[0]?.type,
    plate: v.plate?.number,
  }))
  return {
    id,
    fileName,
    durationSeconds: 22,
    createdAt: ago(ageH),
    location: hot ? hotspot(20 + n) : spot(loc, 9 + n),
    vehicles,
    events,
    summary: {
      vehiclesDetected: vehicles.length,
      violations,
      violationFreeVehicles: vehicles.length - vehicles.filter((v) => v.status === 'violation').length,
      complianceRate: +((100 * (vehicles.length - vehicles.filter((v) => v.status === 'violation').length)) / vehicles.length).toFixed(1),
    },
    objects: { trafficLights: 2, signalState: 'red', stopLines: 2, lanesMarked: 4, people: vehicles.length + 4, helmetsWorn: 3 },
    detection: CFG,
    status: 'complete',
    posterImage: trafficPoster(id, scene),
    mediaKind,
  }
}

// ---- assembly --------------------------------------------------------------

export interface DemoData {
  reports: Report[]
  traffic: TrafficAnalysis[]
  evidence: EvidenceRecord[]
}

export function buildDemoData(me?: { name: string; email: string }): DemoData {
  const reports = REPORT_SEEDS.map((s) => buildReport(s, me))

  const evidence: EvidenceRecord[] = reports
    .filter((r) => r.resolvedVia === 'comparison')
    .map((r) => ({
      id: `${DEMO_EVIDENCE_PREFIX}${r.id.slice(DEMO_REPORT_PREFIX.length)}`,
      reportId: r.id,
      title: r.title,
      category: r.category,
      verdict: r.comparison?.verdict,
      location: r.location,
      generatedAt: ago(1 * D),
      fileName: `ThirdEye-Evidence-${r.id}.pdf`,
    }))

  const traffic = [
    buildTraffic(
      1,
      'zahirabad-nh161-junction.mp4',
      6,
      'zahirabad',
      [
        { vclass: 'motorcycle', violation: 'helmet' },
        { vclass: 'car', violation: 'signal_jump' },
        { vclass: 'auto_rickshaw', violation: 'signal_jump' },
        { vclass: 'car', violation: 'speeding' },
        { vclass: 'car' },
        { vclass: 'motorcycle' },
        { vclass: 'truck' },
        { vclass: 'car' },
        { vclass: 'auto_rickshaw' },
        { vclass: 'motorcycle' },
        { vclass: 'car' },
        { vclass: 'bus' },
      ],
      'video',
      true,
    ),
    buildTraffic(
      2,
      'zahirabad-nh161-0830.mp4',
      30,
      'zahirabad',
      [
        { vclass: 'car', violation: 'speeding' },
        { vclass: 'motorcycle', violation: 'signal_jump' },
        { vclass: 'car', violation: 'stop_line' },
        { vclass: 'auto_rickshaw' },
        { vclass: 'truck' },
        { vclass: 'car' },
        { vclass: 'motorcycle' },
        { vclass: 'bus' },
      ],
      'video',
      true,
    ),
    buildTraffic(3, 'sangareddy-main-road-signal.mp4', 2 * D, 'sangareddy', [
      { vclass: 'car' },
      { vclass: 'car' },
      { vclass: 'motorcycle' },
      { vclass: 'auto_rickshaw' },
      { vclass: 'truck' },
      { vclass: 'car' },
      { vclass: 'motorcycle' },
      { vclass: 'bus' },
    ]),
    buildTraffic(
      4,
      'sadasivpet-bypass-still.jpg',
      4 * D,
      'sadasivpet',
      [
        { vclass: 'car', violation: 'stop_line' },
        { vclass: 'car' },
        { vclass: 'motorcycle' },
        { vclass: 'truck' },
        { vclass: 'car' },
        { vclass: 'auto_rickshaw' },
      ],
      'image',
    ),
  ]

  return { reports, traffic, evidence }
}
