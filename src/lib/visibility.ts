import type { Report, TrafficAnalysis } from '@/types'
import { distanceKm } from './geo'

const CORROBORATE_M = 220
const CORROBORATE_MIN = 3 // independent reports (incl. this one) to trust a photoless one
const CORROBORATE_WINDOW_MS = 36 * 3_600_000

export const DEFAULT_AUTH_THRESHOLD = 70
const THRESHOLD_KEY = 'thirdeye:auththreshold'

/** Authenticity score below this is held in the Pending Authenticity Review queue. */
export function getAuthThreshold(): number {
  try {
    const raw = localStorage.getItem(THRESHOLD_KEY)
    const n = raw == null ? NaN : Number(raw)
    return Number.isFinite(n) ? Math.min(95, Math.max(0, n)) : DEFAULT_AUTH_THRESHOLD
  } catch {
    return DEFAULT_AUTH_THRESHOLD
  }
}

export function setAuthThreshold(n: number): void {
  try {
    localStorage.setItem(THRESHOLD_KEY, String(Math.round(n)))
  } catch {
    /* ignore */
  }
}

/**
 * Whether the AI Evidence Authenticity Engine cleared this report's evidence:
 * an explicit `review` verdict, or a score under the configured threshold, both
 * hold it back. A human clearing it from the Review Queue sets `manualReview`
 * with outcome `approved`, which overrides.
 */
export function passesAuthenticity(r: Report): boolean {
  const a = r.detection?.authenticity
  if (!a) return true // photoless / not-yet-analysed reports are gated elsewhere
  if (a.manualReview) return a.manualReview.outcome === 'approved'
  if (a.verdict === 'review' || a.verdict === 'rejected') return false
  if (typeof a.score === 'number' && a.score < getAuthThreshold()) return false
  return true
}

/**
 * Whether a report is shown to the wider community (Live Map, Nearby, the
 * locality feed, ward analytics) rather than only to its own reporter.
 *
 * Sample/learning reports are always private. A report the authenticity engine
 * held for review (or that scored below the threshold) is withheld from public
 * view and analytics until a human clears it — it is never auto-rejected, the
 * reporter still sees it in their own history with the failed checks.
 */
export function isPublic(r: Report): boolean {
  if (r.isSample) return false
  return passesAuthenticity(r)
}

/** Reports that failed authenticity and are waiting on a manual check. */
export function isUnderReview(r: Report): boolean {
  if (r.isSample) return false
  return !passesAuthenticity(r)
}

/**
 * Whether a traffic analysis is shown on the public map / Nearby. Uploaded
 * media whose frame failed the authenticity check is held back, like a report.
 */
export function isTrafficPublic(t: TrafficAnalysis): boolean {
  if (t.isSample) return false
  const a = t.authenticity
  if (!a) return true
  if (a.manualReview) return a.manualReview.outcome === 'approved'
  if (a.verdict === 'review' || a.verdict === 'rejected') return false
  if (typeof a.score === 'number' && a.score < getAuthThreshold()) return false
  return true
}

/**
 * A photoless safety report is trusted once enough independent nearby citizens
 * report the same kind of thing in the same window. Returns the corroborating
 * reports (not counting `r` itself) and whether the threshold is met.
 */
export function corroborationOf(
  r: Report,
  all: Report[],
): { nearby: Report[]; count: number; corroborated: boolean } {
  if (!r.unverified) return { nearby: [], count: 0, corroborated: true }
  const t0 = +new Date(r.createdAt)
  const nearby = all.filter(
    (o) =>
      o.id !== r.id &&
      !o.isSample &&
      o.category === r.category &&
      (r.safetyKind ? o.safetyKind === r.safetyKind : true) &&
      o.location &&
      distanceKm(r.location, o.location) * 1000 <= CORROBORATE_M &&
      Math.abs(+new Date(o.createdAt) - t0) <= CORROBORATE_WINDOW_MS,
  )
  return {
    nearby,
    count: nearby.length + 1,
    corroborated: nearby.length + 1 >= CORROBORATE_MIN,
  }
}

/** Whether a report should feed ward analytics and the trust score. Public and
 *  either has real evidence or has been corroborated by the community. */
export function countsForRecord(r: Report, all: Report[]): boolean {
  if (!isPublic(r)) return false
  if (!r.unverified) return true
  return corroborationOf(r, all).corroborated
}
