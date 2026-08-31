import type {
  BoundingBox,
  EvidenceRecord,
  Report,
  IssueStatus,
  TimelineEvent,
  TrafficAnalysis,
} from '@/types'
import { STATUS_FLOW } from '@/lib/catalog'
import { civicScene, trafficPoster } from '@/lib/placeholders'
import { DETECTION_MODEL, VERIFY_MODEL, TRAFFIC_MODEL } from '@/lib/ai'
import { labelFor } from '@/lib/geo'

const DAY = 86_400_000
const now = new Date('2026-08-29T09:15:00+05:30').getTime()
const iso = (daysAgo: number, hour = 10) =>
  new Date(now - daysAgo * DAY + hour * 3600_000 - 10 * 3600_000).toISOString()

function timeline(status: IssueStatus, filedDaysAgo: number): TimelineEvent[] {
  const idx = STATUS_FLOW.indexOf(status)
  const notes: Record<IssueStatus, string> = {
    submitted: 'Citizen report received and queued for triage.',
    under_review: 'Assigned to ward engineering desk for assessment.',
    awaiting_verification: 'Remediation logged by field crew; awaiting after-image verification.',
    resolved: 'Verification passed. Case closed and archived.',
  }
  const actors: Record<IssueStatus, string> = {
    submitted: 'Third Eye',
    under_review: 'Ward Engineer',
    awaiting_verification: 'Field Crew #7',
    resolved: 'Third Eye Verify',
  }
  return STATUS_FLOW.slice(0, idx + 1).map((s, i) => ({
    status: s,
    at: iso(filedDaysAgo - i * Math.max(1, Math.floor(filedDaysAgo / (idx + 1)))),
    note: notes[s],
    actor: actors[s],
  }))
}

function box(
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  confidence: number,
  tone: BoundingBox['tone'],
): BoundingBox {
  return { id: `${label}-${x}-${y}`, x, y, w, h, label, confidence, tone }
}

const REPORTER = { name: 'Aarti Deshmukh', email: 'aarti.d@citizen.thirdeye.city' }

