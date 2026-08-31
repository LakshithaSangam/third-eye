import type { Locality } from './localities'

/**
 * Optional online refinement: turn a real GPS fix into an actual
 * suburb / city / district using OpenStreetMap's free Nominatim service.
 * Everything degrades gracefully — on timeout, error, offline or rate-limit
 * this returns null and the caller keeps the offline nearest-area result.
 *
 * Nominatim asks for light use (max ~1 req/sec). The caller throttles to one
 * lookup every couple of minutes and caches by a coarse grid cell.
 */
const CACHE_KEY = 'thirdeye:geocache'
const ENDPOINT = 'https://nominatim.openstreetmap.org/reverse'

type Cache = Record<string, Locality>

function cell(lat: number, lng: number): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`
}
function readCache(): Cache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') as Cache
  } catch {
    return {}
  }
}
function writeCache(c: Cache) {
  try {
    // keep it small
    const keys = Object.keys(c)
    if (keys.length > 40) for (const k of keys.slice(0, keys.length - 40)) delete c[k]
    localStorage.setItem(CACHE_KEY, JSON.stringify(c))
  } catch {
    /* ignore */
  }
}

export function cachedGeocode(lat: number, lng: number): Locality | null {
  return readCache()[cell(lat, lng)] ?? null
}

export async function reverseGeocode(lat: number, lng: number): Promise<Locality | null> {
  const key = cell(lat, lng)
  const cache = readCache()
  if (cache[key]) return cache[key]

  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 6000)
    const url = `${ENDPOINT}?format=jsonv2&zoom=14&addressdetails=1&lat=${lat}&lon=${lng}`
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'Accept-Language': 'en' },
    })
    clearTimeout(timer)
    if (!res.ok) return null
    const j = (await res.json()) as { address?: Record<string, string> }
    const a = j.address ?? {}

    const area =
      a.suburb ||
      a.neighbourhood ||
      a.quarter ||
      a.city_district ||
      a.village ||
      a.town ||
      a.city ||
      a.county
    const city = a.city || a.town || a.municipality || a.village || a.state_district
    const district = a.state_district || a.county || a.district || a.state
    if (!area && !city) return null

    const loc: Locality = {
      id: `gps:${key}`,
      area: area || city || 'Current location',
      ward: a.suburb || a.city_district || a.neighbourhood || (city ? `${city} ward` : 'Local ward'),
      city: city || area || 'Unknown',
      district: district || a.state || 'Unknown',
      lat,
      lng,
    }
    cache[key] = loc
    writeCache(cache)
    return loc
  } catch {
    return null
  }
}
