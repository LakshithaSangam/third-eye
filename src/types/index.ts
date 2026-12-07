export type IssueCategory =
  | 'pothole'
  | 'garbage'
  | 'waterlogging'
  | 'damaged_road'
  | 'broken_streetlight'
  | 'public_safety'
  | 'other'

/** Sub-type for a `public_safety` report. */
export type SafetyKind =
  | 'fire'
  | 'fallen_tree'
  | 'flooding'
  | 'gas_leak'
  | 'unsafe_construction'
  | 'road_obstruction'
  | 'accident'
  | 'accident_zone'
  | 'crowd'
  | 'road_closure'
  | 'public_disturbance'
  /** residents say this spot feels unsafe (isolated, dark, harassment). It becomes a map
   *  warning only after several different residents flag the same place. */
  | 'unsafe_area'

export type IssueStatus =
  | 'submitted'
  | 'under_review'
  | 'awaiting_verification'
  | 'resolved'

export type Severity = 'low' | 'medium' | 'high'

export type IdType = 'aadhaar' | 'voter_id' | 'driving_licence' | 'passport'

export interface KycState {
  /** phone is now optional; kept for accounts that already verified one */
  phoneVerified: boolean
  phoneNumber?: string
  /** only used in demo mode (no Firebase), where there is no real inbox to check */
  emailVerified?: boolean
  idVerified: boolean
  idType?: IdType
  /** non-reversible reference derived from the ID number — never the raw value */
  idRefHash?: string
  verifiedAt?: string
}

export type Verdict = 'resolved' | 'partially_resolved' | 'not_resolved'

export type ConfirmVerdict = 'fixed' | 'still_there'

/** A nearby citizen's one-tap check on whether a reported issue is now fixed. */
export interface Confirmation {
  id: string
  verdict: ConfirmVerdict
  /** citizen display name */
  by: string
  at: string
  /** how far the citizen was from the reported location, in metres */
  distanceM: number
  note?: string
  /** optional follow-up photo — no matched framing required */
  photo?: string
  /** present only when a photo was attached and re-checked by the model */
  aiCheck?: {
    outcome: 'resolved' | 'still_present' | 'manual_review'
    stillPresent: boolean
    confidence: number
    gpsDeltaM: number
    summary: string
  }
}

export interface GeoPoint {
  lat: number
  lng: number
  accuracy?: number
  /** 'gps' when the device really supplied it. 'fallback' is a made-up spot used when location is unavailable. */
  fix?: 'gps' | 'fallback' | 'manual'
  label?: string
  /** administrative context, filled in from the locality lookup */
  area?: string
  ward?: string
  city?: string
  district?: string
  /** stable id of the matched locality */
  localityId?: string
}

export interface BoundingBox {
  id: string
  /** all values are fractions of image dimensions, 0..1 */
  x: number
  y: number
  w: number
  h: number
  label: string
  confidence: number
  tone?: 'danger' | 'amber' | 'emerald' | 'civic'
}

export type ImageSource = 'camera' | 'upload' | 'sample'

export interface AuthenticitySignal {
  label: string
  state: 'pass' | 'warn' | 'fail'
  detail: string
  /** headline metric for this stage, e.g. "4%", "0 matches", "~12 m" */
  metric?: string
  /** short flag phrase shown when the stage does not pass */
  flag?: string
}

