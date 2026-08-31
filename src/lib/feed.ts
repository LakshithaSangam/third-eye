import type { Report, TrafficAnalysis } from '@/types'
import { isPublic } from './visibility'

export interface LocalityFeed {
  localityId: string
  area: string
  /** headline counts */
  activeIssues: number
  trafficViolations: number
  safetyAlerts: number
  resolvedRecently: number
  verificationRequests: number
  /** lists (most relevant first, already trimmed) */
  trending: Report[]
  recent: Report[]
  unresolved: Report[]
  resolved: Report[]
  needVerification: Report[]
}

const DAY = 86_400_000

/** Everything a citizen should see for the locality they are currently in. */
export function computeLocalityFeed(
  reports: Report[],
  traffic: TrafficAnalysis[],
  localityId: string,
  area: string,
  city?: string,
): LocalityFeed {
  const now = Date.now()
  const match = (loc?: { localityId?: string; area?: string; city?: string }) =>
    !!loc && (loc.localityId === localityId || loc.area === area || (!!city && loc.city === city))
  const inArea = reports.filter((r) => isPublic(r) && match(r.location))
  const trafficInArea = traffic.filter((t) => !t.isSample && match(t.location))

  const active = inArea.filter((r) => r.status !== 'resolved')
  const resolved = inArea
    .filter((r) => r.status === 'resolved')
    .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
  const safety = active.filter((r) => r.category === 'public_safety')
  const needVerification = active.filter((r) => r.status === 'awaiting_verification')

  const byRecent = [...inArea].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))

  // "trending" = unresolved, weighted by severity, recency and community interest
  const sevW = { high: 3, medium: 2, low: 1 } as const
  const trending = [...active]
    .map((r) => {
      const ageDays = (now - +new Date(r.createdAt)) / DAY
      const score =
        sevW[r.severity] * 4 +
        (r.confirmations?.length ?? 0) * 2 +
        Math.max(0, 6 - ageDays)
      return { r, score }
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.r)

  return {
    localityId,
    area,
    activeIssues: active.filter((r) => r.category !== 'public_safety').length,
    trafficViolations: trafficInArea.reduce((n, t) => n + t.events.length, 0),
    safetyAlerts: safety.length,
    resolvedRecently: resolved.filter((r) => now - +new Date(r.updatedAt) < 14 * DAY).length,
    verificationRequests: needVerification.length,
    trending: trending.slice(0, 5),
    recent: byRecent.slice(0, 6),
    unresolved: active.sort((a, b) => sevW[b.severity] - sevW[a.severity]).slice(0, 8),
    resolved: resolved.slice(0, 6),
    needVerification: needVerification.slice(0, 6),
  }
}
