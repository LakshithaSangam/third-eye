import type { GeoPoint } from '@/types'

/** A handful of plausible city anchors used to label coordinates without a network call. */
const ANCHORS: { lat: number; lng: number; label: string }[] = [
  { lat: 19.076, lng: 72.8777, label: 'Ward D, Mumbai' },
  { lat: 12.9716, lng: 77.5946, label: 'Ward 112, Bengaluru' },
  { lat: 28.6139, lng: 77.209, label: 'Zone C1, New Delhi' },
  { lat: 18.5204, lng: 73.8567, label: 'Ward 14, Pune' },
  { lat: 17.385, lng: 78.4867, label: 'Circle 7, Hyderabad' },
  { lat: 13.0827, lng: 80.2707, label: 'Zone 9, Chennai' },
]

const DEFAULT_ANCHOR = ANCHORS[0]

type LatLng = { lat: number; lng: number }

/** Great circle distance in kilometres. */
export function distanceKm(a: LatLng, b: LatLng): number {
  return haversine(a, b)
}

/** Local east/north offset of `point` from `center`, in metres. */
export function localOffsetMeters(center: LatLng, point: LatLng): { east: number; north: number } {
  const mPerDegLat = 111_320
  const mPerDegLng = 111_320 * Math.cos((center.lat * Math.PI) / 180)
  return {
    east: (point.lng - center.lng) * mPerDegLng,
    north: (point.lat - center.lat) * mPerDegLat,
  }
}

export function formatDistance(km: number): string {
  const m = Math.round(km * 1000)
  // 999.6 m rounds up to 1000, which must read as 1.0 km and not "1000 m"
  if (m < 1000) return `${m} m`
  if (km < 10) return `${km.toFixed(1)} km`
  return `${Math.round(km)} km`
}

/** Inverse of localOffsetMeters: build a LatLng from an east/north offset in metres. */
export function offsetLatLng(center: LatLng, east: number, north: number): { lat: number; lng: number } {
  const mPerDegLat = 111_320
  const mPerDegLng = 111_320 * Math.cos((center.lat * Math.PI) / 180)
  return {
    lat: center.lat + north / mPerDegLat,
    lng: center.lng + east / mPerDegLng,
  }
}

function haversine(a: LatLng, b: LatLng): number {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

export function labelFor(point: GeoPoint): string {
  let best = DEFAULT_ANCHOR
  let bestDist = Infinity
  for (const anchor of ANCHORS) {
    const d = haversine(point, anchor)
    if (d < bestDist) {
      bestDist = d
      best = anchor
    }
  }
  const block = 40 + Math.floor((Math.abs(point.lat * 1000) % 60) + (Math.abs(point.lng * 1000) % 30))
  return `${best.label} · Block ${block}`
}

export async function getCurrentLocation(): Promise<GeoPoint> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return fallbackLocation()
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallbackLocation()), 6000)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer)
        const point: GeoPoint = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          fix: 'gps',
        }
        point.label = labelFor(point)
        resolve(point)
      },
      () => {
        clearTimeout(timer)
        resolve(fallbackLocation())
      },
      { enableHighAccuracy: true, timeout: 5500, maximumAge: 30000 },
    )
  })
}

export function fallbackLocation(): GeoPoint {
  // jitter around the default anchor so repeated reports don't stack exactly
  const jitter = () => (Math.random() - 0.5) * 0.012
  const point: GeoPoint = {
    lat: +(DEFAULT_ANCHOR.lat + jitter()).toFixed(6),
    lng: +(DEFAULT_ANCHOR.lng + jitter()).toFixed(6),
    accuracy: 18 + Math.round(Math.random() * 20),
    fix: 'fallback',
  }
  point.label = labelFor(point)
  return point
}
