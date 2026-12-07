import type { IssueCategory, Report, TrafficAnalysis } from '@/types'
import { seededRandom } from './utils'
import { countsForRecord } from './visibility'

export type TrustLevel = 'trusted' | 'contributor' | 'active' | 'new' | 'restricted'

export const TRUST_LEVELS: Record<
  TrustLevel,
  { label: string; min: number; tone: 'emerald' | 'civic' | 'amber' | 'danger'; dot: string }
> = {
  trusted: { label: 'Trusted Citizen', min: 90, tone: 'emerald', dot: '#2F8659' },
  contributor: { label: 'Verified Contributor', min: 75, tone: 'civic', dot: '#2E6FA0' },
  active: { label: 'Active Reporter', min: 50, tone: 'amber', dot: '#D6B23A' },
  new: { label: 'New Contributor', min: 25, tone: 'amber', dot: '#C9852B' },
  restricted: { label: 'Restricted Account', min: 0, tone: 'danger', dot: '#BC3D3D' },
}

export function levelFor(score: number): TrustLevel {
  if (score >= 90) return 'trusted'
  if (score >= 75) return 'contributor'
  if (score >= 50) return 'active'
  if (score >= 25) return 'new'
  return 'restricted'
}

export interface TrustChange {
  at: string
  delta: number
  reason: string
}
export interface TrustBadge {
  key: string
  label: string
  earned: boolean
  hint: string
}

export interface TrustProfile {
  score: number
  level: TrustLevel
  nextLevel?: { level: TrustLevel; at: number }
  reportsSubmitted: number
  successfullyVerified: number
  communityVerifications: number
  falseReports: number
  reliability: number
  badges: TrustBadge[]
  recentChanges: TrustChange[]
  suggestions: string[]
  ranking: { rank: number; of: number; ward: string }
  impact: {
    issuesReported: number
    successfullyResolved: number
    communityVerifications: number
    citizensBenefited: number
    trustScore: number
  }
}

/** rough people served when an issue of this kind is fixed */
const BENEFIT: Record<IssueCategory, number> = {
  pothole: 380,
  damaged_road: 520,
  waterlogging: 900,
  broken_streetlight: 240,
  garbage: 430,
  public_safety: 1200,
  other: 300,
}

export function computeTrustProfile(
  reports: Report[],
  _traffic: TrafficAnalysis[],
  me: string,
): TrustProfile {
  // single-citizen demo — every non-sample report belongs to the current user
  const own = reports.filter((r) => !r.isSample)
  // uncorroborated photoless safety reports do not earn trust (but are not penalised)
  const contributing = own.filter((r) => countsForRecord(r, reports))

  const resolved = contributing.filter((r) => r.status === 'resolved')
  const verifiedEvidence = contributing.filter((r) => r.detection?.authenticity?.verdict === 'verified')
  const flagged = own.filter((r) => r.detection?.authenticity?.verdict === 'review')
  const rejected = own.filter((r) => r.detection?.authenticity?.verdict === 'rejected')
  const duplicates = own.filter((r) =>
    r.detection?.authenticity?.signals.some(
      (s) => s.label === 'Duplicate report check' && s.state !== 'pass',
    ),
  )
  const cameraShots = contributing.filter((r) => r.imageSource === 'camera')
  const myConfirmations = reports.filter((r) => (r.confirmations ?? []).some((c) => c.by === me)).length
  const falseReports = flagged.length + rejected.length

  let score = own.length === 0 ? 45 : 60
  score += resolved.length * 6
  score += verifiedEvidence.length * 3
  score += myConfirmations * 4
  score += cameraShots.length * 2
  score -= flagged.length * 10
  score -= rejected.length * 16
  score -= duplicates.length * 8
  if (own.length >= 3 && falseReports === 0) score += 6
  score = Math.max(0, Math.min(100, Math.round(score)))

  const level = levelFor(score)
  const nextAt = [25, 50, 75, 90].find((t) => t > score)
  const nextLevel = nextAt != null ? { level: levelFor(nextAt), at: nextAt } : undefined
  const reliability = own.length ? Math.round((100 * (own.length - falseReports)) / own.length) : 100

  const badges: TrustBadge[] = [
    { key: 'first', label: 'First Report', earned: own.length >= 1, hint: 'File your first civic report.' },
    { key: 'verified3', label: 'Verified Reporter', earned: resolved.length >= 3, hint: 'Get three reports resolved.' },
    { key: 'watch', label: 'Neighbourhood Watch', earned: myConfirmations >= 5, hint: 'Complete five community verifications.' },
    { key: 'clean', label: 'Clean Record', earned: own.length >= 3 && falseReports === 0, hint: 'Keep 3+ reports with zero flags.' },
    { key: 'ground', label: 'On the Ground', earned: cameraShots.length >= 3, hint: 'Capture three reports with the in-app camera.' },
    { key: 'trusted', label: 'Trusted Citizen', earned: score >= 90, hint: 'Reach a trust score of 90.' },
  ]

  const recentChanges: TrustChange[] = []
  for (const r of [...own]
    .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
    .slice(0, 8)) {
    if (r.status === 'resolved')
      recentChanges.push({ at: r.updatedAt, delta: 6, reason: `Report ${r.id} resolved` })
    else if (r.detection?.authenticity?.verdict === 'review')
      recentChanges.push({ at: r.updatedAt, delta: -10, reason: `Evidence on ${r.id} flagged for review` })
    else if (r.detection?.authenticity?.verdict === 'verified')
      recentChanges.push({
        at: r.detection.analyzedAt,
        delta: 3,
        reason: `Evidence on ${r.id} verified`,
      })
  }

  const suggestions: string[] = []
  if (falseReports > 0)
    suggestions.push(
      'Capture photos with the in-app camera so GPS and timestamp are attached automatically.',
    )
  if (cameraShots.length < own.length && own.length > 0)
    suggestions.push('Prefer the app camera over uploading files. Uploads score lower on authenticity.')
  if (myConfirmations < 3)
    suggestions.push('Verify a nearby report when the proximity prompt appears. It lifts your reliability.')
  if (resolved.length < own.length)
    suggestions.push('Follow up on your open reports and confirm once they are fixed.')
  if (suggestions.length === 0)
    suggestions.push('Your record is clean. Keep submitting genuine, well-located reports.')

  const rng = seededRandom(`rank:${me}:${own.length}:${score}`)
  const ward = own[0]?.location.label?.split(' · ')[0] ?? 'your ward'
  const of = 60 + Math.floor(rng() * 180)
  const rank = Math.max(1, Math.round(of * (1 - score / 100) * (0.15 + rng() * 0.3)) || 1)

  return {
    score,
    level,
    nextLevel,
    reportsSubmitted: own.length,
    successfullyVerified: resolved.length,
    communityVerifications: myConfirmations,
    falseReports,
    reliability,
    badges,
    recentChanges: recentChanges.slice(0, 5),
    suggestions: suggestions.slice(0, 3),
    ranking: { rank, of, ward },
    impact: {
      issuesReported: own.length,
      successfullyResolved: resolved.length,
      communityVerifications: myConfirmations,
      citizensBenefited: resolved.reduce((s, r) => s + (BENEFIT[r.category] ?? 300), 0),
      trustScore: score,
    },
  }
}
