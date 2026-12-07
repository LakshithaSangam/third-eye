import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { IssueCategory } from '@/types'
import { CATEGORY_ORDER } from '@/lib/catalog'
import {
  DEFAULT_LOCALITY,
  LOCALITIES,
  localityById,
  nearestLocality,
  type Locality,
} from '@/lib/localities'
import { cachedGeocode, reverseGeocode } from '@/lib/geocode'
import { distanceKm } from '@/lib/geo'
import { DEFAULT_AUTH_THRESHOLD, getAuthThreshold, setAuthThreshold as persistThreshold } from '@/lib/visibility'

const LOC_KEY = 'thirdeye:locality' // manual override id, or absent for auto
const SUBS_KEY = 'thirdeye:alertcats' // JSON array of subscribed categories
const OFFICER_KEY = 'thirdeye:officerview' // '1' shows the municipal Ward Analytics view
const STRICT_KEY = 'thirdeye:strictcamera' // '1' = new reports must use the in-app camera
const DETECT_KEY = 'thirdeye:detectthreshold' // Stage 1 confidence gate (default 85)
const CONSENT_KEY = 'thirdeye:location:consent' // 'granted' | 'declined', absent until the user answers

export type LocationConsent = 'unknown' | 'granted' | 'declined'

interface LocationValue {
  locality: Locality
  localities: Locality[]
  /** true when the user picked the locality by hand */
  manual: boolean
  /** the device is currently supplying live position fixes */
  gpsLive: boolean
  /** has the user agreed to the app using their location? Nothing reads it until they say yes. */
  locationConsent: LocationConsent
  setLocationConsent: (c: Exclude<LocationConsent, 'unknown'>) => void
  /** a detected area that is not in the curated list (from GPS / reverse geocode) */
  detected: Locality | null
  /** pass a locality id to pin it, or null to return to automatic (GPS) */
  setLocality: (id: string | null) => void
  /** categories the user wants Smart Civic Alerts for */
  subscribed: Set<IssueCategory>
  toggleSubscription: (c: IssueCategory) => void
  isSubscribed: (c: IssueCategory) => boolean
  /** municipal / mayor's-office view — reveals the Ward Analytics dashboard */
  officerView: boolean
  setOfficerView: (on: boolean) => void
  /** ward policy: require the in-app camera for new reports (no gallery upload) */
  strictCamera: boolean
  setStrictCamera: (on: boolean) => void
  /** ward policy: authenticity score below this is held for manual review */
  authThreshold: number
  setAuthThreshold: (n: number) => void
  /** STAGE 1 detection confidence gate — below it, no issue is reported */
  detectionThreshold: number
  setDetectionThreshold: (n: number) => void
}

const Ctx = createContext<LocationValue | null>(null)