export function seedReports(): Report[] {
  const r1Loc = { lat: 19.0791, lng: 72.8802, accuracy: 12 }
  const r1: Report = {
    id: 'TE-2026-K7QX2',
    title: 'Deep pothole cluster outside Sion flyover on-ramp',
    category: 'pothole',
    description:
      'Three overlapping potholes forming across the left lane. Two-wheelers are swerving into fast-moving traffic to avoid them.',
    status: 'resolved',
    severity: 'high',
    createdAt: iso(26),
    updatedAt: iso(4),
    location: { ...r1Loc, label: labelFor(r1Loc) },
    beforeImage: civicScene({ seed: 'k7qx2', category: 'pothole', condition: 'issue' }),
    afterImage: civicScene({ seed: 'k7qx2', category: 'pothole', condition: 'resolved' }),
    reporter: REPORTER,
    timeline: timeline('resolved', 26),
    detection: {
      summary: 'Pothole detected',
      category: 'pothole',
      confidence: 96,
      model: DETECTION_MODEL,
      analyzedAt: iso(26, 11),
      notes: [
        '3 distinct cavity regions isolated on the carriageway.',
        'Largest defect estimated at 0.6 m across; depth indicative of base-course failure.',
      ],
      boxes: [
        box(0.32, 0.58, 0.17, 0.13, 'Pothole', 96, 'danger'),
        box(0.52, 0.66, 0.14, 0.11, 'Pothole', 91, 'danger'),
        box(0.44, 0.78, 0.12, 0.1, 'Pothole', 88, 'danger'),
      ],
    },
    comparison: {
      similarity: 38,
      resolutionConfidence: 94,
      verdict: 'resolved',
      model: VERIFY_MODEL,
      analyzedAt: iso(4, 12),
      explanation:
        'Surface irregularities previously detected are no longer visible. Road texture appears continuous and obstruction-free, with patch material matching the surrounding carriageway. Confidence: 94%.',
      changedRegions: [
        box(0.32, 0.58, 0.18, 0.14, 'Restored area', 94, 'emerald'),
        box(0.5, 0.66, 0.16, 0.12, 'Restored area', 92, 'emerald'),
        box(0.44, 0.78, 0.14, 0.11, 'Restored area', 90, 'emerald'),
      ],
    },
  }

  const r2Loc = { lat: 19.0725, lng: 72.8711, accuracy: 22 }
  const r2: Report = {
    id: 'TE-2026-M3P8W',
    title: 'Uncollected garbage pile blocking footpath near market gate',
    category: 'garbage',
    description: 'Waste has been accumulating for over a week. Strong odour and stray animals.',
    status: 'under_review',
    severity: 'medium',
    createdAt: iso(6),
    updatedAt: iso(2),
    location: { ...r2Loc, label: labelFor(r2Loc) },
    beforeImage: civicScene({ seed: 'm3p8w', category: 'garbage', condition: 'issue' }),
    reporter: REPORTER,
    timeline: timeline('under_review', 6),
    detection: {
      summary: 'Garbage accumulation detected',
      category: 'garbage',
      confidence: 92,
      model: DETECTION_MODEL,
      analyzedAt: iso(6, 12),
      notes: [
        'Mixed municipal solid waste; no hazardous-material signature detected.',
        'Affected footprint approx. 14 m² of the pedestrian edge.',
      ],
      boxes: [
        box(0.2, 0.6, 0.22, 0.16, 'Waste accumulation', 92, 'amber'),
        box(0.46, 0.66, 0.2, 0.15, 'Waste accumulation', 86, 'amber'),
      ],
    },
  }

  const r3Loc = { lat: 19.081, lng: 72.884, accuracy: 15 }
  const r3: Report = {
    id: 'TE-2026-T9L4H',
    title: 'Waterlogging across both lanes after morning rain',
    category: 'waterlogging',
    status: 'submitted',
    severity: 'high',
    createdAt: iso(1),
    updatedAt: iso(1),
    location: { ...r3Loc, label: labelFor(r3Loc) },
    beforeImage: civicScene({ seed: 't9l4h', category: 'waterlogging', condition: 'issue' }),
    reporter: REPORTER,
    timeline: timeline('submitted', 1),
    detection: {
      summary: 'Standing water detected',
      category: 'waterlogging',
      confidence: 95,
      model: DETECTION_MODEL,
      analyzedAt: iso(1, 11),
      notes: ['Continuous water body spanning both lanes; reflectance suggests depth > 60 mm.'],
      boxes: [box(0.16, 0.58, 0.6, 0.26, 'Standing water', 95, 'civic')],
    },
  }

  const r4Loc = { lat: 19.069, lng: 72.868, accuracy: 18 }
  const r4: Report = {
    id: 'TE-2026-B2N6D',
    title: 'Cracked and rutted road surface near school crossing',
    category: 'damaged_road',
    status: 'awaiting_verification',
    severity: 'medium',
    createdAt: iso(14),
    updatedAt: iso(3),
    location: { ...r4Loc, label: labelFor(r4Loc) },
    beforeImage: civicScene({ seed: 'b2n6d', category: 'damaged_road', condition: 'issue' }),
    afterImage: civicScene({ seed: 'b2n6d', category: 'damaged_road', condition: 'partial' }),
    reporter: REPORTER,
    timeline: timeline('awaiting_verification', 14),
    detection: {
      summary: 'Road surface damage detected',
      category: 'damaged_road',
      confidence: 90,
      model: DETECTION_MODEL,
      analyzedAt: iso(14, 12),
      notes: ['Interconnected (alligator) cracking pattern consistent with fatigue loading.'],
      boxes: [
        box(0.2, 0.46, 0.5, 0.28, 'Surface cracking', 90, 'danger'),
        box(0.62, 0.62, 0.2, 0.16, 'Edge failure', 80, 'amber'),
      ],
    },
    comparison: {
      similarity: 64,
      resolutionConfidence: 68,
      verdict: 'partially_resolved',
      model: VERIFY_MODEL,
      analyzedAt: iso(3, 12),
      explanation:
        'Improvement is visible, but the road surface damage has not been fully cleared. A residual signature remains across approximately 34% of the originally affected area. Further remedial work is recommended before closure. Confidence: 68%.',
      changedRegions: [
        box(0.24, 0.5, 0.18, 0.15, 'Residual defect', 68, 'amber'),
        box(0.5, 0.6, 0.16, 0.13, 'Residual defect', 61, 'amber'),
      ],
    },
  }

  const r5Loc = { lat: 19.0762, lng: 72.8795, accuracy: 10 }
  const r5: Report = {
    id: 'TE-2026-W5R1J',
    title: 'Streetlight out for three nights on residential stretch',
    category: 'broken_streetlight',
    status: 'resolved',
    severity: 'low',
    createdAt: iso(19),
    updatedAt: iso(9),
    location: { ...r5Loc, label: labelFor(r5Loc) },
    beforeImage: civicScene({ seed: 'w5r1j', category: 'broken_streetlight', condition: 'issue' }),
    afterImage: civicScene({ seed: 'w5r1j', category: 'broken_streetlight', condition: 'resolved' }),
    reporter: REPORTER,
    timeline: timeline('resolved', 19),
    detection: {
      summary: 'Non-functional streetlight detected',
      category: 'broken_streetlight',
      confidence: 93,
      model: DETECTION_MODEL,
      analyzedAt: iso(19, 12),
      notes: [
        'Luminaire output below detection threshold against ambient sky.',
        'Pole and bracket intact; fault likely electrical or lamp-level.',
      ],
      boxes: [box(0.66, 0.14, 0.14, 0.12, 'Dark luminaire', 93, 'danger')],
    },
    comparison: {
      similarity: 72,
      resolutionConfidence: 91,
      verdict: 'resolved',
      model: VERIFY_MODEL,
      analyzedAt: iso(9, 12),
      explanation:
        'The luminaire now shows a clear illuminated signature against the ambient scene, indicating the fault has been rectified. Confidence: 91%.',
      changedRegions: [box(0.63, 0.12, 0.2, 0.18, 'Restored area', 91, 'emerald')],
    },
  }

  return [r3, r2, r4, r1, r5]
}

