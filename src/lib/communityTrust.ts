import type { Report } from '@/types'
import { seededRandom } from './utils'
import { countsForRecord, isUnderReview } from './visibility'
import { levelFor, TRUST_LEVELS, type TrustLevel } from './trust'

/**
 * Per-citizen Civic Trust score for the community feed. `computeTrustProfile`
 * (in trust.ts) is the rich single-user view; this is a lighter score for *any*
 * named reporter, so every card in the feed can show who filed it and how
 * trusted they are.
 *
 * Score = a stable per-name baseline (so demo citizens read as distinct, well
 * established accounts) nudged by that citizen's actual record in the data:
 * resolved reports and verified evidence lift it, reports flagged for manual
 * review pull it down.
 */
export interface CitizenTrust {
  name: string
  score: number
  level: TrustLevel
  label: string
  dot: string
  reports: number
  resolved: number
  flagged: number
}

function baseline(name: string): number {
  const rng = seededRandom(`civictrust:${name.toLowerCase().trim()}`)
  // most established citizens sit 60–92; a few lower
  return Math.round(58 + rng() * 34)
}

export function citizenTrust(name: string, all: Report[]): CitizenTrust {
  const mine = all.filter((r) => !r.isSample && r.reporter?.name === name)
  const contributing = mine.filter((r) => countsForRecord(r, all))
  const resolved = contributing.filter((r) => r.status === 'resolved').length
  const verified = contributing.filter(
    (r) => r.detection?.authenticity?.verdict === 'verified',
  ).length
  const flagged = mine.filter((r) => isUnderReview(r)).length
  const camera = contributing.filter((r) => r.imageSource === 'camera').length

  let score = baseline(name)
  score += resolved * 4
  score += verified * 2
  score += camera * 1
  score -= flagged * 14
  if (mine.length >= 3 && flagged === 0) score += 4
  score = Math.max(8, Math.min(100, Math.round(score)))

  const level = levelFor(score)
  return {
    name,
    score,
    level,
    label: TRUST_LEVELS[level].label,
    dot: TRUST_LEVELS[level].dot,
    reports: mine.length,
    resolved,
    flagged,
  }
}

/** Distinct citizens who have filed a public report matching `inArea`, ranked by trust. */
export function topContributors(
  all: Report[],
  inArea: (r: Report) => boolean,
  limit = 5,
): CitizenTrust[] {
  const names = new Set<string>()
  for (const r of all) {
    if (r.isSample || !r.reporter?.name) continue
    if (!inArea(r)) continue
    names.add(r.reporter.name)
  }
  return [...names]
    .map((n) => citizenTrust(n, all))
    .sort((a, b) => b.score - a.score || b.resolved - a.resolved)
    .slice(0, limit)
}

/** Deterministic avatar background for a name (used when there is no photo). */
export function avatarColor(name: string): string {
  const palette = ['#2E6FA0', '#2F8659', '#B0642A', '#6B4FA0', '#B23A48', '#3A7D7B', '#8A6D1D']
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return palette[h % palette.length]
}

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .map((s) => s[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'C'
  )
}
