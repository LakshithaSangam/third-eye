import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BellRing,
  Car,
  Compass,
  Crosshair,
  Footprints,
  HelpCircle,
  ListChecks,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  User,
  X,
} from 'lucide-react'
import { useGeoPermission } from '@/lib/useGeoPermission'
import { useDemoData } from '@/lib/useDemoData'
import { pickDemoSpot } from '@/lib/demoSpot'
import { useStore } from '@/data/store'
import { useProximity } from '@/context/ProximityContext'
import { useLocality } from '@/context/LocationContext'
import type { GeoPoint, IssueCategory } from '@/types'
import { CATEGORY_META, SAFETY_KIND_META, SEVERITY_META } from '@/lib/catalog'
import { ICON_HEX, iconKeyForReport } from '@/lib/issueIcons'
import { nearestLocality } from '@/lib/localities'
import { distanceKm, formatDistance } from '@/lib/geo'
import { LocationError, LOCATION_FAILURE_COPY, getPreciseLocation, qualityOf, type FixQuality } from '@/lib/preciseLocation'
import { bearingDeg, compassOf, kmh, MODE_LABEL } from '@/lib/motion'
import { WARNING_META } from '@/lib/areaWarnings'
import { topicOfReport } from '@/lib/alertTopics'
import { verificationOf } from '@/lib/verification'
import { isPublic, isTrafficPublic } from '@/lib/visibility'
import { useMediaQuery } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { DemoDataButton } from '@/components/ui/DemoDataButton'
import { CommunityFeed } from '@/components/ui/CommunityFeed'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour } from '@/components/ui/PageTour'
import { MapFab, MapPill } from '@/components/map/MapFab'
import { MapView, type MapPin as Pin, type MapUser, type MapZone, type PinTone } from '@/components/map/MapView'
import { AlertsPanel, type InRangeItem, type LocationState } from '@/components/nearby/AlertsPanel'
import { CategoryMenu } from '@/components/nearby/CategoryMenu'
import { MarkerCard } from '@/components/nearby/MarkerCard'
import { SummaryStrip, type Summary } from '@/components/nearby/SummaryStrip'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <Compass className="h-5 w-5" />,
    title: 'Welcome to Third Eye',
    body: 'The map is your home screen. It shows where you are, what has been reported around you and what to watch out for. Citizens report civic issues and traffic violations, AI checks each one, and neighbours confirm once it is fixed.',
  },
  {
    icon: <Navigation className="h-5 w-5" />,
    title: 'A live map that follows you',
    body: 'Your position moves on the map as you move, with a walking or a driving symbol. Drag the map to look around, then tap the location button to come back to where you are.',
  },
  {
    icon: <BellRing className="h-5 w-5" />,
    title: 'Feed and alerts',
    body: 'Open Feed and alerts at the top left of the map (on a phone, use the panel at the bottom). Switch alerts on and choose how far ahead to look and what to be alerted about. You get a sound, a toast and a pulsing marker before you reach an issue or a risky area.',
  },
  {
    icon: <ListChecks className="h-5 w-5" />,
    title: 'The community feed',
    body: 'The Feed tab lists every report with its photo, status, verification and the trust of whoever filed it. Tap Show on map to fly to one. Reporting, Evidence Reports, History and your Profile are in the sidebar.',
  },
  {
    icon: <ShieldAlert className="h-5 w-5" />,
    title: 'Nothing to look at yet?',
    body: 'Tap Demo for a pretend spot in a sample city, or load the demo data to fill every page. Area warnings come from reports made in Third Eye, never from police data.',
  },
]

const SEV_TONE: Record<'high' | 'medium' | 'low', PinTone> = { high: 'danger', medium: 'amber', low: 'civic' }
const MUTED_HEX = '#9AA5B1'
/** two reports this close count as "at the same spot" on the marker card */
const SAME_SPOT_M = 60
/** area warnings this close count as "near" when deciding whether a simulation has anything to pass */
const WARN_NEAR_KM = 2

type PanelTab = 'alerts' | 'feed'
type Sheet = 'peek' | 'half' | 'full'
const SHEET_ORDER: Sheet[] = ['peek', 'half', 'full']
/** height of the collapsed bottom sheet on a phone: the handle, the summary and the tabs */
const PEEK_PX = 136

