/**
 * Finds the user's position as exactly as the device can, and says how exact it is.
 *
 * A single quick fix is often coarse: a phone can return a Wi-Fi or mobile-mast guess
 * first, hundreds of metres out, and only settle on a real GPS fix a few seconds later.
 * So this listens for a short while, keeps the BEST fix it hears, and stops as soon as
 * one is good enough. A computer without GPS can only ever give a rough area, and the
 * result says so honestly instead of pretending to be exact.
 *
 * Only call this after the user has agreed to share their location.
 */
import type { GeoPoint } from '@/types'
import { labelFor } from './geo'

export type FixQuality = 'exact' | 'good' | 'approximate'

export interface PreciseFix {
  point: GeoPoint
  /** metres. Smaller is better. */
  accuracyM: number
  quality: FixQuality
  /** true when the wait ran out before the target accuracy was reached */
  timedOut: boolean
}

export type LocationFailure = 'denied' | 'unavailable' | 'timeout' | 'unsupported'

export class LocationError extends Error {
  constructor(
    public kind: LocationFailure,
    message: string,
  ) {
    super(message)
  }
}

export const LOCATION_FAILURE_COPY: Record<LocationFailure, string> = {
  denied:
    'Location is blocked for this site. Tap the padlock in the address bar, set Location to Allow, then try again.',
  unavailable: 'Your device could not work out where you are. Check that location is switched on, then try again.',
  timeout: 'Finding your position took too long. Try again, ideally outdoors.',
  unsupported: 'This browser cannot share its location.',
}

export const qualityOf = (accuracyM: number): FixQuality =>
  accuracyM <= 50 ? 'exact' : accuracyM <= 250 ? 'good' : 'approximate'

export function describeAccuracy(accuracyM: number): string {
  const q = qualityOf(accuracyM)
  const m = accuracyM >= 1000 ? `${(accuracyM / 1000).toFixed(1)} km` : `${Math.round(accuracyM)} m`
  if (q === 'exact') return `Exact. Accurate to about ${m}.`
  if (q === 'good') return `Good. Accurate to about ${m}.`
  return `Only accurate to about ${m}. That is typical of a computer using Wi-Fi. For your exact spot, use a phone outdoors.`
}

/**
 * Listen for fixes until one is as good as `targetM`, or `maxWaitMs` passes, and return the best.
 * `onProgress` is called each time a better fix arrives, so the screen can show it settling.
 */
export function getPreciseLocation(opts?: {
  targetM?: number
  maxWaitMs?: number
  onProgress?: (accuracyM: number) => void
  signal?: AbortSignal
}): Promise<PreciseFix> {
  const targetM = opts?.targetM ?? 30
  const maxWaitMs = opts?.maxWaitMs ?? 12_000

  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new LocationError('unsupported', LOCATION_FAILURE_COPY.unsupported))
      return
    }
    let best: GeolocationPosition | null = null
    let finished = false
    let watchId: number | null = null

    const finish = (timedOut: boolean) => {
      if (finished) return
      finished = true
      if (watchId != null) navigator.geolocation.clearWatch(watchId)
      clearTimeout(timer)
      if (!best) {
        reject(new LocationError('timeout', LOCATION_FAILURE_COPY.timeout))
        return
      }
      const acc = best.coords.accuracy || 9999
      const point: GeoPoint = { lat: best.coords.latitude, lng: best.coords.longitude, accuracy: acc, fix: 'gps' }
      point.label = labelFor(point)
      resolve({ point, accuracyM: acc, quality: qualityOf(acc), timedOut })
    }
    const timer = setTimeout(() => finish(true), maxWaitMs)
    opts?.signal?.addEventListener('abort', () => finish(true))

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        // keep only fixes that improve on what we have
        if (!best || (pos.coords.accuracy || 9999) < (best.coords.accuracy || 9999)) {
          best = pos
          opts?.onProgress?.(pos.coords.accuracy || 9999)
        }
        if ((pos.coords.accuracy || 9999) <= targetM) finish(false)
      },
      (err) => {
        if (finished) return
        // a blocked permission cannot recover. Anything else may, so keep waiting for the timer.
        if (err.code === err.PERMISSION_DENIED) {
          finished = true
          if (watchId != null) navigator.geolocation.clearWatch(watchId)
          clearTimeout(timer)
          reject(new LocationError('denied', LOCATION_FAILURE_COPY.denied))
        } else if (err.code === err.POSITION_UNAVAILABLE && !best) {
          finished = true
          if (watchId != null) navigator.geolocation.clearWatch(watchId)
          clearTimeout(timer)
          reject(new LocationError('unavailable', LOCATION_FAILURE_COPY.unavailable))
        }
      },
      // maximumAge 0: never accept a cached position, the whole point is where they are right now
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs },
    )
  })
}
