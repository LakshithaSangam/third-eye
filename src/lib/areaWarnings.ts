/**
 * Area warnings: places the Nearby map and the alerts flag as worth extra care.
 *
 * Every warning is built ONLY from data the app really holds, and each one says
 * where it came from. Nothing here is crime data. Third Eye has no police feed,
 * so there is no "burglary hotspot" or "kidnapping area" warning, and there will
 * not be one invented. The four kinds are:
 *
 *   accident     repeat accident or safety reports at one spot
 *   violations   traffic violations recorded at one spot
 *   poorly_lit   several unresolved streetlight outages close together
 *   unsafe       several DIFFERENT residents flagged the same spot as feeling
 *                unsafe (community reports, not official data)
 *
 * A single report never makes a warning. Each kind needs corroboration.
 */
import type { GeoPoint, Report, TrafficAnalysis, ViolationType } from '@/types'
import { VIOLATION_META } from './catalog'
import { distanceKm } from './geo'
import { isPublic, isTrafficPublic } from './visibility'
import { computeRiskZones, type RiskLevel } from './riskZones'
import type { IconKey } from './issueIcons'

export type WarningKind = 'accident' | 'violations' | 'poorly_lit' | 'unsafe'

export interface AreaWarning {
  id: string
  kind: WarningKind
  center: GeoPoint
  /** how far from the centre the warning applies */
  radiusM: number
  level: RiskLevel
  /** short title, e.g. "Accident-prone area" */
  headline: string
  /** one or two plain sentences */
  detail: string
  /** records behind it */
  count: number
  /** where the data comes from, shown to the user */
  source: string
  /** only worth an alert after dark (a dim stretch in daylight is fine) */
  nightOnly?: boolean
  /** a place to read more */
  to?: string
}

export const WARNING_META: Record<
  WarningKind,
  { label: string; short: string; icon: IconKey; hex: string }
> = {
  accident: { label: 'Accident-prone areas', short: 'Accident-prone', icon: 'warning', hex: '#C0392B' },
  violations: { label: 'Traffic violation spots', short: 'Violations', icon: 'violations', hex: '#D9731A' },
  poorly_lit: { label: 'Poorly lit stretches', short: 'Poorly lit', icon: 'light', hex: '#6B5BB5' },
  unsafe: { label: 'Areas residents flag as unsafe', short: 'Feels unsafe', icon: 'unsafe', hex: '#A8326E' },
}

export const WARNING_ORDER: WarningKind[] = ['accident', 'violations', 'poorly_lit', 'unsafe']

/** how close points must be to count as the same place */
const CLUSTER_M = 200

interface Pt {
  lat: number
  lng: number
  who?: string
  ref?: string
}

/** Greedy clustering. Good enough for a handful of dozens of points, and stable. */
function cluster(points: Pt[], maxM = CLUSTER_M): Pt[][] {
  const groups: { c: Pt; m: Pt[] }[] = []
  for (const p of points) {
    const g = groups.find((x) => distanceKm(x.c, p) * 1000 <= maxM)
    if (g) {
      g.m.push(p)
      g.c = {
        lat: g.m.reduce((s, q) => s + q.lat, 0) / g.m.length,
        lng: g.m.reduce((s, q) => s + q.lng, 0) / g.m.length,
      }
    } else {
      groups.push({ c: p, m: [p] })
    }
  }
  return groups.map((g) => g.m)
}

const centre = (m: Pt[]): GeoPoint => ({
  lat: +(m.reduce((s, q) => s + q.lat, 0) / m.length).toFixed(6),
  lng: +(m.reduce((s, q) => s + q.lng, 0) / m.length).toFixed(6),
})

const radiusOf = (c: GeoPoint, m: Pt[]) =>
  Math.round(Math.max(120, ...m.map((p) => distanceKm(c, p) * 1000 + 70)))

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The local hour at the device. Used only to decide whether a "dark stretch" alert is useful right now. */
export function isNightNow(d = new Date()): boolean {
  const h = d.getHours()
  return h >= 18 || h < 6
}

