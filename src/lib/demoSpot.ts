import type { GeoPoint, Report } from '@/types'
import { distanceKm } from './geo'
import { isPublic } from './visibility'

/**
 * Picks a made-up "you are here" spot for the Nearby demo, in the part of the sample city that has a
 * handful of open issues close together, and the few issues to show around it.
 *
 * It aims for about five issues within a short walk, and keeps them well apart on screen, so the demo
 * reads as "a few things near you" and never as a pile or a cluster. Everything here comes from the
 * reports already in the app. Nothing is invented.
 */
export interface DemoSpot {
  spot: GeoPoint
  /** ids of the reports to show, nearest first */
  ids: string[]
}

const CIVIC = new Set(['pothole', 'garbage', 'waterlogging', 'damaged_road', 'broken_streetlight', 'other'])
const NEAR_M = 1000
const SHOW_M = 1000
/** keep pins at least this far apart so they never merge on the map */
const SPACING_M = 150
const MAX_PINS = 6

const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => distanceKm(a as GeoPoint, b as GeoPoint) * 1000

export function pickDemoSpot(reports: Report[], around: GeoPoint): DemoSpot | null {
  const usable = reports.filter((r) => isPublic(r) && r.location && r.status !== 'resolved' && r.safetyKind !== 'unsafe_area')
  // civic issues first, safety reports only if there are too few of those
  let pool = usable.filter((r) => CIVIC.has(r.category))
  if (pool.length < 3) pool = usable
  if (pool.length === 0) return null

  let best: { r: Report; score: number } | null = null
  for (const c of pool) {
    const nearby = pool.filter((o) => metres(c.location, o.location) <= NEAR_M).length
    const score = Math.abs(nearby - 5) * 10 + distanceKm(around, c.location)
    if (!best || score < best.score) best = { r: c, score }
  }
  if (!best) return null

  // stand a short way from the middle of them, so they sit around the dot rather than on it
  const spot: GeoPoint = { lat: best.r.location.lat - 0.0012, lng: best.r.location.lng - 0.0012, fix: 'manual' }

  const near = pool
    .map((r) => ({ r, m: metres(spot, r.location) }))
    .filter((x) => x.m <= SHOW_M)
    .sort((a, b) => a.m - b.m)
  const picked: typeof near = []
  for (const x of near) {
    if (picked.every((p) => metres(p.r.location, x.r.location) >= SPACING_M)) picked.push(x)
    if (picked.length >= MAX_PINS) break
  }
  return { spot, ids: picked.map((p) => p.r.id) }
}