const accuracyText = (m: number) => `accurate to about ${m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`}`

/** When a report reached "resolved", for the "resolved today" count. */
function resolvedAt(r: { status: string; updatedAt: string; timeline: { status: string; at: string }[] }): number {
  const ev = [...r.timeline].reverse().find((e) => e.status === 'resolved')
  return new Date(ev?.at ?? r.updatedAt).getTime()
}

export default function Nearby() {
  const navigate = useNavigate()
  const { reports, traffic } = useStore()
  const px = useProximity()
  const { locality, manual, locationConsent, setLocationConsent } = useLocality()
  const tour = usePageTour('thirdeye:tour:nearby:v2')
  const isDesktop = useMediaQuery('(min-width: 1024px)')

  const [me, setMe] = useState<GeoPoint | null>(null)
  const [locating, setLocating] = useState(false)
  // how exact the last fix was, and what went wrong if it failed
  const [fixInfo, setFixInfo] = useState<{ accuracyM: number; quality: FixQuality; timedOut: boolean } | null>(null)
  const [settlingM, setSettlingM] = useState<number | null>(null)
  const [locError, setLocError] = useState<string | null>(null)
  const [panelTab, setPanelTab] = useState<PanelTab>('alerts')
  const [sheet, setSheet] = useState<Sheet>('peek')
  const [follow, setFollow] = useState(true)
  const [selected, setSelected] = useState<string | null>(null)
  const [showResolved, setShowResolved] = useState(false)
  const [showZones, setShowZones] = useState(true)
  const [catFilter, setCatFilter] = useState<IssueCategory | 'all'>('all')
  const [focus, setFocus] = useState<{ lat: number; lng: number; key: string } | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  // on a desktop the map fills the screen and the feed, alerts and filters live in a drawer that opens over it
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  // a spot the user marked by hand, for when the browser will not share GPS. Never presented as GPS.
  const [placing, setPlacing] = useState(false)
  const [manualMe, setManualMe] = useState<GeoPoint | null>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('thirdeye:manualspot') ?? 'null')
      return v && typeof v.lat === 'number' && typeof v.lng === 'number' ? { lat: v.lat, lng: v.lng, fix: 'manual' } : null
    } catch {
      return null
    }
  })
  // look at a place by hand (for example the nearest data when there is none around the user)
  const [lookAt, setLookAt] = useState<GeoPoint | null>(null)

  const placeMe = (lat: number, lng: number) => {
    const p: GeoPoint = { lat, lng, fix: 'manual' }
    setManualMe(p)
    setLocError(null)
    setPlacing(false)
    setLookAt(null)
    setSelected(null)
    setFollow(true)
    try {
      localStorage.setItem('thirdeye:manualspot', JSON.stringify({ lat, lng }))
    } catch {
      /* ignore */
    }
  }
  const clearManual = () => {
    setManualMe(null)
    try {
      localStorage.removeItem('thirdeye:manualspot')
    } catch {
      /* ignore */
    }
  }

  // Demo: a pretend "you are here" in the sample city with a few issues around it. Always labelled as a demo.
  const [demo, setDemo] = useState(false)
  const { hasDemoData, load: loadDemoCity, remove: removeDemoCity } = useDemoData()
  const demoInfo = useMemo(
    () => pickDemoSpot(reports, { lat: locality.lat, lng: locality.lng }),
    [reports, locality.lat, locality.lng],
  )
  const demoOn = demo && !!demoInfo && !px.tracking
  const startDemo = () => {
    // no sample city yet: load it first, the demo spot is worked out from it
    if (!hasDemoData && reports.length === 0) loadDemoCity()
    setDemo(true)
    setPlacing(false)
    setSelected(null)
    setLookAt(null)
    setCatFilter('all')
    setFollow(true)
  }
  const exitDemo = () => {
    setDemo(false)
    setSelected(null)
    setFollow(true)
  }

  /** Find the user as exactly as the device allows, pin it, and zoom right in. Only runs with their consent. */
  const findExact = async () => {
    setLocating(true)
    setLocError(null)
    setSettlingM(null)
    try {
      const fix = await getPreciseLocation({ onProgress: setSettlingM })
      setMe(fix.point)
      setFixInfo({ accuracyM: fix.accuracyM, quality: fix.quality, timedOut: fix.timedOut })
      setLookAt(null)
      setFollow(true)
    } catch (e) {
      setLocError(e instanceof LocationError ? e.message : LOCATION_FAILURE_COPY.unavailable)
      if (e instanceof LocationError && e.kind === 'denied') setLocationConsent('declined')
    } finally {
      setLocating(false)
      setSettlingM(null)
    }
  }
  // with permission already given, find the user as the page opens. Without it, nothing is read.
  useEffect(() => {
    if (locationConsent === 'granted') void findExact()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationConsent])

  // What the browser itself says. If it already allows location, that is the person's yes, so find them
  // straight away like a maps app does. If they flip it to Allow in the address bar while this page is
  // open, pick that up at once with no reload. A blocked browser is explained up front, not after a tap.
  const perm = useGeoPermission()
  const prevPerm = useRef(perm)
  useEffect(() => {
    const was = prevPerm.current
    prevPerm.current = perm
    if (perm !== 'granted' || locationConsent === 'granted') return
    // 'unknown' means they never answered our card. 'declined' only counts as a no if the browser was not
    // the thing that said no, so a change from blocked to allowed is treated as a fresh yes.
    if (locationConsent === 'unknown' || was === 'denied' || was === 'prompt') setLocationConsent('granted')
  }, [perm, locationConsent, setLocationConsent])
  const blocked = perm === 'denied'

  /** One tap from anywhere on the page: agree, then find the exact spot. */
  const askForLocation = () => {
    if (locating) return
    if (locationConsent === 'granted') void findExact()
    else setLocationConsent('granted') // the effect on consent starts the search
  }

  const changeFollow = (on: boolean) => {
    setFollow(on)
    if (on) {
      setLookAt(null)
      setSelected(null)
    }
  }

  const localityPoint: GeoPoint = { lat: locality.lat, lng: locality.lng, label: locality.area }
  // only a position the device really measured counts. A made-up fallback spot never does, so the
  // area the user picked is the better place to look.
  const realMe = locationConsent === 'granted' && me?.fix === 'gps' ? me : null
  const here: GeoPoint = demoOn && demoInfo ? demoInfo.spot : (px.position ?? realMe ?? manualMe ?? localityPoint)
  const viewPoint: GeoPoint = lookAt ?? here
  const havePosition = !!(px.position || realMe)
  const placeName = [locality.area, locality.city !== locality.area ? locality.city : null].filter(Boolean).join(', ')
  const placeSource = px.sim
    ? 'Simulation'
    : demoOn
      ? 'Demo location, not you'
      : havePosition
        ? 'Your location'
        : manualMe
          ? 'Spot you placed by hand'
          : manual
            ? 'Area you picked'
            : 'Default area'
  const accuracyM = px.position?.accuracy ?? fixInfo?.accuracyM
  const approximate = !px.sim && !!accuracyM && qualityOf(accuracyM) === 'approximate'
  const placeSub = locating
    ? `Finding your exact spot${settlingM != null ? `, ${accuracyText(settlingM)} so far` : ''}`
    : locError && !havePosition
      ? locError
      : havePosition && !px.sim && accuracyM
        ? `Your location, ${accuracyText(accuracyM)}${approximate ? '. Approximate' : ''}`
        : placeSource

  // the live marker. Before there is a live fix it shows the last known spot, standing still.
  const user: MapUser | null =
    demoOn && demoInfo
      ? { pos: demoInfo.spot, headingDeg: null, mode: 'still' }
      : px.position
        ? { pos: px.position, headingDeg: px.motion.headingDeg, mode: px.motion.mode }
        : realMe
          ? { pos: realMe, headingDeg: null, mode: 'still' }
          : manualMe
            ? { pos: manualMe, headingDeg: null, mode: 'still' }
            : null

  // right in on the street when we have a good fix, wider when the position is only a rough area
  const suggestedZoom = demoOn
    ? 15
    : px.position
      ? px.motion.mode === 'driving'
        ? 15
        : px.motion.mode === 'walking'
          ? 17
          : 16
      : realMe || manualMe
        ? fixInfo && fixInfo.quality === 'approximate'
          ? 15
          : 17
        : 15

  // every public issue, with its distance and direction from where you are
  const issues = useMemo(() => {
    const rows = reports
      .filter((r) => isPublic(r) && r.location && r.safetyKind !== 'unsafe_area')
      .map((r) => ({
        id: r.id,
        r,
        km: distanceKm(here, r.location),
        dir: compassOf(bearingDeg(here, r.location)),
        open: r.status !== 'resolved',
      }))
    return rows.sort((a, b) => a.km - b.km)
  }, [reports, here])

  const trafficRows = useMemo(
    () =>
      traffic
        .filter((t) => isTrafficPublic(t) && !!t.location)
        .map((t) => {
          const loc = t.location as GeoPoint
          return { id: t.id, t, km: distanceKm(here, loc), lat: loc.lat, lng: loc.lng }
        }),
    [traffic, here],
  )

  const pins: Pin[] = useMemo(() => {
    const out: Pin[] = []
    // in the demo only a few well-spaced issues are shown, never the whole city
    const demoIds = demoOn && demoInfo ? new Set(demoInfo.ids) : null
    for (const row of issues) {
      if (demoIds && !demoIds.has(row.id)) continue
      if (!row.open && !showResolved) continue
      if (catFilter !== 'all' && row.r.category !== catFilter) continue
      const icon = iconKeyForReport(row.r)
      out.push({
        id: row.id,
        lat: row.r.location.lat,
        lng: row.r.location.lng,
        tone: row.open ? SEV_TONE[row.r.severity] : 'muted',
        hex: row.open ? ICON_HEX[icon] : MUTED_HEX,
        severity: row.open ? row.r.severity : undefined,
        label: `${row.r.title}${row.open ? '' : ' (resolved)'} · ${formatDistance(row.km)}`,
        icon,
      })
    }
    if (catFilter === 'all' && !demoIds) {
      for (const t of trafficRows) {
        out.push({
          id: `t:${t.id}`,
          lat: t.lat,
          lng: t.lng,
          tone: 'violet',
          hex: ICON_HEX.violations,
          label: `Traffic report · ${formatDistance(t.km)}`,
          icon: 'violations',
        })
      }
    }
    return out
  }, [issues, trafficRows, showResolved, catFilter, demoOn, demoInfo])

  /** Tap a pin: select it, glide the map to it, and stop following the user so it stays put. Tap again to close. */
  const selectPin = (id: string | null) => {
    if (!id || id === selected) {
      setSelected(null)
      return
    }
    // a report that is not drawn (resolved, or filtered out) can still be looked at
    const row = issues.find((i) => i.id === id)
    const p = pins.find((x) => x.id === id) ?? (row ? { lat: row.r.location.lat, lng: row.r.location.lng } : undefined)
    setSelected(id)
    setSheet('peek') // on a phone, get the panel out of the way of what was just picked
    if (p) {
      setFollow(false)
      setFocus({ lat: p.lat, lng: p.lng, key: `${id}:${Date.now()}` })
    }
  }

  // Esc leaves full screen, and the page behind does not scroll while the map fills the screen
  useEffect(() => {
    if (!fullscreen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFullscreen(false)
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [fullscreen])

  // the drawer closes on Esc, on a click anywhere outside it, and when something is picked to look at on the map
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (menuRef.current?.contains(t) || menuBtnRef.current?.contains(t)) return
      setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [menuOpen])
  useEffect(() => {
    if (focus) setMenuOpen(false)
  }, [focus?.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const warnings = px.warnings
  const zones: MapZone[] = useMemo(
    () =>
      showZones && !demoOn
        ? warnings
            .filter((w) => px.warningKinds.has(w.kind))
            .map((w) => ({
              id: w.id,
              lat: w.center.lat,
              lng: w.center.lng,
              radiusM: w.radiusM,
              hex: WARNING_META[w.kind].hex,
              label: WARNING_META[w.kind].short,
            }))
        : [],
    [warnings, px.warningKinds, showZones, demoOn],
  )

  // markers and zones that are alerting this moment pulse on the map
  const highlightIds = useMemo(
    () => new Set(px.alerts.map((a) => (a.id.startsWith('zone:') ? a.id.slice(5) : a.id))),
    [px.alerts],
  )

  const insideNow = px.position ? warnings.find((w) => distanceKm(px.position as GeoPoint, w.center) * 1000 <= w.radiusM) : undefined

  const nearestOpen = issues.find((i) => i.open)
  const nearestPlace = nearestOpen ? (nearestOpen.r.location.area ?? nearestLocality(nearestOpen.r.location).area) : ''
  const warnNear = warnings.some((w) => distanceKm(here, w.center) - w.radiusM / 1000 <= WARN_NEAR_KM)
  // so far away that a simulation here would have nothing to run past
  const farFromData = !!nearestOpen && nearestOpen.km > 30 && !warnNear

  // what is inside the alert distance right now, in the order you would meet it
  const inRange: InRangeItem[] = (() => {
    const rM = px.effectiveRadiusM
    const out: InRangeItem[] = []
    for (const row of issues) {
      if (!row.open || row.km * 1000 > rM || !px.alertTopics.has(topicOfReport(row.r))) continue
      const icon = iconKeyForReport(row.r)
      const kind = row.r.category === 'public_safety' && row.r.safetyKind ? SAFETY_KIND_META[row.r.safetyKind].label : CATEGORY_META[row.r.category].label
      out.push({
        id: row.id,
        icon,
        hex: ICON_HEX[icon],
        title: row.r.title,
        sub: `${kind} · ${SEVERITY_META[row.r.severity].label} severity`,
        km: row.km,
        dir: row.dir,
        onClick: () => selectPin(row.id),
      })
    }
    for (const w of warnings) {
      if (!px.warningKinds.has(w.kind)) continue
      const km = Math.max(0, distanceKm(here, w.center) - w.radiusM / 1000)
      if (km * 1000 > rM) continue
      out.push({
        id: `zone:${w.id}`,
        icon: WARNING_META[w.kind].icon,
        hex: WARNING_META[w.kind].hex,
        title: w.headline,
        sub: w.source,
        km,
        dir: compassOf(bearingDeg(here, w.center)),
        onClick: () => {
          setSelected(null)
          setFollow(false)
          setSheet('peek')
          setFocus({ lat: w.center.lat, lng: w.center.lng, key: `${w.id}:${Date.now()}` })
        },
      })
    }
    return out.sort((a, b) => a.km - b.km)
  })()

  const summary: Summary = useMemo(() => {
    const midnight = new Date()
    midnight.setHours(0, 0, 0, 0)
    return {
      reports: issues.length,
      verified: issues.filter((i) => verificationOf(i.r).verified).length,
      activeAlerts: inRange.length,
      resolvedToday: issues.filter((i) => !i.open && resolvedAt(i.r) >= midnight.getTime()).length,
    }
  }, [issues, inRange.length])

  const selectedRow = selected ? (issues.find((i) => i.id === selected) ?? null) : null
  const selectedTraffic = selected?.startsWith('t:') ? (trafficRows.find((t) => `t:${t.id}` === selected) ?? null) : null
  const reportsHere = selectedRow
    ? issues.filter((i) => distanceKm(i.r.location, selectedRow.r.location) * 1000 <= SAME_SPOT_M).length
    : 0
  // how many reports each category has, for the filter chips
  const catCounts = useMemo(() => {
    const m = new Map<IssueCategory, number>()
    for (const row of issues) if (row.open || showResolved) m.set(row.r.category, (m.get(row.r.category) ?? 0) + 1)
    return m
  }, [issues, showResolved])

  const statusLine = px.sim
    ? `Simulated ${px.sim === 'drive' ? 'drive' : 'walk'}, not your real location`
    : !px.enabled
      ? 'Warns you near issues'
      : !px.position
        ? 'Finding you…'
        : `${MODE_LABEL[px.motion.mode]}${px.motion.mode !== 'still' ? ` · ${kmh(px.motion.speedMps)} km/h` : ''} · within ${formatDistance(px.effectiveRadiusM / 1000)}`

  const locationState: LocationState = px.position
    ? 'live'
    : locating || (locationConsent === 'granted' && px.tracking)
      ? 'finding'
      : blocked
        ? 'blocked'
        : 'needs'

  const ModeIcon = px.motion.mode === 'driving' ? Car : px.motion.mode === 'walking' ? Footprints : User
  const hasData = reports.length > 0 || traffic.length > 0
  const fromLabel = realMe || px.position ? 'you' : demoOn ? 'the demo spot' : locality.area

  /** The feed's "Show on map": fly to the report and open its card. Area reports have no pin but the map still goes there. */
  const showOnMap = (id: string) => {
    setSelected(null)
    setSheet('peek')
    const row = issues.find((i) => i.id === id)
    if (row && !row.open) setShowResolved(true)
    setCatFilter('all')
    // the demo only draws a few issues, so leave it if this one is not among them
    if (demoOn && demoInfo && !demoInfo.ids.includes(id)) exitDemo()
    const loc = reports.find((r) => r.id === id)?.location
    // let the map settle first, then glide to the report
    setTimeout(() => {
      if (loc) {
        setFollow(false)
        setFocus({ lat: loc.lat, lng: loc.lng, key: `${id}:${Date.now()}` })
      }
      if (row) setSelected(id)
    }, 60)
  }

  // ───────────────────────── the panel: Alerts and Feed tabs, in a drawer over the map on a desktop and a bottom sheet on a phone ─────────────────────────
  const tabs: { id: PanelTab; label: string; badge?: number }[] = [
    { id: 'alerts', label: 'Alerts', badge: summary.activeAlerts },
    { id: 'feed', label: 'Feed' },
  ]
  const alertsProps = {
    status: statusLine,
    locationState,
    locationNote: locError ?? px.geoError,
    onEnableLocation: askForLocation,
    simOrigin: here,
    simBlocked: farFromData,
    simElsewhere: nearestOpen
      ? {
          place: nearestPlace,
          run: () => {
            setLookAt(nearestOpen.r.location)
            setFollow(false)
            px.simulate('drive', nearestOpen.r.location, { anywhere: true })
          },
        }
      : undefined,
    inRange,
    nothingNear: nearestOpen ? { place: nearestPlace, km: nearestOpen.km, show: () => selectPin(nearestOpen.id) } : null,
  }
  const panel = (
    <div className="flex h-full min-h-0 flex-col bg-paper">
      <div className="shrink-0 space-y-3 border-b border-line px-4 pb-3 pt-3">
        <SummaryStrip summary={summary} />
        <div role="tablist" aria-label="Home panel" className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={panelTab === t.id}
              onClick={() => {
                setPanelTab(t.id)
                if (!isDesktop && sheet === 'peek') setSheet('half')
              }}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition',
                panelTab === t.id ? 'bg-paper text-navy shadow-sm' : 'text-ink-soft hover:text-navy',
              )}
            >
              {t.label}
              {!!t.badge && (
                <span className="rounded-full bg-danger px-1.5 text-[10.5px] font-bold leading-[18px] text-white tabular-nums">{t.badge}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* this part scrolls on its own, so the map never moves while you read */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-canvas" role="tabpanel">
        {!hasData && (
          <EmptyState
            className="m-4"
            icon={<MapPin className="h-5 w-5" />}
            title={`Nothing reported in ${locality.area} yet`}
            description="Load the demo city to see reported issues, area warnings and alerts with realistic data."
            action={<DemoDataButton size="sm" />}
          />
        )}
        {panelTab === 'alerts' ? (
          <AlertsPanel {...alertsProps} />
        ) : (
          <div className="p-4">
            <CommunityFeed layout="panel" origin={viewPoint} originLabel={fromLabel} onShowOnMap={showOnMap} />
          </div>
        )}
        {hasDemoData && (
          <p className="border-t border-line px-4 py-3 text-[11.5px] text-ink-faint">
            Showing a sample city.{' '}
            <button onClick={removeDemoCity} className="font-semibold text-civic hover:underline">
              Remove demo data
            </button>
          </p>
        )}
      </div>
    </div>
  )

  // dragging the sheet handle on a phone, or tapping it, steps between collapsed, half and full
  const dragY = useRef<number | null>(null)
  const stepSheet = (dir: 1 | -1) =>
    setSheet((s) => SHEET_ORDER[Math.min(SHEET_ORDER.length - 1, Math.max(0, SHEET_ORDER.indexOf(s) + dir))])

  // where you are, what to show, a few actions. On a phone it sits above the map, on a desktop it is the top of the drawer.
  const toolbar = (
    <div className="relative z-[60] shrink-0 space-y-2.5 border-b border-line bg-paper px-3 py-3">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl bg-canvas px-2.5 py-1.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-civic/10 text-civic">
            <ModeIcon className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13.5px] font-bold leading-tight text-ink">{placeName}</span>
            <span className={cn('block truncate text-[11.5px] leading-tight', approximate || (locError && !havePosition) ? 'text-amber-ink' : 'text-ink-soft')}>
              {placeSub}
            </span>
          </span>
        </div>
        <button
          onClick={() => (demoOn ? exitDemo() : startDemo())}
          className={cn(
            'flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition duration-200 hover:scale-[1.04] active:scale-95',
            demoOn ? 'border-civic bg-civic-50 text-civic-600' : 'border-line bg-paper text-ink-soft hover:border-civic/60 hover:text-civic',
          )}
        >
          <Sparkles className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{demoOn ? 'Exit demo' : 'Demo'}</span>
        </button>
        <button
          onClick={askForLocation}
          disabled={locating}
          aria-label="Find my location"
          title="Find my location"
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-line bg-paper px-3.5 text-[13px] font-semibold text-ink-soft transition duration-200 hover:scale-[1.04] hover:border-civic/60 hover:text-civic active:scale-95 disabled:opacity-60"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', locating && 'animate-spin')} /> <span className="hidden xl:inline">{locating ? 'Finding you' : 'Find me'}</span>
        </button>
        <button
          onClick={() => tour.setOpen(true)}
          aria-label="How this works"
          title="How this works"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-ink-soft transition duration-200 hover:scale-[1.08] hover:border-civic/60 hover:text-civic active:scale-95"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </div>

      {/* jump to the closest issue, and one menu for what to show */}
      <div className="flex items-center gap-2">
        <CategoryMenu
          value={catFilter}
          onChange={setCatFilter}
          counts={catCounts}
          showResolved={showResolved}
          onShowResolved={setShowResolved}
          showZones={showZones}
          onShowZones={setShowZones}
        />
        {nearestOpen && (
          <button
            onClick={() => selectPin(nearestOpen.id)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-pill border border-civic/30 bg-civic-50 px-3.5 py-2 text-[12.5px] font-semibold text-civic-600 transition duration-200 hover:scale-[1.04] hover:bg-civic-100/60"
          >
            <Navigation className="h-3.5 w-3.5" /> Nearest · {formatDistance(nearestOpen.km)}
          </button>
        )}
      </div>
    </div>
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <h1 className="sr-only">Map</h1>
      <Walkthrough open={tour.open} onClose={tour.close} steps={TOUR_STEPS} title="Third Eye" finishLabel="Got it" />

      {/* the map, and everything laid over it */}
      <section className={cn('relative flex min-h-0 min-w-0 flex-1 flex-col bg-canvas', fullscreen && 'fixed inset-0 z-[60]')}>
        {!isDesktop && toolbar}

        {/* the map itself */}
        <div
          className={cn('min-h-0 flex-1', !isDesktop && !fullscreen && 'mb-[var(--peek)]')}
          // where the floating buttons start: below the floating top bar and beside the dock on a wide screen
          style={{ ['--peek' as string]: `${PEEK_PX}px`, ['--map-top' as string]: isDesktop ? '84px' : '12px', ['--map-left' as string]: isDesktop ? '92px' : '12px' }}
        >
         {/* the map fills its whole area, edge to edge */}
         <div className="relative h-full overflow-hidden">
          <MapView
            user={user}
            trail={px.trail}
            pins={pins}
            zones={zones}
            fallbackCenter={viewPoint}
            follow={follow}
            onFollowChange={changeFollow}
            suggestedZoom={suggestedZoom}
            alertRadiusM={px.enabled && px.tracking ? px.effectiveRadiusM : undefined}
            selectedId={selected}
            highlightIds={highlightIds}
            onSelectPin={selectPin}
            onBackgroundClick={(lat, lng) => (placing ? placeMe(lat, lng) : setSelected(null))}
            placing={placing}
            noCluster={demoOn}
            focus={focus}
            wheelZoom={fullscreen || isDesktop}
            homeLabel={demoOn ? 'the demo spot' : havePosition || manualMe ? 'my location' : locality.area}
            onLocateRequest={askForLocation}
          />

          {placing && (
            <div className="absolute left-1/2 top-[calc(var(--map-top)+52px)] z-50 flex max-w-[86%] -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900/90 py-1.5 pl-4 pr-1.5 text-[12.5px] font-medium text-white shadow-float backdrop-blur">
              <span>Tap the map where you are</span>
              <button onClick={() => setPlacing(false)} className="rounded-full bg-white/15 px-2.5 py-1 text-[11.5px] font-semibold hover:bg-white/25">
                Cancel
              </button>
            </div>
          )}

          {/* no position yet: say so on the map itself, and offer the fix right there */}
          {!havePosition && !placing && !demoOn && !selectedRow && !selectedTraffic && (
            <div className="absolute bottom-9 left-[var(--map-left)] right-[68px] z-50 max-w-[380px] rounded-2xl border border-line bg-paper/95 p-4 shadow-float backdrop-blur-xl">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-civic/10 text-civic">
                  <Crosshair className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold text-ink">
                    {locating
                      ? 'Finding your location'
                      : manualMe
                        ? 'Placed by hand, not GPS'
                        : blocked
                          ? 'Location is blocked in this browser'
                          : locationConsent === 'declined'
                            ? 'Location is off'
                            : locationConsent === 'unknown'
                              ? 'Use your location?'
                              : 'You are not on the map yet'}
                  </p>
                  <p className={cn('mt-0.5 text-[11.5px] leading-snug text-ink-soft', manualMe && !locating && 'hidden')}>
                    {locating
                      ? settlingM != null
                        ? `Accurate to about ${Math.round(settlingM)} m so far, still improving.`
                        : 'This can take a few seconds.'
                      : locError
                        ? locError
                        : blocked
                          ? LOCATION_FAILURE_COPY.denied
                          : locationConsent === 'unknown'
                            ? 'Third Eye pins your exact spot and warns you about issues near you. Your location stays on this device and is never uploaded.'
                            : `This map is showing ${locality.area}. Allow location to see yourself on it, as a dot, a person or a car as you move.`}
                  </p>
                </div>
              </div>
              {!locating && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button size="sm" onClick={askForLocation} className="flex-1">
                    {locationConsent === 'unknown' ? 'Allow and find me' : locError || blocked || manualMe ? 'Try again' : 'Use my GPS'}
                  </Button>
                  {locationConsent === 'unknown' && !manualMe && (
                    <button
                      onClick={() => setLocationConsent('declined')}
                      className="rounded-full border border-line px-3.5 py-2 text-[12.5px] font-semibold text-ink-soft transition duration-200 hover:border-civic/60 hover:text-civic"
                    >
                      Not now
                    </button>
                  )}
                  <button
                    onClick={startDemo}
                    className="rounded-full border border-line px-3.5 py-2 text-[12.5px] font-semibold text-ink-soft transition duration-200 hover:border-civic/60 hover:text-civic"
                  >
                    Try the demo
                  </button>
                  <button
                    onClick={() => {
                      setPlacing(true)
                      setFollow(false)
                    }}
                    className="rounded-full border border-line px-3.5 py-2 text-[12.5px] font-semibold text-ink-soft transition duration-200 hover:border-civic/60 hover:text-civic"
                  >
                    {manualMe ? 'Move my spot' : 'Place me by hand'}
                  </button>
                  {manualMe && (
                    <button
                      onClick={clearManual}
                      className="rounded-full border border-line px-3 py-2 text-[12.5px] font-semibold text-ink-faint transition duration-200 hover:text-ink"
                      aria-label="Remove my placed spot"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {!isDesktop && (
          <MapFab
            onClick={() => setFullscreen((v) => !v)}
            className="absolute bottom-[92px] right-3 z-50"
            aria-label={fullscreen ? 'Exit full screen' : 'Full-screen map'}
            title={fullscreen ? 'Exit full screen' : 'Full-screen map'}
          >
            {fullscreen ? <Minimize2 className="h-[19px] w-[19px]" /> : <Maximize2 className="h-[19px] w-[19px]" />}
          </MapFab>
          )}

          {/* desktop: the one button on the map besides the map's own controls. It opens the drawer. */}
          {isDesktop && (
            <MapPill
              ref={menuBtnRef}
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label="Feed and alerts"
              className="absolute left-[var(--map-left)] top-[var(--map-top)] z-50"
            >
              <ListChecks className="h-[18px] w-[18px]" /> Feed and alerts
              {summary.activeAlerts > 0 && (
                <span className="rounded-full bg-danger px-1.5 text-[11px] font-bold leading-[20px] text-white tabular-nums">{summary.activeAlerts}</span>
              )}
            </MapPill>
          )}
          {/* desktop: a quiet "city pulse" beside the Feed button. Read-only, never in the way of taps. */}
          {isDesktop && !menuOpen && (
            <div
              aria-label="City pulse"
              className="pointer-events-none absolute top-[var(--map-top)] z-40 hidden h-11 items-center gap-4 rounded-full border border-line/70 bg-paper/80 px-5 shadow-float backdrop-blur-xl xl:flex"
              style={{ left: 'calc(var(--map-left) + 196px)' }}
            >
              {[
                { l: 'Reports', v: summary.reports, c: 'text-ink' },
                { l: 'Verified', v: summary.verified, c: 'text-civic-600' },
                { l: 'Resolved today', v: summary.resolvedToday, c: 'text-emerald-ink' },
              ].map((m, i) => (
                <div key={m.l} className="flex items-baseline gap-1.5">
                  {i > 0 && <span className="mr-2.5 h-4 w-px self-center bg-line" />}
                  <span className={'stat text-[16px] ' + m.c}>{m.v}</span>
                  <span className="text-[12px] font-medium text-ink-faint">{m.l}</span>
                </div>
              ))}
            </div>
          )}
          {isDesktop && menuOpen && (
            <div
              ref={menuRef}
              role="dialog"
              aria-label="Feed and alerts"
              className="absolute bottom-4 left-[var(--map-left)] top-[var(--map-top)] z-[65] flex w-[400px] max-w-[calc(100%-6rem)] flex-col overflow-hidden rounded-3xl border border-line bg-paper/95 shadow-float backdrop-blur-xl"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2.5">
                <p className="text-[14px] font-bold text-ink">Feed and alerts</p>
                <button onClick={() => setMenuOpen(false)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-ink-faint transition duration-200 hover:bg-canvas hover:text-ink">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {toolbar}
              <div className="min-h-0 flex-1">{panel}</div>
            </div>
          )}

          {demoOn && (
            <button
              onClick={exitDemo}
              className={cn('absolute top-[var(--map-top)] z-50 inline-flex h-11 items-center gap-1.5 rounded-full bg-navy-800 px-3.5 text-[12px] font-semibold text-white shadow-fab transition duration-200 hover:scale-[1.05] hover:bg-navy-900', isDesktop ? 'left-[calc(var(--map-left)+196px)]' : 'left-3')}
              title="This is a pretend location in the sample city. Tap to leave the demo."
            >
              <Sparkles className="h-3.5 w-3.5" /> Demo, not your location <X className="h-3.5 w-3.5 opacity-70" />
            </button>
          )}
          {px.sim && (
            <span className={cn('absolute top-[var(--map-top)] z-50 inline-flex h-11 items-center gap-1.5 rounded-full bg-civic px-3.5 text-[12px] font-semibold text-civic-on shadow-fab', isDesktop ? 'left-[calc(var(--map-left)+196px)]' : 'left-3')}>
              {px.sim === 'drive' ? <Car className="h-3 w-3" /> : <Footprints className="h-3 w-3" />} Simulation
            </span>
          )}
          {insideNow && !selectedRow && (
            <span
              className="absolute bottom-9 left-1/2 z-50 w-fit max-w-[80%] -translate-x-1/2 truncate rounded-full px-4 py-2 text-[12.5px] font-semibold text-white shadow-float"
              style={{ background: WARNING_META[insideNow.kind].hex }}
            >
              You are in: {insideNow.headline}
            </span>
          )}

          {selectedRow && (
            <MarkerCard
              key={selectedRow.id}
              report={selectedRow.r}
              km={selectedRow.km}
              dir={selectedRow.dir}
              fromLabel={fromLabel}
              reportsHere={reportsHere}
              onClose={() => setSelected(null)}
              onOpen={() => navigate(`/reports/${selectedRow.id}`)}
            />
          )}
          {selectedTraffic && (
            <div className="absolute bottom-9 left-[var(--map-left)] right-[68px] z-50 max-w-[360px] rounded-2xl border border-line bg-paper/95 p-4 shadow-float backdrop-blur-xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[13.5px] font-bold text-ink">Traffic report</p>
                  <p className="mt-0.5 text-[11.5px] text-ink-soft">{formatDistance(selectedTraffic.km)} away</p>
                </div>
                <button onClick={() => setSelected(null)} className="flex h-7 w-7 items-center justify-center rounded-full text-ink-faint hover:bg-canvas" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <button
                onClick={() => navigate(`/traffic/${selectedTraffic.id}`)}
                className="mt-3 rounded-full bg-civic px-4 py-2 text-[12.5px] font-semibold text-civic-on transition duration-200 hover:bg-civic-bright"
              >
                Open report
              </button>
            </div>
          )}
         </div>
        </div>

        {/* the panel as a bottom sheet, on a phone */}
        {!isDesktop && !fullscreen && (
          <div
            className={cn(
              'absolute inset-x-0 bottom-0 z-[55] flex flex-col overflow-hidden rounded-t-3xl border border-b-0 border-line bg-paper shadow-[0_-8px_30px_rgba(15,23,42,0.18)] transition-[height] duration-300',
              sheet === 'full' ? 'h-[88%]' : sheet === 'half' ? 'h-[58%]' : '',
            )}
            style={sheet === 'peek' ? { height: PEEK_PX } : undefined}
          >
            <div
              className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center"
              role="button"
              tabIndex={0}
              aria-label={sheet === 'peek' ? 'Open the panel' : 'Close the panel'}
              onPointerDown={(e) => {
                dragY.current = e.clientY
                try {
                  e.currentTarget.setPointerCapture(e.pointerId)
                } catch {
                  /* ignore */
                }
              }}
              onPointerUp={(e) => {
                const d = e.clientY - (dragY.current ?? e.clientY)
                dragY.current = null
                if (d < -30) stepSheet(1)
                else if (d > 30) stepSheet(-1)
                else setSheet((s) => (s === 'peek' ? 'half' : 'peek'))
              }}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSheet((s) => (s === 'peek' ? 'half' : 'peek'))}
            >
              <span className="h-1.5 w-10 rounded-full bg-line" />
            </div>
            <div className="min-h-0 flex-1">{panel}</div>
          </div>
        )}
      </section>
    </div>
  )
}