export interface AuthenticityCheck {
  source: ImageSource
  /** 0–100 confidence the image is an original field capture */
  score: number
  verdict: 'verified' | 'review' | 'rejected'
  signals: AuthenticitySignal[]
  summary: string
  /** 0–100 estimated probability the image is AI-generated or lifted from the web.
   *  Kept for older records. New checks set it to the AI-generated figure below. */
  aiProbability?: number
  /** 0–100 estimated chance the image is AI generated. An estimate, not proof. */
  aiGeneratedPct?: number
  /** 0–100 estimated chance the image was NOT taken at the scene: copied from the web,
   *  a screenshot, a stock image. An estimate, not proof. It is not a web search. */
  webReusePct?: number
  /** where the two percentages came from, so the panel can show its working */
  basis?: {
    /** an AI model read of the photo's visual cues was available */
    cuesRead: boolean
    model?: string
    aiPixelStats: number
    aiFromCues?: number
    aiCues: string[]
    webIndexMatch: number
    webFromCues?: number
    webCues: string[]
    photoKind?: string
  }
  /** score threshold in force when this ran (below it → held for review) */
  threshold?: number
  /** perceptual hash of the evidence image (duplicate / reverse-image checks) */
  phash?: string
  /** set once a human clears or upholds the flag from the Review Queue */
  manualReview?: { outcome: 'approved' | 'upheld'; by: string; at: string; note?: string }
}

export interface DetectionFact {
  label: string
  value: string
}

export interface Detection {
  summary: string
  category: IssueCategory
  confidence: number
  boxes: BoundingBox[]
  model: string
  analyzedAt: string
  notes: string[]
  /** STAGE 1 result — whether a valid civic issue was detected at all */
  issueFound?: boolean
  /** STAGE 1 confidence that an issue exists (distinct from per-box confidence) */
  detectionConfidence?: number
  /** AI-assessed severity (added post-MVP-v1) */
  severity?: Severity
  severityRationale?: string
  facts?: DetectionFact[]
  /** STAGE 2 — a separate verification layer, never changes STAGE 1 above */
  authenticity?: AuthenticityCheck
}

export interface Comparison {
  similarity: number
  resolutionConfidence: number
  verdict: Verdict
  changedRegions: BoundingBox[]
  explanation: string
  model: string
  analyzedAt: string
}

export interface TimelineEvent {
  status: IssueStatus
  at: string
  note?: string
  actor?: string
}

export interface Reporter {
  name: string
  email: string
}

export interface Report {
  id: string
  title: string
  category: IssueCategory
  /** additional categories the reporter also selected (primary is `category`) */
  extraCategories?: IssueCategory[]
  description?: string
  status: IssueStatus
  severity: Severity
  createdAt: string
  updatedAt: string
  location: GeoPoint
  beforeImage: string
  afterImage?: string
  imageSource?: ImageSource
  /** created from a bundled sample scene for learning — kept out of history and stats */
  isSample?: boolean
  /** present only for category 'public_safety' */
  safetyKind?: SafetyKind
  /** a safety report filed without a photo — shown but not counted in analytics /
   *  trust until nearby citizens corroborate it or a photo is added */
  unverified?: boolean
  detection?: Detection
  comparison?: Comparison
  /** nearby-citizen confirmations that the issue is (or is not) fixed */
  confirmations?: Confirmation[]
  /** how the case reached 'resolved' */
  resolvedVia?: 'community' | 'comparison' | 'manual'
  timeline: TimelineEvent[]
  reporter: Reporter
  /** Firebase uid of the account that filed it. Set by the cloud sync, absent in local/demo mode. */
  ownerUid?: string
}

export type ViolationType =
  | 'helmet'
  | 'seatbelt'
  | 'signal_jump'
  | 'speeding'
  | 'wrong_side'
  | 'wrong_lane'
  | 'illegal_parking'
  | 'mobile_use'
  | 'triple_riding'
  | 'overloading'
  | 'stop_line'
  | 'zebra_blocking'
  | 'no_entry'
  | 'illegal_uturn'
  | 'bus_lane'
  | 'footpath_driving'
  | 'plate_issue'

/** What the object detector recognises — none of these is a violation by itself. */
export type VehicleClass = 'motorcycle' | 'car' | 'truck' | 'bus' | 'auto_rickshaw'

export interface PlateRead {
  number: string
  confidence: number
  region: string
}

