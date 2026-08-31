import type { GeoPoint, Report, TrafficAnalysis } from '@/types'
import { distanceKm } from './geo'
import { isPublic } from './visibility'

export type RiskLevel = 'low' | 'medium' | 'high'

export interface RiskZone {
  id: string
  center: GeoPoint
  label: string
  /** contributing counts */
  accidents: number
  signalViolations: number
  overspeed: number
  otherIncidents: number
  total: number
  score: number
  level: RiskLevel
}

const CLUSTER_M = 160

function levelFor(score: number): RiskLevel {
  if (score >= 20) return 'high'
  if (score >= 8) return 'medium'
  return 'low'
}

/**
 * Groups historical reports and traffic analyses into recurring high-risk
 * locations. A "point" here is any report or traffic clip with coordinates;
 * points within ~160 m of each other form one zone.
 */
export function computeRiskZones(reports: Report[], traffic: TrafficAnalysis[]): RiskZone[] {
  type Pt = {
    lat: number
    lng: number
    label?: string
    accident: number
    signal: number
    speed: number
    other: number
  }

  const pts: Pt[] = []

  for (const r of reports) {
    if (!isPublic(r) || !r.location) continue
    const k = r.safetyKind
    pts.push({
      lat: r.location.lat,
      lng: r.location.lng,
      label: r.location.area ?? r.location.label,
      accident: k === 'accident' || k === 'accident_zone' ? 1 : 0,
      signal: 0,
      speed: 0,
      other: r.category === 'public_safety' && k !== 'accident' && k !== 'accident_zone' ? 1 : 0,
    })
  }

  for (const t of traffic) {
    if (t.isSample || !t.location) continue
    let signal = 0
    let speed = 0
    for (const e of t.events) {
      if (e.type === 'signal_jump' || e.type === 'stop_line' || e.type === 'zebra_blocking') signal += 1
      else if (e.type === 'speeding') speed += 1
    }
    pts.push({ lat: t.location.lat, lng: t.location.lng, label: t.location.area ?? t.location.label, accident: 0, signal, speed, other: 0 })
  }

  const zones: (Pt & { members: Pt[] })[] = []
  for (const p of pts) {
    const z = zones.find((zz) => distanceKm(zz, p) * 1000 < CLUSTER_M)
    if (z) {
      z.members.push(p)
      z.accident += p.accident
      z.signal += p.signal
      z.speed += p.speed
      z.other += p.other
      // recentre on the running mean
      z.lat = z.members.reduce((s, m) => s + m.lat, 0) / z.members.length
      z.lng = z.members.reduce((s, m) => s + m.lng, 0) / z.members.length
    } else {
      zones.push({ ...p, members: [p] })
    }
  }

  return zones
    .map((z, i) => {
      const total = z.members.length
      const score = z.accident * 8 + z.signal * 3 + z.speed * 4 + z.other * 2 + total
      return {
        id: `risk-${i}`,
        center: { lat: +z.lat.toFixed(6), lng: +z.lng.toFixed(6), label: z.label },
        label: z.label ?? 'Junction',
        accidents: z.accident,
        signalViolations: z.signal,
        overspeed: z.speed,
        otherIncidents: z.other,
        total,
        score,
        level: levelFor(score),
      }
    })
    .filter((z) => z.score >= 6)
    .sort((a, b) => b.score - a.score)
}
