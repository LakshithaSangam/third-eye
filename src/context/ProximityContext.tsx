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
import { iconKeyForReport, type IconKey } from '@/lib/issueIcons'
import { nearestLocality } from '@/lib/localities'
import { computeAreaWarnings, isNightNow, WARNING_META, type AreaWarning, type WarningKind } from '@/lib/areaWarnings'
import { isPublic } from '@/lib/visibility'
import { TOPIC_ORDER, topicOfReport, warningKindsFor, type AlertTopic } from '@/lib/alertTopics'
import { distanceKm, formatDistance, offsetLatLng } from '@/lib/geo'
import { angleBetween, bearingDeg, FIX_WINDOW_MS, nextMotion, STILL, type Fix, type Motion } from '@/lib/motion'
import {
  keepScreenOn,
  playAlertSound,
  releaseScreen,
  speakAlert,
  spokenDistance,
  unlockAudio,
  vibrateFor,
  type SoundLevel,
  type Urgency,
} from '@/lib/alertAudio'

export type AlertKind = 'hazard' | 'verify' | 'zone'

/** Plain description of what was reported. The banner adds "400 m ahead" itself. */
function hazardLine(r: Report): { icon: IconKey; message: string } {
  const icon = iconKeyForReport(r)
  if (r.category === 'public_safety' && r.safetyKind) {
    const phrasing: Partial<Record<string, string>> = {
      fire: 'Fire incident reported',
      gas_leak: 'Gas leak reported. Take care',
      flooding: 'Flooding reported',
      fallen_tree: 'Fallen tree blocking the road',
      road_obstruction: 'Road obstruction reported',
      road_closure: 'Road closed due to ongoing work',
      unsafe_construction: 'Unsafe construction reported',
      accident: 'Recent accident reported on this stretch',
      accident_zone: 'Accident-prone spot',
      crowd: 'Heavy crowd congestion reported',
      public_disturbance: 'Public safety alert',
    }
    return { icon, message: phrasing[r.safetyKind] ?? 'Safety issue reported' }
  }
  const byCat: Record<Exclude<IssueCategory, 'public_safety'>, string> = {
    pothole: 'Large pothole reported',
    damaged_road: 'Road damage reported',
    waterlogging: 'Waterlogging reported',
    garbage: 'Garbage overflow reported',
    broken_streetlight: 'Streetlight outage. Low visibility',
    other: 'A civic issue is reported',
  }
  return { icon, message: byCat[r.category as Exclude<IssueCategory, 'public_safety'>] }
}

export const ALERT_DISTANCES_M = [100, 250, 500, 1000, 2000]
const DEFAULT_RADIUS_M = 500
const MAX_RADIUS_M = 3000
const REALERT_MS = 8 * 60_000
const SNOOZE_MS = 45_000 // "Remind me later" is short so it can be tried out
const TRAIL_MAX = 400
/** a simulation only runs if there is a report this close to the user, in km */
const SIM_MAX_KM = 30

const ENABLED_KEY = 'thirdeye:proximity:enabled'
const DISMISSED_KEY = 'thirdeye:proximity:dismissed'
const RADIUS_KEY = 'thirdeye:proximity:radius'
const SOUND_KEY = 'thirdeye:proximity:sound'
const VOICE_KEY = 'thirdeye:proximity:voice'
const TOPICS_KEY = 'thirdeye:proximity:topics'
const VIBRATE_KEY = 'thirdeye:proximity:vibrate'
const LAST_VOLUME_KEY = 'thirdeye:proximity:volume'

const read = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* ignore */
  }
}

function readDismissed(): Record<string, true> {
  try {
    return JSON.parse(read(DISMISSED_KEY) || '{}') as Record<string, true>
  } catch {
    return {}
  }
}

export interface ProximityAlert {
  id: string
  kind: AlertKind
  title: string
  message: string
  icon: IconKey
  /** the neighbourhood or town it is in, so an alert reads as local */
  place: string
  category: IssueCategory
  km: number
  /** true when it is in front of you, false when you have passed it, null when unknown or beside you */
  ahead: boolean | null
  urgency: Urgency
  to: string
  firedAt: number
}

