import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type {
  Comparison,
  Confirmation,
  ConfirmVerdict,
  Detection,
  EvidenceRecord,
  GeoPoint,
  ImageSource,
  IssueCategory,
  IssueStatus,
  Report,
  SafetyKind,
  Severity,
  TimelineEvent,
  TrafficAnalysis,
  ViolationEvent,
} from '@/types'
import { STATUS_FLOW, STATUS_META } from '@/lib/catalog'
import { reportId as makeReportId, trafficId as makeTrafficId, shortId } from '@/lib/utils'
import { enrichLocation } from '@/lib/localities'
import { buildDemoData, isDemoId } from '@/lib/demoData'
import { seedEvidence, seedReports, seedTraffic } from './seed'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useCloudSync } from './cloudSync'

const KEY = 'thirdeye:data:v5'
const USER_KEY = 'thirdeye:user'

/** Independent nearby-citizen confirmations needed to close a case by community
 *  verification. An AI-checked "clear" photo counts double. */
export const COMMUNITY_THRESHOLD = 3

/**
 * Flip to `true` to pre-load the sample reports / traffic analysis on first run
 * (useful for a pitch dry-run). `false` = start with a completely empty account.
 */
const SEED_ON_FIRST_RUN = false

/**
 * One-time cleanup on app load: drop anything written by an older app version so
 * upgrades always start from a known-clean state. If old data existed we also
 * clear the persisted session, so the next load lands on the login screen.
 */
function purgeStaleState() {
  try {
    let hadOld = false
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('thirdeye:data:') && k !== KEY) {
        localStorage.removeItem(k)
        hadOld = true
      }
    }
    if (hadOld) localStorage.removeItem(USER_KEY)
  } catch {
    /* ignore */
  }
}
purgeStaleState()

interface Persisted {
  reports: Report[]
  traffic: TrafficAnalysis[]
  evidence: EvidenceRecord[]
}

function freshData(): Persisted {
  if (SEED_ON_FIRST_RUN) {
    return { reports: seedReports(), traffic: seedTraffic(), evidence: seedEvidence() }
  }
  return { reports: [], traffic: [], evidence: [] }
}

/** Fixed IDs of the bundled sample data (see seed.ts). */
const SEED_IDS = new Set([
  'TE-2026-K7QX2',
  'TE-2026-M3P8W',
  'TE-2026-T9L4H',
  'TE-2026-B2N6D',
  'TE-2026-W5R1J',
  'TE-TRF-2026-9F4A',
  'EV-2026-K7QX2-1',
  'EV-2026-W5R1J-1',
])

/**
 * When seeding is off, defensively strip any bundled sample records that may be
 * lingering in a browser from an earlier build. Anything the user created stays.
 */
function stripSeedData(data: Persisted): Persisted {
  const base = SEED_ON_FIRST_RUN ? data : {
    reports: (data.reports ?? []).filter((r) => !SEED_IDS.has(r.id)),
    traffic: (data.traffic ?? []).filter((t) => !SEED_IDS.has(t.id)),
    evidence: (data.evidence ?? []).filter((e) => !SEED_IDS.has(e.id)),
  }
  // sample clips must never persist, and drop any analysis from an older shape
  return {
    ...base,
    traffic: (base.traffic ?? []).filter(
      (t) =>
        !t.isSample &&
        !/^junction-sample-/i.test(t.fileName ?? '') &&
        !!(t as Partial<TrafficAnalysis>).summary,
    ),
  }
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return stripSeedData(JSON.parse(raw) as Persisted)
  } catch {
    /* ignore corrupt state */
  }
  return freshData()
}

export interface NewReportInput {
  title: string
  category: IssueCategory
  extraCategories?: IssueCategory[]
  description?: string
  severity: Severity
  location: GeoPoint
  beforeImage: string
  imageSource?: ImageSource
  /** true when built from a sample scene — hidden from history / dashboard / nearby */
  isSample?: boolean
  safetyKind?: SafetyKind
  /** a safety report filed without a photo */
  unverified?: boolean
  reporter: { name: string; email: string }
}

export interface NewConfirmationInput {
  verdict: ConfirmVerdict
  by: string
  distanceM: number
  note?: string
  photo?: string
  aiCheck?: Confirmation['aiCheck']
}

