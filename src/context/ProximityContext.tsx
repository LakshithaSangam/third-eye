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
import type { GeoPoint, IssueCategory, Report } from '@/types'
import { useStore } from '@/data/store'
import { useToast } from '@/context/ToastContext'
import { useLocality } from '@/context/LocationContext'
import { CATEGORY_META, SAFETY_KIND_META } from '@/lib/catalog'
import { computeRiskZones } from '@/lib/riskZones'
import { isPublic } from '@/lib/visibility'
import { distanceKm, formatDistance, localOffsetMeters, offsetLatLng } from '@/lib/geo'

export type AlertKind = 'hazard' | 'verify' | 'zone'

/** Category-specific one-liner for a Smart Civic Alert banner. */
function hazardLine(r: Report): { emoji: string; message: string } {
  if (r.category === 'public_safety' && r.safetyKind) {
    const m = SAFETY_KIND_META[r.safetyKind]
    const phrasing: Partial<Record<string, string>> = {
      fire: 'Fire incident reported ahead.',
      gas_leak: 'Gas leak reported nearby. Take care.',
      flooding: 'Flooding reported ahead.',
      fallen_tree: 'Fallen tree blocking the road ahead.',
      road_obstruction: 'Road obstruction reported ahead.',
      road_closure: 'Road closed ahead due to ongoing work.',
      unsafe_construction: 'Unsafe construction reported nearby.',
      accident: 'Recent accident reported at this stretch.',
      accident_zone: 'Accident-prone zone ahead.',
      crowd: 'Heavy crowd congestion reported ahead.',
      public_disturbance: 'Public safety alert nearby.',
    }
    return { emoji: m.icon, message: phrasing[r.safetyKind] ?? `${m.label} reported nearby.` }
  }
  const byCat: Record<Exclude<IssueCategory, 'public_safety'>, { emoji: string; message: string }> = {
    pothole: { emoji: '🕳', message: 'Large pothole reported ahead.' },
    damaged_road: { emoji: '🚧', message: 'Road damage reported ahead.' },
    waterlogging: { emoji: '🌊', message: 'Waterlogging reported ahead.' },
    garbage: { emoji: '🗑', message: 'Garbage overflow reported nearby.' },
    broken_streetlight: { emoji: '💡', message: 'Streetlight outage reported ahead. Low visibility.' },
    other: { emoji: '⚠️', message: 'A civic issue is reported ahead.' },
  }
  return byCat[r.category as Exclude<IssueCategory, 'public_safety'>]
}

const DEFAULT_RADIUS_M = 150 // configurable 100–200 m
const REALERT_MS = 8 * 60_000
const SNOOZE_MS = 45_000 // "Remind me later" — short so it's demoable

