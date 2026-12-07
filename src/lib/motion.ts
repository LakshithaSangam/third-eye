/**
 * Works out how the user is travelling from their position fixes, so the map can
 * show a walking or a driving symbol and alerts can reach further when moving fast.
 *
 * This is inferred from speed alone. It cannot tell a bus from a car, or a jam
 * crawling at 5 km/h from a walk. The UI says "inferred from speed" for that reason.
 */
import type { GeoPoint } from '@/types'
import { distanceKm } from './geo'

export type TravelMode = 'still' | 'walking' | 'driving'

export interface Motion {
  mode: TravelMode
  /** smoothed speed in metres per second */
  speedMps: number
  /** direction of travel, degrees clockwise from north. Null when not moving or unknown. */
  headingDeg: number | null
}

export const STILL: Motion = { mode: 'still', speedMps: 0, headingDeg: null }

// Thresholds have a gap between going up and coming down, so the symbol does not flicker
const MOVING_ABOVE = 0.7 // m/s, about 2.5 km/h
const STOPPED_BELOW = 0.35
const DRIVING_ABOVE = 4.5 // m/s, about 16 km/h
const WALKING_BELOW = 3.0 // m/s, about 11 km/h

/** Bearing from a to b in degrees clockwise from north, 0..360. */
export function bearingDeg(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = Math.PI / 180
  const dLng = (b.lng - a.lng) * toRad
  const y = Math.sin(dLng) * Math.cos(b.lat * toRad)
  const x =
    Math.cos(a.lat * toRad) * Math.sin(b.lat * toRad) -
    Math.sin(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.cos(dLng)
  return (Math.atan2(y, x) / toRad + 360) % 360
}

/** Smallest angle between two bearings, 0..180. */
export function angleBetween(a: number, b: number): number {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

export const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
export function compassOf(deg: number): string {
  return COMPASS[Math.round(deg / 45) % 8]
}

export interface Fix {
  pos: GeoPoint
  /** epoch milliseconds */
  t: number
  /** speed the device reported, metres per second, when it gives one */
  speed?: number | null
  /** heading the device reported, when it gives one */
  heading?: number | null
}

/** How far back, in milliseconds, the fixes used to work out speed reach. */
export const FIX_WINDOW_MS = 10_000

/**
 * Next motion state given the previous one, the recent fixes (oldest first, within
 * FIX_WINDOW_MS) and the new fix.
 *
 * Speed is measured across the whole window, not between two neighbouring fixes. A
 * walker covers only about 1.4 m between fixes a second apart, which is smaller than
 * normal GPS wobble, so a pair-by-pair measure reads walking as standing still.
 * Over several seconds the walk adds up to more than the wobble, and a phone that
 * really is still never does. When the device reports its own speed, that is used.
 */
export function nextMotion(prev: Motion, recent: Fix[], now: Fix): Motion {
  let speed: number | null = null
  if (typeof now.speed === 'number' && Number.isFinite(now.speed) && now.speed >= 0) speed = now.speed
  let heading: number | null = null
  const ref = recent[0]
  if (ref) {
    const dtS = (now.t - ref.t) / 1000
    if (dtS >= 2) {
      const dM = distanceKm(ref.pos, now.pos) * 1000
      // sitting still still drifts a few metres, so only a bigger move than that counts
      const moved = dM > Math.max(5, (now.pos.accuracy ?? 10) * 0.5)
      if (speed === null) speed = moved ? dM / dtS : 0
      if (moved) heading = bearingDeg(ref.pos, now.pos)
    } else if (speed === null) {
      speed = prev.speedMps // too soon to tell, keep what we knew
      heading = prev.headingDeg
    }
  }
  if (typeof now.heading === 'number' && Number.isFinite(now.heading) && (speed ?? 0) > MOVING_ABOVE) {
    heading = now.heading
  }
  const s = speed ?? 0
  const smoothed = prev.speedMps * 0.5 + s * 0.5

  let mode: TravelMode = prev.mode
  if (smoothed < STOPPED_BELOW) mode = 'still'
  else if (smoothed >= DRIVING_ABOVE) mode = 'driving'
  else if (smoothed >= MOVING_ABOVE && smoothed < WALKING_BELOW) mode = 'walking'
  else if (prev.mode === 'still') mode = 'walking' // started moving, not yet fast enough to be driving
  // between WALKING_BELOW and DRIVING_ABOVE keeps whatever it was

  return {
    mode,
    speedMps: smoothed,
    headingDeg: mode === 'still' ? prev.headingDeg : (heading ?? prev.headingDeg),
  }
}

export const kmh = (mps: number) => Math.round(mps * 3.6)

export const MODE_LABEL: Record<TravelMode, string> = {
  still: 'Standing still',
  walking: 'Walking',
  driving: 'Driving',
}