export type SimKind = 'drive' | 'walk'

interface ProximityValue {
  /** live or simulated position; null when not tracking */
  position: GeoPoint | null
  /** how the user is travelling, inferred from speed */
  motion: Motion
  /** where the user has been since tracking began */
  trail: GeoPoint[]
  /** the live position is being followed (alerts may still be off) */
  tracking: boolean
  /** a simulated walk or drive is running */
  sim: SimKind | null
  /** kept so older code that only knows about driving still works */
  simDriving: boolean
  alerts: ProximityAlert[]
  notif: NotificationPermission | 'unsupported'
  geoError: string | null
  /** the screen is being kept on so sound keeps working */
  screenOn: boolean
  /** the distance the user picked, in metres */
  alertRadiusM: number
  setAlertRadius: (m: number) => void
  /** the distance actually used right now. Wider than the pick while driving fast. */
  effectiveRadiusM: number
  /** 'off' when sound is switched off, otherwise how loud */
  sound: SoundLevel
  setSound: (s: SoundLevel) => void
  /** the loudness used whenever sound is on, kept even while sound is off */
  volume: Exclude<SoundLevel, 'off'>
  setVolume: (v: Exclude<SoundLevel, 'off'>) => void
  /** sound on or off, remembering the volume */
  setSoundOn: (on: boolean) => void
  vibration: boolean
  setVibration: (on: boolean) => void
  voice: boolean
  setVoice: (on: boolean) => void
  /** what the user wants to be alerted about */
  alertTopics: Set<AlertTopic>
  toggleAlertTopic: (t: AlertTopic) => void
  setAllAlertTopics: (on: boolean) => void
  /** the area-warning kinds those topics switch on (read only, derived from `alertTopics`) */
  warningKinds: Set<WarningKind>
  /** every area warning computed from the reports in the app */
  warnings: AreaWarning[]
  /** master switch. When false, no proximity alerts appear anywhere. Live location keeps working. */
  enabled: boolean
  setEnabled: (on: boolean) => void
  /** turn alerts on: confirms with a sound, asks for notification permission, keeps the screen awake */
  arm: () => Promise<void>
  /** turn alerts off. The live position on the map is not affected. */
  disarm: () => void
  /** play a sample alert with the current sound settings */
  testAlert: () => void
  /** Run a walk or drive past nearby reports. Refuses when the closest report is far from `origin`, unless `anywhere` is set. */
  simulate: (kind: SimKind, origin: GeoPoint, opts?: { anywhere?: boolean }) => boolean
  simulateDrive: (origin: GeoPoint) => void
  /** Skip: suppress this issue permanently (persisted) */
  dismiss: (id: string) => void
  /** Remind me later: re-fire shortly */
  snooze: (id: string) => void
  /** bring back everything that was skipped */
  clearDismissed: () => void
}

const Ctx = createContext<ProximityValue | null>(null)

const clampRadius = (m: number) => Math.max(100, Math.min(MAX_RADIUS_M, Math.round(m)))