function readSubs(): Set<IssueCategory> {
  try {
    const raw = localStorage.getItem(SUBS_KEY)
    if (raw) return new Set(JSON.parse(raw) as IssueCategory[])
  } catch {
    /* ignore */
  }
  return new Set(CATEGORY_ORDER)
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [manualId, setManualId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LOC_KEY)
    } catch {
      return null
    }
  })
  // offline nearest-area result (always available) and the online refinement
  const [autoLoc, setAutoLoc] = useState<Locality>(DEFAULT_LOCALITY)
  const [gpsLoc, setGpsLoc] = useState<Locality | null>(null)
  const [subscribed, setSubscribed] = useState<Set<IssueCategory>>(readSubs)
  const [officerView, setOfficerViewState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(OFFICER_KEY) === '1'
    } catch {
      return false
    }
  })
  const [strictCamera, setStrictCameraState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STRICT_KEY) === '1'
    } catch {
      return false
    }
  })
  const [authThreshold, setAuthThresholdState] = useState<number>(() => {
    try {
      return getAuthThreshold()
    } catch {
      return DEFAULT_AUTH_THRESHOLD
    }
  })
  const [detectionThreshold, setDetectionThresholdState] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem(DETECT_KEY))
      return Number.isFinite(raw) && raw > 0 ? Math.min(98, Math.max(50, raw)) : 85
    } catch {
      return 85
    }
  })
  const [gpsLive, setGpsLive] = useState(false)
  const [locationConsent, setLocationConsentState] = useState<LocationConsent>(() => {
    try {
      const v = localStorage.getItem(CONSENT_KEY)
      return v === 'granted' || v === 'declined' ? v : 'unknown'
    } catch {
      return 'unknown'
    }
  })
  const setLocationConsent = useCallback((c: Exclude<LocationConsent, 'unknown'>) => {
    setLocationConsentState(c)
    try {
      localStorage.setItem(CONSENT_KEY, c)
    } catch {
      /* ignore */
    }
  }, [])
  const watchId = useRef<number | null>(null)
  const lastGeo = useRef<{ at: number; lat: number; lng: number }>({ at: 0, lat: 0, lng: 0 })

  // live GPS follow. The offline nearest area updates on every fix; a throttled
  // online reverse-geocode refines it to the real suburb / city when possible.
  useEffect(() => {
    // Nothing touches the device's location until the user has said yes
    if (locationConsent !== 'granted') {
      setGpsLive(false)
      return
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) return

    const onFix = (pos: GeolocationPosition) => {
      const lat = pos.coords.latitude
      const lng = pos.coords.longitude
      setGpsLive(true)
      setAutoLoc(nearestLocality({ lat, lng }))

      const cached = cachedGeocode(lat, lng)
      if (cached) setGpsLoc(cached)

      // at most one lookup every 2 min, and only after moving ~300 m
      const g = lastGeo.current
      const moved = g.at === 0 || distanceKm({ lat, lng }, g) * 1000 > 300
      if (!cached && moved && Date.now() - g.at > 120_000) {
        lastGeo.current = { at: Date.now(), lat, lng }
        void reverseGeocode(lat, lng).then((l) => {
          if (l) setGpsLoc(l)
        })
      }
    }

    navigator.geolocation.getCurrentPosition(onFix, () => {}, { maximumAge: 60_000, timeout: 12_000 })
    try {
      watchId.current = navigator.geolocation.watchPosition(onFix, () => setGpsLive(false), {
        enableHighAccuracy: false,
        maximumAge: 60_000,
        timeout: 20_000,
      })
    } catch {
      /* ignore */
    }
    return () => {
      if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current)
    }
  }, [locationConsent])

  const setLocality = useCallback((id: string | null) => {
    setManualId(id)
    try {
      if (id) localStorage.setItem(LOC_KEY, id)
      else localStorage.removeItem(LOC_KEY)
    } catch {
      /* ignore */
    }
  }, [])

  const setOfficerView = useCallback((on: boolean) => {
    setOfficerViewState(on)
    try {
      localStorage.setItem(OFFICER_KEY, on ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [])

  const setStrictCamera = useCallback((on: boolean) => {
    setStrictCameraState(on)
    try {
      localStorage.setItem(STRICT_KEY, on ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [])

  const setAuthThreshold = useCallback((n: number) => {
    const clamped = Math.min(95, Math.max(0, Math.round(n)))
    setAuthThresholdState(clamped)
    persistThreshold(clamped)
  }, [])

  const setDetectionThreshold = useCallback((n: number) => {
    const clamped = Math.min(98, Math.max(50, Math.round(n)))
    setDetectionThresholdState(clamped)
    try {
      localStorage.setItem(DETECT_KEY, String(clamped))
    } catch {
      /* ignore */
    }
  }, [])

  const toggleSubscription = useCallback((c: IssueCategory) => {
    setSubscribed((prev) => {
      const next = new Set(prev)
      if (next.has(c)) next.delete(c)
      else next.add(c)
      try {
        localStorage.setItem(SUBS_KEY, JSON.stringify([...next]))
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  const value = useMemo<LocationValue>(() => {
    const auto = gpsLoc ?? autoLoc
    const detected = auto.id.startsWith('gps:') || auto.id.startsWith('city:') ? auto : null
    const locality = manualId ? localityById(manualId) : auto
    return {
      locality,
      localities: LOCALITIES,
      manual: manualId != null,
      gpsLive,
      locationConsent,
      setLocationConsent,
      detected,
      setLocality,
      subscribed,
      toggleSubscription,
      isSubscribed: (c) => subscribed.has(c),
      officerView,
      setOfficerView,
      strictCamera,
      setStrictCamera,
      authThreshold,
      setAuthThreshold,
      detectionThreshold,
      setDetectionThreshold,
    }
  }, [
    manualId,
    autoLoc,
    gpsLoc,
    gpsLive,
    locationConsent,
    setLocationConsent,
    subscribed,
    officerView,
    strictCamera,
    authThreshold,
    detectionThreshold,
    setLocality,
    setOfficerView,
    setStrictCamera,
    setAuthThreshold,
    setDetectionThreshold,
    toggleSubscription,
  ])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLocality(): LocationValue {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useLocality must be used within <LocationProvider>')
  return ctx
}
