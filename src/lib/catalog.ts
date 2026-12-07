import type {
  IdType,
  IssueCategory,
  IssueStatus,
  SafetyKind,
  Severity,
  VehicleClass,
  Verdict,
  ViolationType,
} from '@/types'

/** Object classes the detector recognises. A detection is never a violation by itself. */
export const VEHICLE_META: Record<VehicleClass, { label: string }> = {
  motorcycle: { label: 'Motorcycle' },
  car: { label: 'Car' },
  auto_rickshaw: { label: 'Auto rickshaw' },
  truck: { label: 'Truck' },
  bus: { label: 'Bus' },
}

/** Detection gate — everything below the threshold, or that does not persist
 *  across enough frames, is dropped before the rule engine runs. */
export const DETECTION_CONFIG = {
  confidenceThreshold: 85,
  persistenceFrames: 4,
  fps: 12,
}

export const CATEGORY_META: Record<
  IssueCategory,
  { label: string; detectLabel: string; blurb: string }
> = {
  pothole: {
    label: 'Pothole',
    detectLabel: 'Pothole',
    blurb: 'Road surface cavity or depression',
  },
  garbage: {
    label: 'Garbage',
    detectLabel: 'Garbage accumulation',
    blurb: 'Uncollected solid waste or dumping',
  },
  waterlogging: {
    label: 'Waterlogging',
    detectLabel: 'Standing water',
    blurb: 'Stagnant water on carriageway',
  },
  damaged_road: {
    label: 'Damaged Road',
    detectLabel: 'Road surface damage',
    blurb: 'Cracking, rutting or edge failure',
  },
  broken_streetlight: {
    label: 'Broken Streetlight',
    detectLabel: 'Non-functional streetlight',
    blurb: 'Outage or damaged luminaire',
  },
  public_safety: {
    label: 'Public Safety',
    detectLabel: 'Public safety hazard',
    blurb: 'Fire, flooding, obstruction or crowd risk',
  },
  other: {
    label: 'Other',
    detectLabel: 'Civic anomaly',
    blurb: 'Unclassified civic issue',
  },
}

export const CATEGORY_ORDER: IssueCategory[] = [
  'pothole',
  'garbage',
  'waterlogging',
  'damaged_road',
  'broken_streetlight',
  'public_safety',
  'other',
]

export const SAFETY_KIND_META: Record<SafetyKind, { label: string; icon: string }> = {
  fire: { label: 'Fire incident', icon: '🔥' },
  fallen_tree: { label: 'Fallen tree', icon: '🌳' },
  flooding: { label: 'Flooding', icon: '🌊' },
  gas_leak: { label: 'Gas leak', icon: '⛽' },
  unsafe_construction: { label: 'Unsafe construction', icon: '🏗' },
  road_obstruction: { label: 'Road obstruction', icon: '🚧' },
  accident: { label: 'Recent accident', icon: '💥' },
  accident_zone: { label: 'Accident-prone zone', icon: '⚠️' },
  crowd: { label: 'Crowd congestion', icon: '👥' },
  road_closure: { label: 'Road closure', icon: '⛔' },
  public_disturbance: { label: 'Public disturbance', icon: '🚨' },
  unsafe_area: { label: 'Area feels unsafe', icon: '🌙' },
}

export const SAFETY_KIND_ORDER: SafetyKind[] = [
  'fire',
  'gas_leak',
  'flooding',
  'fallen_tree',
  'road_obstruction',
  'road_closure',
  'unsafe_construction',
  'accident',
  'accident_zone',
  'crowd',
  'public_disturbance',
  'unsafe_area',
]

export const STATUS_META: Record<
  IssueStatus,
  { label: string; tone: 'civic' | 'amber' | 'emerald'; step: number }
> = {
  submitted: { label: 'Submitted', tone: 'civic', step: 0 },
  under_review: { label: 'Under Review', tone: 'amber', step: 1 },
  awaiting_verification: { label: 'Awaiting Verification', tone: 'amber', step: 2 },
  resolved: { label: 'Resolved', tone: 'emerald', step: 3 },
}

export const STATUS_FLOW: IssueStatus[] = [
  'submitted',
  'under_review',
  'awaiting_verification',
  'resolved',
]

export const SEVERITY_META: Record<Severity, { label: string; tone: 'emerald' | 'amber' | 'danger' }> =
  {
    low: { label: 'Low', tone: 'emerald' },
    medium: { label: 'Medium', tone: 'amber' },
    high: { label: 'High', tone: 'danger' },
  }

export const VERDICT_META: Record<
  Verdict,
  { label: string; tone: 'emerald' | 'amber' | 'danger' }
> = {
  resolved: { label: 'Resolved', tone: 'emerald' },
  partially_resolved: { label: 'Partially Resolved', tone: 'amber' },
  not_resolved: { label: 'Not Resolved', tone: 'danger' },
}