export function ProximityProvider({ children }: { children: ReactNode }) {
  const { reports, traffic } = useStore()
  const toast = useToast()
  const { locationConsent, setLocationConsent } = useLocality()

  const [position, setPosition] = useState<GeoPoint | null>(null)
  const [motion, setMotion] = useState<Motion>(STILL)
  const [trail, setTrail] = useState<GeoPoint[]>([])
  const [tracking, setTracking] = useState(false)
  const [sim, setSim] = useState<SimKind | null>(null)
  const [alerts, setAlerts] = useState<ProximityAlert[]>([])
  const [geoError, setGeoError] = useState<string | null>(null)
  const [screenOn, setScreenOn] = useState(false)
  const [alertRadiusM, setAlertRadiusM] = useState(() => {
    const n = Number(read(RADIUS_KEY))
    return Number.isFinite(n) && n >= 100 ? clampRadius(n) : DEFAULT_RADIUS_M
  })
  const [sound, setSoundState] = useState<SoundLevel>(() => {
    const v = read(SOUND_KEY)
    return v === 'off' || v === 'soft' || v === 'normal' || v === 'loud' ? v : 'loud'
  })
  // the loudness to come back to when sound is switched on again
  const [volume, setVolumeState] = useState<Exclude<SoundLevel, 'off'>>(() => {
    const v = read(LAST_VOLUME_KEY)
    if (v === 'soft' || v === 'normal' || v === 'loud') return v
    const s = read(SOUND_KEY)
    return s === 'soft' || s === 'normal' ? s : 'loud'
  })
  const [vibration, setVibrationState] = useState(() => read(VIBRATE_KEY) !== '0')
  const [voice, setVoiceState] = useState(() => read(VOICE_KEY) === '1')
  const [alertTopics, setAlertTopics] = useState<Set<AlertTopic>>(() => {
    try {
      const raw = JSON.parse(read(TOPICS_KEY) || 'null') as AlertTopic[] | null
      return new Set(raw && Array.isArray(raw) ? raw.filter((k) => TOPIC_ORDER.includes(k)) : TOPIC_ORDER)
    } catch {
      return new Set(TOPIC_ORDER)
    }
  })
  // alerts start OFF. A person turns them on, and that choice is remembered.
  const [enabled, setEnabledState] = useState(() => read(ENABLED_KEY) === '1')
  const [notif, setNotif] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  )

  const watchId = useRef<number | null>(null)
  const simTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const simActive = useRef(false)
  const recentFixes = useRef<Fix[]>([])
  const motionRef = useRef<Motion>(STILL)
  // seeded from localStorage so a "Skip" sticks across reloads and sessions
  const lastAlerted = useRef<Record<string, number>>(
    Object.fromEntries(Object.keys(readDismissed()).map((id) => [id, Number.MAX_SAFE_INTEGER])),
  )
  const dismissedRef = useRef<Record<string, true>>(readDismissed())
  const soundRef = useRef(sound)
  const vibrationRef = useRef(vibration)
  const voiceRef = useRef(voice)
  const notifRef = useRef(notif)
  soundRef.current = sound
  vibrationRef.current = vibration
  voiceRef.current = voice
  notifRef.current = notif

  const setAlertRadius = useCallback((m: number) => {
    const v = clampRadius(m)
    setAlertRadiusM(v)
    write(RADIUS_KEY, String(v))
  }, [])
  const setSound = useCallback((s: SoundLevel) => {
    setSoundState(s)
    write(SOUND_KEY, s)
    if (s !== 'off') {
      setVolumeState(s)
      write(LAST_VOLUME_KEY, s)
    }
  }, [])
  const setVolume = useCallback((v: Exclude<SoundLevel, 'off'>) => {
    setVolumeState(v)
    write(LAST_VOLUME_KEY, v)
    setSoundState(v)
    write(SOUND_KEY, v)
  }, [])
  const volumeRef = useRef(volume)
  volumeRef.current = volume
  const setSoundOn = useCallback(
    (on: boolean) => {
      const next: SoundLevel = on ? volumeRef.current : 'off'
      setSoundState(next)
      write(SOUND_KEY, next)
    },
    [],
  )
  const setVibration = useCallback((on: boolean) => {
    setVibrationState(on)
    write(VIBRATE_KEY, on ? '1' : '0')
  }, [])
  const setVoice = useCallback((on: boolean) => {
    setVoiceState(on)
    write(VOICE_KEY, on ? '1' : '0')
  }, [])
  const toggleAlertTopic = useCallback((t: AlertTopic) => {
    setAlertTopics((prev) => {
      const next = new Set(prev)
      if (next.has(t)) next.delete(t)
      else next.add(t)
      write(TOPICS_KEY, JSON.stringify([...next]))
      return next
    })
  }, [])
  const setAllAlertTopics = useCallback((on: boolean) => {
    const next = new Set<AlertTopic>(on ? TOPIC_ORDER : [])
    setAlertTopics(next)
    write(TOPICS_KEY, JSON.stringify([...next]))
  }, [])
  const warningKinds = useMemo(() => warningKindsFor(alertTopics), [alertTopics])

  /** End a simulated walk or drive. The simulated spot never stays behind pretending to be the user:
   *  the live position, if there is one, takes over again with the next real fix. */
  const endSim = useCallback(() => {
    if (simTimer.current) clearInterval(simTimer.current)
    simTimer.current = null
    simActive.current = false
    setSim(null)
    setPosition(null)
    setMotion(STILL)
    motionRef.current = STILL
    recentFixes.current = []
    setTrail([])
    setTracking(watchId.current != null)
  }, [])

  const setEnabled = useCallback(
    (on: boolean) => {
      // browsers only allow sound after a tap, and this is called from one
      if (on) unlockAudio()
      setEnabledState(on)
      write(ENABLED_KEY, on ? '1' : '0')
      if (!on) {
        setAlerts([])
        void releaseScreen()
        setScreenOn(false)
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
        if (simActive.current) endSim()
      }
    },
    [endSim],
  )

  const clearDismissed = useCallback(() => {
    dismissedRef.current = {}
    write(DISMISSED_KEY, '{}')
    lastAlerted.current = {}
  }, [])

  // individual "feels unsafe" claims never alert on their own. They only count once enough residents agree.
  const activeHazards = useMemo(
    () =>
      reports.filter(
        (r) =>
          r.status !== 'resolved' &&
          r.location &&
          isPublic(r) &&
          r.safetyKind !== 'unsafe_area' &&
          alertTopics.has(topicOfReport(r)),
      ),
    [reports, alertTopics],
  )
  const warnings = useMemo(() => computeAreaWarnings(reports, traffic), [reports, traffic])

  const effectiveRadiusM = useMemo(() => {
    // fast travel needs earlier notice: about 25 seconds of road
    const lead = motion.mode === 'driving' ? motion.speedMps * 25 : 0
    return clampRadius(Math.max(alertRadiusM, lead))
  }, [alertRadiusM, motion.mode, motion.speedMps])

  // latest values for the alert checker, so it does not re-run on every unrelated change
  const live = useRef({ activeHazards, warnings, warningKinds, effectiveRadiusM, motion, sim, enabled })
  live.current = { activeHazards, warnings, warningKinds, effectiveRadiusM, motion, sim, enabled }

  const URGENCY_RANK: Record<Urgency, number> = { urgent: 3, warn: 2, info: 1 }

  /** Several things can come into range at the same moment (one dark lane can be five reports and
   *  three warnings). They share ONE sound, ONE vibration and ONE voice line, led by the most
   *  urgent, so the user hears a clear alert instead of overlapping sirens. */
  const announce = useCallback((batch: ProximityAlert[]) => {
    if (batch.length === 0) return
    const lead = batch[0]
    const more = batch.length - 1
    playAlertSound(lead.urgency, soundRef.current)
    if (vibrationRef.current) vibrateFor(lead.urgency)
    if (voiceRef.current) {
      const where = lead.ahead === true ? 'ahead' : lead.ahead === false ? 'behind you' : 'nearby'
      speakAlert(
        `${lead.message}. ${spokenDistance(lead.km)} ${where}.${more > 0 ? ` And ${more} more alert${more === 1 ? '' : 's'}.` : ''}`,
      )
    }
    if (notifRef.current === 'granted') {
      try {
        const n = new Notification(`${lead.kind === 'verify' ? 'Verification request' : lead.kind === 'zone' ? 'Area warning' : 'Civic alert'} · ${lead.place}`, {
          body: `${lead.message} · ${formatDistance(lead.km)}${lead.ahead === true ? ' ahead' : ''}${more > 0 ? ` (+${more} more)` : ''}`,
          tag: `thirdeye-${lead.id}`,
          requireInteraction: lead.urgency === 'urgent',
          silent: false,
          vibrate: lead.urgency === 'urgent' ? [400, 120, 400, 120, 400] : [200, 100, 200],
        } as NotificationOptions)
        // tapping the system notification brings the app forward and opens the details
        n.onclick = () => {
          try {
            window.focus()
            window.dispatchEvent(
              new CustomEvent('thirdeye:open-alert', { detail: { to: lead.to, verify: lead.kind === 'verify' } }),
            )
            n.close()
          } catch {
            /* ignore */
          }
        }
      } catch {
        /* ignore */
      }
    }
  }, [])

  /** Show a batch of alerts: most urgent and nearest first, three banners at most. */
  const fireBatch = useCallback(
    (batch: ProximityAlert[]) => {
      if (batch.length === 0) return
      const ordered = [...batch].sort(
        (x, y) => URGENCY_RANK[y.urgency] - URGENCY_RANK[x.urgency] || x.km - y.km,
      )
      setAlerts((list) => {
        const ids = new Set(ordered.map((o) => o.id))
        return [...ordered, ...list.filter((x) => !ids.has(x.id))].slice(0, 3)
      })
      announce(ordered)
    },
    [announce],
  )

  /** Is something in front of you, behind you, or unknown. Only meaningful while moving. */
  const aheadOf = (target: { lat: number; lng: number }, here: GeoPoint, m: Motion): boolean | null => {
    if (m.mode === 'still' || m.headingDeg === null) return null
    const diff = angleBetween(bearingDeg(here, target), m.headingDeg)
    return diff <= 80 ? true : diff >= 110 ? false : null
  }

  // check the current position against every active hazard and area warning
  useEffect(() => {
    const L = live.current
    if (!L.enabled || !position) return
    const now = Date.now()
    const simming = L.sim !== null
    const radiusM = L.effectiveRadiusM
    const batch: ProximityAlert[] = []
    const hazardAlerts = new Map<string, ProximityAlert>()

    /** A warning such as "poorly lit stretch" or "accident-prone area" already says what these reports say. */
    const coveredByWarning = (r: Report) =>
      L.warnings.some(
        (w) =>
          L.warningKinds.has(w.kind) &&
          (!w.nightOnly || simming || isNightNow()) &&
          distanceKm(r.location, w.center) * 1000 <= w.radiusM + 60 &&
          ((w.kind === 'poorly_lit' && r.category === 'broken_streetlight') ||
            (w.kind === 'accident' && r.category === 'public_safety')),
      )

    for (const r of L.activeHazards) {
      if (coveredByWarning(r)) continue
      // passive tracking respects a "Skip"; an explicit simulation shows everything
      if (!simming && dismissedRef.current[r.id]) continue
      const km = distanceKm(position, r.location)
      if (km * 1000 > radiusM) continue
      const ahead = aheadOf(r.location, position, L.motion)
      // something you have already driven past is noise, unless you are right beside it
      if (ahead === false && km * 1000 > 60) continue
      if (now - (lastAlerted.current[r.id] ?? 0) < REALERT_MS) continue
      lastAlerted.current[r.id] = now

      const kind: AlertKind = r.status === 'awaiting_verification' ? 'verify' : 'hazard'
      const line = hazardLine(r)
      const urgency: Urgency = kind === 'verify' ? 'info' : r.severity === 'high' ? 'urgent' : r.severity === 'medium' ? 'warn' : 'info'
      const hz: ProximityAlert = {
        id: r.id,
        kind,
        title: r.title,
        message: kind === 'verify' ? 'A nearby issue needs checking. Has it been fixed?' : line.message,
        icon: kind === 'verify' ? 'verify' : line.icon,
        place: r.location.area ?? nearestLocality(r.location).area,
        category: r.category,
        km,
        ahead,
        urgency,
        to: `/reports/${r.id}`,
        firedAt: now,
      }
      hazardAlerts.set(r.id, hz)
    }

    for (const w of L.warnings) {
      if (!L.warningKinds.has(w.kind)) continue
      // a dim stretch only matters after dark, unless the user is running a simulation
      if (w.nightOnly && !simming && !isNightNow()) continue
      const km = distanceKm(position, w.center)
      if (km * 1000 > radiusM + w.radiusM) continue
      const zid = `zone:${w.id}`
      if (!simming && dismissedRef.current[zid]) continue
      const ahead = aheadOf(w.center, position, L.motion)
      if (ahead === false && km * 1000 > w.radiusM) continue
      if (now - (lastAlerted.current[zid] ?? 0) < REALERT_MS) continue
      lastAlerted.current[zid] = now
      batch.push({
        id: zid,
        kind: 'zone',
        title: w.headline,
        message: w.detail,
        icon: WARNING_META[w.kind].icon,
        place: nearestLocality(w.center).area,
        category: 'public_safety',
        km: Math.max(0, km - w.radiusM / 1000),
        ahead,
        urgency: w.level === 'high' ? 'urgent' : w.level === 'medium' ? 'warn' : 'info',
        to: w.to ?? '/',
        firedAt: now,
      })
    }
    fireBatch([...batch, ...hazardAlerts.values()])
    // re-check when alerts are switched on, or what to watch for or how far changes, so a person standing still hears about what is already near
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, enabled, alertTopics, alertRadiusM])

  /** Record one position fix: update where the user is, how they are moving, and where they have been. */
  const takeFix = useCallback((fix: Fix, forced?: Motion) => {
    const recent = recentFixes.current.filter((f) => fix.t - f.t <= FIX_WINDOW_MS)
    const m = forced ?? nextMotion(motionRef.current, recent, fix)
    motionRef.current = m
    recentFixes.current = [...recent, fix]
    setMotion(m)
    setPosition(fix.pos)
    setTrail((tr) => {
      const last = tr[tr.length - 1]
      if (last && distanceKm(last, fix.pos) * 1000 < 6) return tr
      return [...tr, fix.pos].slice(-TRAIL_MAX)
    })
  }, [])

  /** Follow the device's real position. Runs whenever the person has allowed location, whether or not
   *  alerts are on, so the marker on the map is always live. Safe to call again: it never starts twice. */
  const startWatch = useCallback(() => {
    if (watchId.current != null) return
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('This device or browser cannot share its location.')
      return
    }
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (simTimer.current) return // a simulation has taken over
        setGeoError(null)
        takeFix({
          pos: { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, fix: 'gps' },
          t: pos.timestamp || Date.now(),
          speed: pos.coords.speed,
          heading: pos.coords.heading,
        })
      },
      (err) => {
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location is blocked for this site. Allow it in the browser address bar, then try again.'
            : err.code === err.POSITION_UNAVAILABLE
              ? 'Your device could not work out your position. Check that location is switched on.'
              : 'Finding your position took too long. Try again outdoors, or use a simulation.',
        )
        if (err.code === err.PERMISSION_DENIED) {
          if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current)
          watchId.current = null
          if (!simActive.current) setTracking(false)
          setLocationConsent('declined')
        }
      },
      { enableHighAccuracy: true, maximumAge: 2_000, timeout: 20_000 },
    )
    setTracking(true)
  }, [setLocationConsent, takeFix])

  const stopWatch = useCallback(() => {
    if (watchId.current != null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current)
    }
    watchId.current = null
    if (!simActive.current) {
      setTracking(false)
      setPosition(null)
      setMotion(STILL)
      motionRef.current = STILL
      recentFixes.current = []
      setTrail([])
    }
  }, [])

  // Allowing location is what starts the live marker. Taking it back stops it.
  useEffect(() => {
    if (locationConsent === 'granted') startWatch()
    else stopWatch()
  }, [locationConsent, startWatch, stopWatch])

  // browsers only allow sound after a tap, so the first tap anywhere unlocks it for later alerts
  useEffect(() => {
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  const disarm = useCallback(() => setEnabled(false), [setEnabled])

  const arm = useCallback(async () => {
    // browsers only allow sound after a tap, so this has to happen before any await
    unlockAudio()
    setEnabled(true)
    setGeoError(null)
    // turning alerts on is the user agreeing to share their location with the app
    setLocationConsent('granted')

    // confirm straight away, with a sound, that alerts are on
    playAlertSound('info', soundRef.current)
    if (vibrationRef.current) vibrateFor('info')
    if (voiceRef.current) speakAlert('Nearby alerts are on.')
    toast.success('Nearby alerts are on', `You will be alerted about issues within ${formatDistance(alertRadiusM / 1000)}.`)

    if (typeof Notification !== 'undefined') {
      let perm = Notification.permission
      if (perm === 'default') {
        try {
          perm = await Notification.requestPermission()
        } catch {
          /* ignore */
        }
      }
      setNotif(perm)
      if (perm === 'granted') {
        try {
          new Notification('Nearby alerts are on', {
            body: `Third Eye will alert you about civic issues and risky areas within ${formatDistance(alertRadiusM / 1000)} as you move.`,
            tag: 'thirdeye-armed',
            silent: false,
          })
        } catch {
          /* ignore */
        }
      }
    }
    startWatch()
  }, [alertRadiusM, setEnabled, setLocationConsent, startWatch, toast])

  const testAlert = useCallback(() => {
    unlockAudio()
    const a: ProximityAlert = {
      id: 'test-alert',
      kind: 'hazard',
      title: 'This is a test alert',
      message: 'This is what an alert sounds like',
      icon: 'bell',
      place: 'Test',
      category: 'other',
      km: 0.4,
      ahead: true,
      urgency: 'urgent',
      to: '/',
      firedAt: Date.now(),
    }
    fireBatch([a])
  }, [fireBatch])

  const simulate = useCallback(
    (kind: SimKind, origin: GeoPoint, opts?: { anywhere?: boolean }): boolean => {
      if (simTimer.current) clearInterval(simTimer.current)
      simTimer.current = null
      lastAlerted.current = {}
      setAlerts([])
      unlockAudio()
      setEnabled(true)

      const L = live.current
      const targets: { at: GeoPoint; km: number }[] = [
        ...L.activeHazards.map((r) => ({ at: r.location, km: distanceKm(origin, r.location) })),
        ...L.warnings
          .filter((w) => L.warningKinds.has(w.kind))
          .map((w) => ({ at: { lat: w.center.lat, lng: w.center.lng } as GeoPoint, km: distanceKm(origin, w.center) })),
      ]
        .sort((a, b) => a.km - b.km)
        .slice(0, 4)

      if (targets.length === 0) {
        toast.info('Nothing to simulate yet', 'Report an issue or load the demo city, then try again.')
        return false
      }
      // a simulation must stay where the user is. It never silently jumps to some other town.
      if (!opts?.anywhere && targets[0].km > SIM_MAX_KM) {
        toast.info('No reports near you to simulate', `The nearest one is ${formatDistance(targets[0].km)} away.`)
        return false
      }

      const drive = kind === 'drive'
      const speed = drive ? 11 : 1.4 // m/s, about 40 km/h and 5 km/h
      const spacing = drive ? 55 : 12 // metres between simulated fixes
      const radius = live.current.effectiveRadiusM
      const lead = drive ? Math.max(1500, radius * 2.2) : Math.max(500, radius * 1.8)

      // start before the first target, on the side the user is on, then weave past each one
      const first = targets[0].at
      const dx = (origin.lng - first.lng) * 111_320 * Math.cos((first.lat * Math.PI) / 180)
      const dy = (origin.lat - first.lat) * 111_320
      const len = Math.hypot(dx, dy) || 1
      const start = offsetLatLng(first, (dx / len) * lead, (dy / len) * lead) as GeoPoint
      const path: GeoPoint[] = [start]
      targets.forEach((t, i) => {
        const side = i % 2 === 0 ? 1 : -1
        path.push(offsetLatLng(t.at, 35 * side, 14 * side) as GeoPoint)
      })
      const last = targets[targets.length - 1].at
      path.push(offsetLatLng(last, 700, 240) as GeoPoint)

      // sample the path at an even spacing, with the direction of travel at each point
      const frames: { pos: GeoPoint; heading: number }[] = []
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i]
        const b = path[i + 1]
        const legM = distanceKm(a, b) * 1000
        const steps = Math.max(2, Math.round(legM / spacing))
        const h = bearingDeg(a, b)
        for (let s = 0; s < steps; s++) {
          const f = s / steps
          frames.push({ pos: { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f }, heading: h })
        }
      }
      const stride = Math.max(1, Math.ceil(frames.length / 240))
      const run = frames.filter((_, i) => i % stride === 0)

      simActive.current = true
      setSim(kind)
      setTracking(true)
      setTrail([])
      recentFixes.current = []
      const m: Motion = { mode: drive ? 'driving' : 'walking', speedMps: speed, headingDeg: run[0].heading }
      let k = 0
      const step = () => {
        const fr = run[k]
        takeFix({ pos: fr.pos, t: Date.now() }, { ...m, headingDeg: fr.heading })
      }
      step()
      simTimer.current = setInterval(() => {
        k += 1
        if (k >= run.length) {
          endSim()
          return
        }
        step()
      }, 380)
      return true
    },
    [endSim, setEnabled, takeFix, toast],
  )

  const simulateDrive = useCallback((origin: GeoPoint) => void simulate('drive', origin), [simulate])

  const dismiss = useCallback((id: string) => {
    // Skip or close: don't surface this again (persisted across sessions)
    lastAlerted.current[id] = Number.MAX_SAFE_INTEGER
    dismissedRef.current = { ...dismissedRef.current, [id]: true }
    write(DISMISSED_KEY, JSON.stringify(dismissedRef.current))
    setAlerts((a) => a.filter((x) => x.id !== id))
  }, [])

  const snooze = useCallback((id: string) => {
    // Remind me later: allow it to re-fire after a short delay
    lastAlerted.current[id] = Date.now() - REALERT_MS + SNOOZE_MS
    setAlerts((a) => a.filter((x) => x.id !== id))
  }, [])

  // leaving the app for good stops the position watch and any simulation
  useEffect(
    () => () => {
      if (watchId.current != null && typeof navigator !== 'undefined' && navigator.geolocation) navigator.geolocation.clearWatch(watchId.current)
      watchId.current = null
      if (simTimer.current) clearInterval(simTimer.current)
      simTimer.current = null
      void releaseScreen()
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    },
    [],
  )

  // banners tidy themselves away, so a driver is not left with old alerts covering the screen
  useEffect(() => {
    if (alerts.length === 0) return
    const t = setInterval(() => {
      const now = Date.now()
      setAlerts((list) => {
        const keep = list.filter((a) => now - a.firedAt < (a.urgency === 'urgent' ? 45_000 : 25_000))
        return keep.length === list.length ? list : keep
      })
    }, 2000)
    return () => clearInterval(t)
  }, [alerts.length])

  // while alerts are on and the position is live, keep the screen awake so the page is not paused and
  // sound keeps working. A page that was hidden loses that lock, so take it again when the user returns.
  useEffect(() => {
    if (!(enabled && tracking)) {
      void releaseScreen()
      setScreenOn(false)
      return
    }
    void keepScreenOn().then(setScreenOn)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void keepScreenOn().then(setScreenOn)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [enabled, tracking])

  const value = useMemo<ProximityValue>(
    () => ({
      position,
      motion,
      trail,
      tracking,
      sim,
      simDriving: sim !== null,
      alerts,
      notif,
      geoError,
      screenOn,
      alertRadiusM,
      setAlertRadius,
      effectiveRadiusM,
      sound,
      setSound,
      volume,
      setVolume,
      setSoundOn,
      vibration,
      setVibration,
      voice,
      setVoice,
      alertTopics,
      toggleAlertTopic,
      setAllAlertTopics,
      warningKinds,
      warnings,
      enabled,
      setEnabled,
      arm,
      disarm,
      testAlert,
      simulate,
      simulateDrive,
      dismiss,
      snooze,
      clearDismissed,
    }),
    [
      position,
      motion,
      trail,
      tracking,
      sim,
      alerts,
      notif,
      geoError,
      screenOn,
      alertRadiusM,
      setAlertRadius,
      effectiveRadiusM,
      sound,
      setSound,
      volume,
      setVolume,
      setSoundOn,
      vibration,
      setVibration,
      voice,
      setVoice,
      alertTopics,
      toggleAlertTopic,
      setAllAlertTopics,
      warningKinds,
      warnings,
      enabled,
      setEnabled,
      arm,
      disarm,
      testAlert,
      simulate,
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