const ENABLED_KEY = 'thirdeye:proximity:enabled'
const DISMISSED_KEY = 'thirdeye:proximity:dismissed'

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== '0'
  } catch {
    return true
  }
}
function readDismissed(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) || '{}') as Record<string, true>
  } catch {
    return {}
  }
}
function writeDismissed(map: Record<string, true>) {
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

export interface ProximityAlert {
  id: string
  kind: AlertKind
  title: string
  message: string
  emoji: string
  category: IssueCategory
  km: number
  to: string
  firedAt: number
}

interface ProximityValue {
  /** live or simulated position; null when not tracking */
  position: GeoPoint | null
  tracking: boolean
  simDriving: boolean
  alerts: ProximityAlert[]
  notif: NotificationPermission | 'unsupported'
  /** alert trigger radius in metres (100–200) */
  alertRadiusM: number
  setAlertRadius: (m: number) => void
  /** master switch — when false, no proximity alerts appear anywhere */
  enabled: boolean
  setEnabled: (on: boolean) => void
  arm: () => Promise<void>
  disarm: () => void
  simulateDrive: (origin: GeoPoint) => void
  /** Skip — suppress this issue permanently (persisted) */
  dismiss: (id: string) => void
  /** Remind me later — re-fire shortly */
  snooze: (id: string) => void
  /** bring back everything that was skipped */
  clearDismissed: () => void
}

const Ctx = createContext<ProximityValue | null>(null)

export function ProximityProvider({ children }: { children: ReactNode }) {
  const { reports, traffic } = useStore()
  const toast = useToast()
  const { subscribed } = useLocality()

  const [position, setPosition] = useState<GeoPoint | null>(null)
  const [tracking, setTracking] = useState(false)
  const [simDriving, setSimDriving] = useState(false)
  const [alerts, setAlerts] = useState<ProximityAlert[]>([])
  const [alertRadiusM, setAlertRadiusM] = useState(DEFAULT_RADIUS_M)
  const [enabled, setEnabledState] = useState(readEnabled)
  const [notif, setNotif] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  )

  const setAlertRadius = useCallback((m: number) => {
    setAlertRadiusM(Math.max(100, Math.min(200, Math.round(m))))
  }, [])

  const watchId = useRef<number | null>(null)
  const simTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  // seeded from localStorage so a "Skip" sticks across reloads and sessions
  const lastAlerted = useRef<Record<string, number>>(
    Object.fromEntries(Object.keys(readDismissed()).map((id) => [id, Number.MAX_SAFE_INTEGER])),
  )
  const dismissedRef = useRef<Record<string, true>>(readDismissed())

  const setEnabled = useCallback((on: boolean) => {
    setEnabledState(on)
    try {
      localStorage.setItem(ENABLED_KEY, on ? '1' : '0')
    } catch {
      /* ignore */
    }
    if (!on) setAlerts([])
  }, [])

  const clearDismissed = useCallback(() => {
    dismissedRef.current = {}
    writeDismissed({})
    lastAlerted.current = {}
  }, [])

  const activeHazards = useMemo(
    () =>
      reports.filter(
        (r) => r.status !== 'resolved' && r.location && isPublic(r) && subscribed.has(r.category),
      ),
    [reports, subscribed],
  )

  const riskZones = useMemo(() => computeRiskZones(reports, traffic), [reports, traffic])

  // check the current position against every active hazard + risk zone
  useEffect(() => {
    if (!enabled || !position) return
    const now = Date.now()

    for (const r of activeHazards) {
      // passive tracking respects a "Skip"; an explicit "Simulate a drive" shows all
      if (!simDriving && dismissedRef.current[r.id]) continue
      const km = distanceKm(position, r.location)
      if (km * 1000 > alertRadiusM) continue
      if (now - (lastAlerted.current[r.id] ?? 0) < REALERT_MS) continue
      lastAlerted.current[r.id] = now

      const kind: AlertKind = r.status === 'awaiting_verification' ? 'verify' : 'hazard'
      const line = hazardLine(r)
      const alert: ProximityAlert = {
        id: r.id,
        kind,
        title: r.title,
        message:
          kind === 'verify'
            ? 'A nearby civic issue needs verification. Has it been resolved?'
            : line.message,
        emoji: kind === 'verify' ? '📍' : line.emoji,
        category: r.category,
        km,
        to: `/reports/${r.id}`,
        firedAt: now,
      }
      setAlerts((a) => [alert, ...a.filter((x) => x.id !== r.id)].slice(0, 4))

      if (notif === 'granted') {
        try {
          new Notification(`${alert.emoji} ${kind === 'verify' ? 'Verification request' : 'Civic alert'}`, {
            body: `${alert.message} · ${formatDistance(km)}`,
            tag: `thirdeye-${r.id}`,
          })
        } catch {
          /* ignore */
        }
      }
    }

    for (const z of riskZones) {
      if (z.level === 'low') continue
      const km = distanceKm(position, z.center)
      if (km * 1000 > alertRadiusM * 1.6) continue
      const zid = `zone:${z.id}`
      if (!simDriving && dismissedRef.current[zid]) continue
      if (now - (lastAlerted.current[zid] ?? 0) < REALERT_MS) continue
      lastAlerted.current[zid] = now
      setAlerts((a) =>
        [
          {
            id: zid,
            kind: 'zone' as const,
            title: `${z.label} · accident-prone zone`,
            message:
              z.accidents > 1
                ? `Multiple accidents have been reported at this intersection (risk ${z.level}).`
                : `Recurring incidents reported here (risk ${z.level}).`,
            emoji: '⚠️',
            category: 'public_safety' as const,
            km,
            to: '/nearby',
            firedAt: now,
          },
          ...a.filter((x) => x.id !== zid),
        ].slice(0, 4),
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, alertRadiusM, enabled, simDriving])

  const disarm = useCallback(() => {
    if (watchId.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current)
    }
    watchId.current = null
    if (simTimer.current) clearInterval(simTimer.current)
    simTimer.current = null
    setTracking(false)
    setSimDriving(false)
    setPosition(null)
  }, [])

  const arm = useCallback(async () => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        setNotif(await Notification.requestPermission())
      } catch {
        /* ignore */
      }
    } else if (typeof Notification !== 'undefined') {
      setNotif(Notification.permission)
    }

    if (navigator.geolocation) {
      watchId.current = navigator.geolocation.watchPosition(
        (pos) => {
          if (simTimer.current) return // let a simulated drive take over
          setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy })
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 15_000 },
      )
    }
    setTracking(true)
  }, [])

  const simulateDrive = useCallback(
    (origin: GeoPoint) => {
      if (simTimer.current) clearInterval(simTimer.current)
      lastAlerted.current = {}
      setAlerts([])

      const targets = [...activeHazards]
        .map((r) => ({ r, km: distanceKm(origin, r.location) }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 3)

      if (targets.length === 0) {
        toast.info('No active hazards nearby', 'Report one, then simulate a drive past it.')
        return
      }

      // start ~1 km before the first hazard, on the far side from it, then weave past each
      const first = targets[0].r.location
      const back = localOffsetMeters(first, origin)
      const backLen = Math.hypot(back.east, back.north) || 1
      const start = offsetLatLng(
        first,
        (back.east / backLen) * 1000,
        (back.north / backLen) * 1000,
      )

      const pass = Math.max(30, alertRadiusM * 0.7) // stay inside the alert radius
      const path: GeoPoint[] = [start as GeoPoint]
      targets.forEach((t, i) => {
        const side = i % 2 === 0 ? 1 : -1
        path.push(offsetLatLng(t.r.location, pass * side, (pass * 0.3) * side) as GeoPoint)
      })
      const last = targets[targets.length - 1].r.location
      path.push(offsetLatLng(last, 900, 300) as GeoPoint)

      const STEPS_PER_LEG = 14
      const frames: GeoPoint[] = []
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i]
        const b = path[i + 1]
        for (let s = 0; s < STEPS_PER_LEG; s++) {
          const f = s / STEPS_PER_LEG
          frames.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f })
        }
      }

      setSimDriving(true)
      setTracking(true)
      let k = 0
      setPosition(frames[0])
      simTimer.current = setInterval(() => {
        k += 1
        if (k >= frames.length) {
          if (simTimer.current) clearInterval(simTimer.current)
          simTimer.current = null
          setSimDriving(false)
          return
        }
        setPosition(frames[k])
      }, 380)
    },
    [activeHazards, toast, alertRadiusM],
  )

  const dismiss = useCallback((id: string) => {
    // Skip / close — don't surface this issue again (persisted across sessions)
    lastAlerted.current[id] = Number.MAX_SAFE_INTEGER
    dismissedRef.current = { ...dismissedRef.current, [id]: true }
    writeDismissed(dismissedRef.current)
    setAlerts((a) => a.filter((x) => x.id !== id))
  }, [])

  const snooze = useCallback((id: string) => {
    // Remind me later — allow it to re-fire after a short delay
    lastAlerted.current[id] = Date.now() - REALERT_MS + SNOOZE_MS
    setAlerts((a) => a.filter((x) => x.id !== id))
  }, [])

  useEffect(() => () => disarm(), [disarm])

  const value = useMemo<ProximityValue>(
    () => ({
      position,
      tracking,
      simDriving,
      alerts,
      notif,
      alertRadiusM,
      setAlertRadius,
      enabled,
      setEnabled,
      arm,
      disarm,
      simulateDrive,
      dismiss,
      snooze,
      clearDismissed,
    }),
    [
      position,
      tracking,
      simDriving,
      alerts,
      notif,
      alertRadiusM,
      setAlertRadius,
      enabled,
      setEnabled,
      arm,
      disarm,
      simulateDrive,
      dismiss,
      snooze,
      clearDismissed,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useProximity(): ProximityValue {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useProximity must be used within <ProximityProvider>')
  return ctx
}
