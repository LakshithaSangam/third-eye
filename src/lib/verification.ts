/**
 * How far a report can be trusted, in one plain word. Used on feed cards, on the map card and in
 * the summary counts, so "verified" means the same thing everywhere.
 *
 *   fixed        marked resolved: someone confirmed the fix
 *   community    one or more neighbours have checked it on the spot
 *   pending      waiting for a neighbour to confirm it
 *   unverified   filed without a photo, not yet corroborated
 *   ai           passed the authenticity check, nobody has confirmed it yet
 */
import type { Report } from '@/types'

export type VerificationLevel = 'fixed' | 'community' | 'pending' | 'unverified' | 'ai'

export interface Verification {
  level: VerificationLevel
  label: string
  /** true when a person, not just the software, stands behind it */
  verified: boolean
  tone: 'emerald' | 'civic' | 'amber' | 'muted'
}

export function verificationOf(r: Report): Verification {
  const n = r.confirmations?.length ?? 0
  if (r.status === 'resolved') {
    return { level: 'fixed', label: r.resolvedVia === 'community' ? 'Fix confirmed by neighbours' : 'Fix verified', verified: true, tone: 'emerald' }
  }
  if (n > 0) {
    return { level: 'community', label: `Confirmed by ${n} neighbour${n === 1 ? '' : 's'}`, verified: true, tone: 'civic' }
  }
  if (r.unverified) return { level: 'unverified', label: 'Unverified', verified: false, tone: 'muted' }
  if (r.status === 'awaiting_verification') return { level: 'pending', label: 'Awaiting verification', verified: false, tone: 'amber' }
  return { level: 'ai', label: 'Authenticity checked', verified: false, tone: 'muted' }
}

export const VERIFICATION_TONE: Record<Verification['tone'], string> = {
  emerald: 'bg-emerald-soft text-emerald-ink',
  civic: 'bg-civic-50 text-civic-600',
  amber: 'bg-amber-soft text-amber-ink',
  muted: 'bg-canvas text-ink-soft',
}