export function seedTraffic(): TrafficAnalysis[] {
  return [
    {
      id: 'TE-TRF-2026-9F4A',
      fileName: 'junction-lbs-marg-0830.mp4',
      durationSeconds: 24,
      createdAt: iso(2, 9),
      location: { lat: 19.0744, lng: 72.8721, label: labelFor({ lat: 19.0744, lng: 72.8721 }) },
      status: 'complete',
      posterImage: trafficPoster('9f4a'),
      vehicles: [],
      summary: {
        vehiclesDetected: 11,
        violations: 5,
        violationFreeVehicles: 6,
        complianceRate: 54.5,
      },
      objects: {
        trafficLights: 2,
        signalState: 'red',
        stopLines: 2,
        lanesMarked: 4,
        people: 18,
        helmetsWorn: 7,
      },
      detection: { confidenceThreshold: 85, persistenceFrames: 4, fps: 12 },
      events: [
        {
          id: 'ev-1',
          type: 'helmet',
          tSeconds: 3.2,
          confidence: 94,
          box: box(0.34, 0.52, 0.14, 0.2, 'Helmet violation', 94, 'danger'),
          plate: { number: 'MH02CJ4417', confidence: 88, region: 'India' },
        },
        {
          id: 'ev-2',
          type: 'signal_jump',
          tSeconds: 7.8,
          confidence: 91,
          box: box(0.48, 0.44, 0.18, 0.22, 'Signal jumping', 91, 'danger'),
          plate: { number: 'MH01AB1234', confidence: 85, region: 'India' },
        },
        {
          id: 'ev-3',
          type: 'wrong_side',
          tSeconds: 12.5,
          confidence: 89,
          box: box(0.2, 0.5, 0.2, 0.2, 'Wrong-side driving', 89, 'danger'),
          plate: { number: 'KA05MH9021', confidence: 82, region: 'India' },
        },
        {
          id: 'ev-4',
          type: 'illegal_parking',
          tSeconds: 16.1,
          confidence: 96,
          box: box(0.62, 0.58, 0.22, 0.18, 'Illegal parking', 96, 'danger'),
          plate: { number: 'MH12DE8890', confidence: 93, region: 'India' },
        },
        {
          id: 'ev-5',
          type: 'helmet',
          tSeconds: 20.4,
          confidence: 87,
          box: box(0.4, 0.55, 0.13, 0.19, 'Helmet violation', 87, 'danger'),
          plate: { number: 'MH14GG2071', confidence: 79, region: 'India' },
        },
      ],
    },
  ]
}

export function seedEvidence(): EvidenceRecord[] {
  return [
    {
      id: 'EV-2026-K7QX2-1',
      reportId: 'TE-2026-K7QX2',
      title: 'Deep pothole cluster outside Sion flyover on-ramp',
      category: 'pothole',
      verdict: 'resolved',
      location: { lat: 19.0791, lng: 72.8802, label: labelFor({ lat: 19.0791, lng: 72.8802 }) },
      generatedAt: iso(4, 13),
      fileName: 'ThirdEye-Evidence-TE-2026-K7QX2.pdf',
    },
    {
      id: 'EV-2026-W5R1J-1',
      reportId: 'TE-2026-W5R1J',
      title: 'Streetlight out for three nights on residential stretch',
      category: 'broken_streetlight',
      verdict: 'resolved',
      location: { lat: 19.0762, lng: 72.8795, label: labelFor({ lat: 19.0762, lng: 72.8795 }) },
      generatedAt: iso(9, 13),
      fileName: 'ThirdEye-Evidence-TE-2026-W5R1J.pdf',
    },
  ]
}