interface StoreValue {
  ready: boolean
  reports: Report[]
  traffic: TrafficAnalysis[]
  evidence: EvidenceRecord[]
  getReport: (id: string) => Report | undefined
  getTraffic: (id: string) => TrafficAnalysis | undefined
  addReport: (input: NewReportInput) => Report
  setDetection: (id: string, detection: Detection) => void
  addEvidencePhoto: (id: string, image: string, detection: Detection) => void
  /** clear or uphold an authenticity flag from the Pending Authenticity Review queue */
  resolveAuthenticity: (
    id: string,
    outcome: 'approved' | 'upheld',
    by: string,
    note?: string,
  ) => void
  setSeverity: (id: string, severity: Severity) => void
  attachAfterImage: (id: string, image: string) => void
  setComparison: (id: string, comparison: Comparison) => void
  addConfirmation: (id: string, input: NewConfirmationInput) => Confirmation
  advanceStatus: (id: string, to: IssueStatus, note?: string) => void
  addTraffic: (input: {
    fileName: string
    durationSeconds: number
    posterImage: string
    location?: GeoPoint
    events: ViolationEvent[]
    vehicles: TrafficAnalysis['vehicles']
    summary: TrafficAnalysis['summary']
    objects: TrafficAnalysis['objects']
    detection: TrafficAnalysis['detection']
    mediaKind?: 'video' | 'image'
    authenticity?: TrafficAnalysis['authenticity']
    analysisUnavailable?: boolean
    partialAnalysis?: boolean
    objectModel?: string
    citizenReported?: boolean
    reportedViolations?: TrafficAnalysis['reportedViolations']
    aiRead?: TrafficAnalysis['aiRead']
    note?: string
    reporter?: TrafficAnalysis['reporter']
  }) => TrafficAnalysis
  removeTraffic: (id: string) => void
  removeReport: (id: string) => void
  addEvidence: (report: Report) => EvidenceRecord
  resetDemoData: () => void
  /** one-tap "sample city" so every feature has realistic data to explore */
  loadDemoData: (me?: { name: string; email: string }) => void
  removeDemoData: () => void
  hasDemoData: boolean
}