export function computeAreaWarnings(reports: Report[], traffic: TrafficAnalysis[]): AreaWarning[] {
  const out: AreaWarning[] = []

  /* ---- accident: reuse the existing risk zones, but only the ones that are about safety ---- */
  for (const z of computeRiskZones(reports, traffic)) {
    if (z.level === 'low' || z.accidents + z.otherIncidents === 0) continue
    out.push({
      id: `w-acc-${z.id}`,
      kind: 'accident',
      center: z.center,
      radiusM: 180,
      level: z.level,
      headline: z.accidents > 0 ? 'Accident-prone area' : 'Repeat safety incidents',
      detail:
        z.accidents > 1
          ? `${plural(z.accidents, 'accident')} reported at this spot. Slow down and watch for crossing traffic.`
          : `${plural(z.accidents + z.otherIncidents, 'safety report')} filed here. Take extra care.`,
      count: z.accidents + z.otherIncidents,
      source: 'Accident and safety reports filed in Third Eye',
      to: '/',
    })
  }

  /* ---- violations: traffic analyses recorded at one place ---- */
  const vPts: (Pt & { types: ViolationType[] })[] = []
  for (const t of traffic) {
    if (t.isSample || !t.location || !isTrafficPublic(t)) continue
    if (!t.events.length) continue
    vPts.push({ lat: t.location.lat, lng: t.location.lng, ref: t.id, types: t.events.map((e) => e.type) })
  }
  for (const m of cluster(vPts)) {
    const types = (m as typeof vPts).flatMap((p) => p.types)
    if (types.length < 2) continue
    const c = centre(m)
    const tally = new Map<ViolationType, number>()
    for (const v of types) tally.set(v, (tally.get(v) ?? 0) + 1)
    const top = [...tally.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([v, n]) => `${VIOLATION_META[v].label.toLowerCase()} (${n})`)
      .join(', ')
    out.push({
      id: `w-vio-${c.lat}-${c.lng}`,
      kind: 'violations',
      center: c,
      radiusM: radiusOf(c, m),
      level: types.length >= 6 ? 'high' : types.length >= 3 ? 'medium' : 'low',
      headline: 'Traffic violations recorded here',
      detail: `${plural(types.length, 'violation')} recorded at this spot, mostly ${top}. Expect risky driving.`,
      count: types.length,
      source: 'Traffic reports filed in Third Eye',
      to: m[0].ref ? `/traffic/${m[0].ref}` : undefined,
    })
  }

  /* ---- poorly lit: unresolved streetlight outages close together ---- */
  const lamps: Pt[] = reports
    .filter((r) => isPublic(r) && r.location && r.category === 'broken_streetlight' && r.status !== 'resolved')
    .map((r) => ({ lat: r.location.lat, lng: r.location.lng, ref: r.id }))
  for (const m of cluster(lamps)) {
    if (m.length < 2) continue
    const c = centre(m)
    out.push({
      id: `w-lit-${c.lat}-${c.lng}`,
      kind: 'poorly_lit',
      center: c,
      radiusM: radiusOf(c, m),
      level: m.length >= 4 ? 'high' : 'medium',
      headline: 'Poorly lit stretch',
      detail: `${plural(m.length, 'streetlight outage')} reported along here. It is dark after sunset, so take extra care on foot.`,
      count: m.length,
      source: 'Streetlight reports filed in Third Eye',
      nightOnly: true,
      to: m[0].ref ? `/reports/${m[0].ref}` : undefined,
    })
  }

  /* ---- unsafe: several DIFFERENT residents flagged the same place ---- */
  const unsafe: Pt[] = reports
    .filter((r) => isPublic(r) && r.location && r.safetyKind === 'unsafe_area' && r.status !== 'resolved')
    .map((r) => ({ lat: r.location.lat, lng: r.location.lng, who: r.ownerUid ?? r.reporter.email.toLowerCase(), ref: r.id }))
  for (const m of cluster(unsafe, 250)) {
    const people = new Set(m.map((p) => p.who))
    // one resident, or two, is an opinion. Three different people is a pattern worth a heads up.
    if (m.length < 3 || people.size < 3) continue
    const c = centre(m)
    out.push({
      id: `w-uns-${c.lat}-${c.lng}`,
      kind: 'unsafe',
      center: c,
      radiusM: radiusOf(c, m),
      level: people.size >= 5 ? 'high' : 'medium',
      headline: 'Residents say this area feels unsafe',
      detail: `${plural(people.size, 'resident')} flagged this spot as feeling unsafe. If you can, avoid walking here alone after dark. This is a community report, not police data.`,
      count: m.length,
      source: 'Community reports in Third Eye, not police or crime data',
      nightOnly: true,
      to: m[0].ref ? `/reports/${m[0].ref}` : undefined,
    })
  }

  const rank: Record<RiskLevel, number> = { high: 3, medium: 2, low: 1 }
  return out.sort((a, b) => rank[b.level] - rank[a.level] || b.count - a.count)
}