export const ID_META: Record<
  IdType,
  { label: string; hint: string; placeholder: string; pattern: RegExp }
> = {
  aadhaar: {
    label: 'Aadhaar',
    hint: '12-digit UIDAI number',
    placeholder: '1234 5678 9012',
    pattern: /^\d{4}\s?\d{4}\s?\d{4}$/,
  },
  voter_id: {
    label: 'Voter ID (EPIC)',
    hint: '10-character EPIC number',
    placeholder: 'ABC1234567',
    pattern: /^[A-Za-z]{3}\d{7}$/,
  },
  driving_licence: {
    label: 'Driving Licence',
    hint: 'State code + number',
    placeholder: 'MH12 20110012345',
    pattern: /^[A-Za-z]{2}[\s-]?\d{2}[\s-]?\d{4,11}$/,
  },
  passport: {
    label: 'Passport',
    hint: '1 letter + 7 digits',
    placeholder: 'A1234567',
    pattern: /^[A-Za-z]\d{7}$/,
  },
}

export const AUTHENTICITY_META: Record<
  'verified' | 'review' | 'rejected',
  { label: string; tone: 'emerald' | 'amber' | 'danger' }
> = {
  verified: { label: 'Verified evidence', tone: 'emerald' },
  review: { label: 'Requires manual review', tone: 'amber' },
  rejected: { label: 'Rejected', tone: 'danger' },
}

/** `scene` doubles as the junction slot the renderer pins the marker to. The
 *  first four are drawn with a bespoke cue in the sample scene; the rest are
 *  fully in the analysis (timeline, plate, confidence) with a generic marker. */
export const VIOLATION_META: Record<
  ViolationType,
  { label: string; blurb: string; scene: 'lane' | 'stopline' | 'kerb' | 'crossing'; showcase: boolean }
> = {
  helmet: {
    label: 'Helmet violation',
    blurb: 'Rider without protective headgear',
    scene: 'lane',
    showcase: true,
  },
  signal_jump: {
    label: 'Signal jumping',
    blurb: 'Crossed on a red phase (red light violation)',
    scene: 'stopline',
    showcase: true,
  },
  wrong_side: {
    label: 'Wrong-side driving',
    blurb: 'Travelling against the lawful flow',
    scene: 'lane',
    showcase: true,
  },
  illegal_parking: {
    label: 'Illegal parking',
    blurb: 'Vehicle stopped in a no-parking zone',
    scene: 'kerb',
    showcase: true,
  },
  seatbelt: {
    label: 'Seat belt violation',
    blurb: 'Driver or front passenger unbelted',
    scene: 'lane',
    showcase: false,
  },
  speeding: {
    label: 'Speeding',
    blurb: 'Speed over the posted limit for the stretch',
    scene: 'lane',
    showcase: false,
  },
  wrong_lane: {
    label: 'Lane violation',
    blurb: 'Straddling lanes or an unsafe lane change',
    scene: 'lane',
    showcase: false,
  },
  mobile_use: {
    label: 'Mobile phone use',
    blurb: 'Handling a phone while driving',
    scene: 'lane',
    showcase: false,
  },
  triple_riding: {
    label: 'Triple riding',
    blurb: 'Three or more on a two-wheeler',
    scene: 'lane',
    showcase: false,
  },
  overloading: {
    label: 'Overloading',
    blurb: 'Passengers or cargo beyond the safe limit',
    scene: 'lane',
    showcase: false,
  },
  stop_line: {
    label: 'Stop line violation',
    blurb: 'Halted past the marked stop line',
    scene: 'stopline',
    showcase: false,
  },
  zebra_blocking: {
    label: 'Zebra crossing violation',
    blurb: 'Vehicle stopped on the pedestrian crossing',
    scene: 'crossing',
    showcase: false,
  },
  no_entry: {
    label: 'No entry violation',
    blurb: 'Entered a road closed to that direction',
    scene: 'lane',
    showcase: false,
  },
  illegal_uturn: {
    label: 'Illegal U-turn',
    blurb: 'U-turn where it is prohibited',
    scene: 'lane',
    showcase: false,
  },
  bus_lane: {
    label: 'Bus lane violation',
    blurb: 'Private vehicle in a bus-only lane',
    scene: 'lane',
    showcase: false,
  },
  footpath_driving: {
    label: 'Driving on a footpath',
    blurb: 'Motor vehicle on a footpath or cycle track',
    scene: 'kerb',
    showcase: false,
  },
  plate_issue: {
    label: 'Number plate missing or covered',
    blurb: 'Plate absent, hidden, dirty or altered',
    scene: 'lane',
    showcase: false,
  },
}

/** Stable display order — showcase types first. */
export const VIOLATION_ORDER = Object.keys(VIOLATION_META) as ViolationType[]