const StoreContext = createContext<StoreValue | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Persisted>(() => load())
  const [ready, setReady] = useState(false)
  const { user } = useAuth()
  const toast = useToast()
  // signed-in accounts use the shared database when the deploy turns it on; the demo account and local mode stay on this device
  const cloud = useCloudSync({
    uid: user && user.provider !== 'demo' ? user.uid : null,
    state,
    setState,
    onError: (t, m) => toast.error(t, m),
  })

  useEffect(() => {
    const t = setTimeout(() => setReady(true), 620)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (cloud.active) return // the database is the source of truth; photos must not fill up this browser's storage
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      /* quota — ignore for demo */
    }
  }, [state, cloud.active])

  // live-refresh the community feed when another tab files or updates a report
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (cloud.active || e.key !== KEY || !e.newValue) return
      try {
        setState(stripSeedData(JSON.parse(e.newValue) as Persisted))
      } catch {
        /* ignore malformed */
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [cloud.active])

  const patchReport = useCallback(
    (id: string, fn: (r: Report) => Report) => {
      setState((s) => ({
        ...s,
        reports: s.reports.map((r) => (r.id === id ? fn(r) : r)),
      }))
    },
    [],
  )

  const value = useMemo<StoreValue>(() => {
    return {
      ready: ready && (!cloud.active || cloud.loaded),
      reports: state.reports,
      traffic: state.traffic,
      evidence: state.evidence,

      getReport: (id) => state.reports.find((r) => r.id === id),
      getTraffic: (id) => state.traffic.find((t) => t.id === id),

      addReport: (input) => {
        const ts = new Date().toISOString()
        const report: Report = {
          id: makeReportId(),
          title: input.title,
          category: input.category,
          extraCategories: input.extraCategories,
          description: input.description,
          severity: input.severity,
          status: 'submitted',
          createdAt: ts,
          updatedAt: ts,
          location: enrichLocation(input.location),
          beforeImage: input.beforeImage,
          imageSource: input.imageSource,
          isSample: input.isSample,
          safetyKind: input.safetyKind,
          unverified: input.unverified,
          reporter: input.reporter,
          timeline: [
            {
              status: 'submitted',
              at: ts,
              note: input.isSample
                ? 'Sample report created for the walkthrough.'
                : 'Citizen report received and queued for triage.',
              actor: 'Third Eye',
            },
          ],
        }
        setState((s) => {
          let reports = [report, ...s.reports]
          if (input.isSample) {
            // keep only the few most recent learning samples so they never pile up
            let kept = 0
            reports = reports.filter((r) => !r.isSample || ++kept <= 3)
          }
          return { ...s, reports }
        })
        return report
      },

      setDetection: (id, detection) =>
        patchReport(id, (r) => ({
          ...r,
          detection,
          // adopt the AI's severity grade unless the citizen has since overridden it
          severity: detection.severity ?? r.severity,
          updatedAt: new Date().toISOString(),
        })),

      // add a photo to a photoless safety report and clear the "unverified" flag
      addEvidencePhoto: (id, image, detection) =>
        patchReport(id, (r) => {
          const ts = new Date().toISOString()
          return {
            ...r,
            beforeImage: image,
            imageSource: 'camera',
            detection,
            severity: detection.severity ?? r.severity,
            unverified: false,
            updatedAt: ts,
            timeline: [
              ...r.timeline,
              { status: r.status, at: ts, note: 'Photo added by the reporter. Evidence analysed and attached.', actor: 'Third Eye' },
            ],
          }
        }),

      resolveAuthenticity: (id, outcome, by, note) =>
        patchReport(id, (r) => {
          if (!r.detection?.authenticity) return r
          const ts = new Date().toISOString()
          return {
            ...r,
            updatedAt: ts,
            detection: {
              ...r.detection,
              authenticity: {
                ...r.detection.authenticity,
                manualReview: { outcome, by, at: ts, note },
              },
            },
            timeline: [
              ...r.timeline,
              {
                status: r.status,
                at: ts,
                note:
                  outcome === 'approved'
                    ? `Authenticity flag cleared by ${by}. Evidence approved for the public record.`
                    : `Authenticity flag upheld by ${by}. Report stays hidden from the public feed.`,
                actor: by,
              },
            ],
          }
        }),

      setSeverity: (id, severity) =>
        patchReport(id, (r) => ({ ...r, severity, updatedAt: new Date().toISOString() })),

      attachAfterImage: (id, image) =>
        patchReport(id, (r) => {
          const ts = new Date().toISOString()
          const shouldAdvance = STATUS_META[r.status].step < STATUS_META['awaiting_verification'].step
          const timeline: TimelineEvent[] = shouldAdvance
            ? [
                ...r.timeline,
                {
                  status: 'awaiting_verification' as IssueStatus,
                  at: ts,
                  note: 'After image submitted from the reported location. Verification started.',
                  actor: 'Citizen',
                },
              ]
            : r.timeline
          return {
            ...r,
            afterImage: image,
            comparison: undefined,
            status: shouldAdvance ? 'awaiting_verification' : r.status,
            timeline,
            updatedAt: ts,
          }
        }),

      setComparison: (id, comparison) =>
        patchReport(id, (r) => {
          const ts = new Date().toISOString()
          const resolve = comparison.verdict === 'resolved'
          return {
            ...r,
            comparison,
            status: resolve ? 'resolved' : r.status,
            timeline: resolve
              ? [
                  ...r.timeline,
                  {
                    status: 'resolved' as IssueStatus,
                    at: ts,
                    note: `Verification passed (${comparison.resolutionConfidence}% confidence). Case closed.`,
                    actor: 'Third Eye Verify',
                  },
                ]
              : r.timeline,
            updatedAt: ts,
          }
        }),

      addConfirmation: (id, input) => {
        const conf: Confirmation = {
          id: shortId(8),
          verdict: input.verdict,
          by: input.by,
          at: new Date().toISOString(),
          distanceM: input.distanceM,
          note: input.note,
          photo: input.photo,
          aiCheck: input.aiCheck,
        }
        patchReport(id, (r) => {
          const confirmations = [...(r.confirmations ?? []), conf]
          const ts = conf.at

          // a "still there" report resets the tally: only count "fixed" reports
          // filed after the most recent "still there"
          const lastDoubt = confirmations
            .filter((c) => c.verdict === 'still_there')
            .reduce((mx, c) => (c.at > mx ? c.at : mx), '')
          // one person counts once; an AI-checked "clear" photo counts double
          const byPerson = new Map<string, number>()
          for (const c of confirmations) {
            if (c.verdict !== 'fixed' || c.at <= lastDoubt) continue
            const w = c.aiCheck && !c.aiCheck.stillPresent ? 2 : 1
            byPerson.set(c.by, Math.max(byPerson.get(c.by) ?? 0, w))
          }
          const score = [...byPerson.values()].reduce((a, b) => a + b, 0)

          let status = r.status
          let timeline = r.timeline
          let resolvedVia = r.resolvedVia

          if (input.verdict === 'still_there' && r.status === 'resolved') {
            status = 'under_review'
            resolvedVia = undefined
            timeline = [
              ...timeline,
              {
                status,
                at: ts,
                note: `${conf.by} reports the issue is still present. Case reopened.`,
                actor: 'Community',
              },
            ]
          } else if (score >= COMMUNITY_THRESHOLD && r.status !== 'resolved') {
            status = 'resolved'
            resolvedVia = 'community'
            timeline = [
              ...timeline,
              {
                status,
                at: ts,
                note: `Confirmed resolved by ${byPerson.size} citizens near the location.`,
                actor: 'Community',
              },
            ]
          } else if (
            input.verdict === 'fixed' &&
            STATUS_META[r.status].step < STATUS_META['awaiting_verification'].step
          ) {
            status = 'awaiting_verification'
            timeline = [
              ...timeline,
              {
                status,
                at: ts,
                note: `${conf.by} reports this looks fixed. Awaiting more confirmations.`,
                actor: 'Community',
              },
            ]
          }

          return { ...r, confirmations, status, timeline, resolvedVia, updatedAt: ts }
        })
        return conf
      },

      advanceStatus: (id, to, note) =>
        patchReport(id, (r) => {
          const ts = new Date().toISOString()
          return {
            ...r,
            status: to,
            updatedAt: ts,
            timeline: [
              ...r.timeline,
              {
                status: to,
                at: ts,
                note: note ?? defaultNote(to),
                actor: actorFor(to),
              },
            ],
          }
        }),

      addTraffic: (input) => {
        const analysis: TrafficAnalysis = {
          id: makeTrafficId(),
          fileName: input.fileName,
          durationSeconds: input.durationSeconds,
          createdAt: new Date().toISOString(),
          location: input.location ? enrichLocation(input.location) : undefined,
          status: 'complete',
          posterImage: input.posterImage,
          events: input.events,
          vehicles: input.vehicles,
          summary: input.summary,
          objects: input.objects,
          detection: input.detection,
          mediaKind: input.mediaKind ?? 'video',
          authenticity: input.authenticity,
          analysisUnavailable: input.analysisUnavailable,
          partialAnalysis: input.partialAnalysis,
          objectModel: input.objectModel,
          citizenReported: input.citizenReported,
          reportedViolations: input.reportedViolations,
          aiRead: input.aiRead,
          note: input.note,
          reporter: input.reporter,
        }
        setState((s) => ({ ...s, traffic: [analysis, ...s.traffic] }))
        return analysis
      },

      removeTraffic: (id) =>
        setState((s) => ({ ...s, traffic: s.traffic.filter((t) => t.id !== id) })),

      removeReport: (id) =>
        setState((s) => ({
          ...s,
          reports: s.reports.filter((r) => r.id !== id),
          // drop any evidence pack generated from this report
          evidence: s.evidence.filter((e) => e.reportId !== id),
        })),

      addEvidence: (report) => {
        const record: EvidenceRecord = {
          id: `EV-${new Date().getFullYear()}-${shortId(5)}`,
          reportId: report.id,
          title: report.title,
          category: report.category,
          verdict: report.comparison?.verdict,
          location: report.location,
          generatedAt: new Date().toISOString(),
          fileName: `ThirdEye-Evidence-${report.id}.pdf`,
        }
        setState((s) => ({
          ...s,
          evidence: [record, ...s.evidence.filter((e) => e.reportId !== report.id)],
        }))
        return record
      },

      resetDemoData: () => {
        localStorage.removeItem(KEY)
        setState(freshData())
      },

      loadDemoData: (me) => {
        const demo = buildDemoData(me)
        setState((s) => ({
          reports: [...demo.reports, ...s.reports.filter((r) => !isDemoId(r.id))],
          traffic: [...demo.traffic, ...s.traffic.filter((t) => !isDemoId(t.id))],
          evidence: [...demo.evidence, ...s.evidence.filter((e) => !isDemoId(e.id))],
        }))
      },

      removeDemoData: () =>
        setState((s) => ({
          reports: s.reports.filter((r) => !isDemoId(r.id)),
          traffic: s.traffic.filter((t) => !isDemoId(t.id)),
          evidence: s.evidence.filter((e) => !isDemoId(e.id)),
        })),

      hasDemoData: state.reports.some((r) => isDemoId(r.id)) || state.traffic.some((t) => isDemoId(t.id)),
    }
  }, [state, ready, patchReport, cloud.active, cloud.loaded])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

function defaultNote(status: IssueStatus): string {
  switch (status) {
    case 'under_review':
      return 'Assigned to ward engineering desk for assessment.'
    case 'awaiting_verification':
      return 'Remediation logged by the field crew. Awaiting after-image verification.'
    case 'resolved':
      return 'Case marked resolved.'
    default:
      return 'Status updated.'
  }
}

function actorFor(status: IssueStatus): string {
  switch (status) {
    case 'under_review':
      return 'Ward Engineer'
    case 'awaiting_verification':
      return 'Field Crew'
    case 'resolved':
      return 'Third Eye Verify'
    default:
      return 'Third Eye'
  }
}

export function nextStatus(current: IssueStatus): IssueStatus | null {
  const i = STATUS_FLOW.indexOf(current)
  return i >= 0 && i < STATUS_FLOW.length - 1 ? STATUS_FLOW[i + 1] : null
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within <StoreProvider>')
  return ctx
}