/** A rule-engine result: a rule evaluated TRUE for a tracked vehicle. */
export interface ViolationFinding {
  id: string
  type: ViolationType
  /** the rule that fired, in plain words */
  rule: string
  /** 0–100, already above the detection threshold */
  confidence: number
  /** consecutive frames the condition held before it was confirmed */
  framesObserved: number
  /** seconds into the clip when it was first confirmed */
  tSeconds: number
  box: BoundingBox
}

/** One tracked vehicle. Detected first; only flagged if the rule engine confirms. */
export interface DetectedVehicle {
  id: string
  vclass: VehicleClass
  /** detector confidence for the vehicle track, 0–100 */
  confidence: number
  box: BoundingBox
  firstSeen: number
  lastSeen: number
  plate?: PlateRead
  status: 'compliant' | 'violation'
  violations: ViolationFinding[]
}

export interface TrafficSummary {
  vehiclesDetected: number
  violations: number
  violationFreeVehicles: number
  /** percentage, one decimal */
  complianceRate: number
}

/** Non-vehicle detections that inform the rule engine. */
export interface SceneObjectCounts {
  trafficLights: number
  signalState: 'red' | 'amber' | 'green'
  stopLines: number
  lanesMarked: number
  people: number
  helmetsWorn: number
}

export interface DetectionConfig {
  /** ignore any detection below this confidence */
  confidenceThreshold: number
  /** a condition must hold for at least this many consecutive frames */
  persistenceFrames: number
  fps: number
}

/** Kept for the timeline / plate list — a flattened view of confirmed violations. */
export interface ViolationEvent {
  id: string
  type: ViolationType
  tSeconds: number
  confidence: number
  box: BoundingBox
  plate?: PlateRead
}

export interface TrafficAnalysis {
  id: string
  fileName: string
  durationSeconds: number
  createdAt: string
  location?: GeoPoint
  /** every tracked vehicle, compliant or not */
  vehicles: DetectedVehicle[]
  /** flattened confirmed violations (derived from vehicles) */
  events: ViolationEvent[]
  summary: TrafficSummary
  objects: SceneObjectCounts
  detection: DetectionConfig
  status: 'analyzing' | 'complete'
  posterImage: string
  /** 'image' when a still frame / screenshot was uploaded instead of a clip */
  mediaKind?: 'video' | 'image'
  /** built from the bundled sample clip — kept out of history */
  isSample?: boolean
  /** authenticity check on the uploaded frame (uploads only) */
  authenticity?: AuthenticityCheck
  /** true when no vehicle detection could be run at all (object model failed) */
  analysisUnavailable?: boolean
  /** true when the on-device object model ran: boxes and counts are real, but
   *  there is no rule engine, plate read or signal state on uploads */
  partialAnalysis?: boolean
  /** the object model that produced the boxes, when one ran */
  objectModel?: string
  /** STAGE 1 — whether any violation was found (sample: rule engine; upload: reporter tag) */
  violationFound?: boolean
  /** the reporter tagged the violation by hand (uploads); pending authority review */
  citizenReported?: boolean
  reportedViolations?: ViolationType[]
  /** what a vision model read from the photo, kept with the report so an officer
   *  sees which traffic rule each finding was matched to. Possible violations only. */
  aiRead?: {
    model: string
    sceneSummary: string
    findings: {
      ruleId: string
      name: string
      /** regulation and Motor Vehicles Act section, e.g. "MV (Driving) Regs 2017 Regulation 5(9) · MV Act s.129, 194D" */
      citation: string
      /** central reference fine. States can set their own. */
      fine: string
      confidence: number
      evidence: string
    }[]
  }
  note?: string
  reporter?: Reporter
  ownerUid?: string
}

export interface EvidenceRecord {
  id: string
  reportId: string
  title: string
  category: IssueCategory
  verdict?: Verdict
  location: GeoPoint
  generatedAt: string
  fileName: string
  ownerUid?: string
}
