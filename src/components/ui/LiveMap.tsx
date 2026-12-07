import { MapFab, MapFabStack, MapFabStackButton, MapPill } from '@/components/map/MapFab'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Footprints, Layers, LocateFixed, Minus, Plus } from 'lucide-react'
import type { GeoPoint } from '@/types'
import type { TravelMode } from '@/lib/motion'
import { ICONS, type IconKey } from '@/lib/issueIcons'
import { formatDistance } from '@/lib/geo'
import { useTheme } from '@/context/ThemeContext'
import { cn } from '@/lib/utils'

/**
 * A slippy map in the style of Google Maps: drag to pan, Ctrl+scroll or the buttons to
 * zoom, and a follow mode that keeps the user's live position in the middle.
 *
 * What makes it feel like a real navigation map:
 *  - the user's marker glides between GPS fixes instead of jumping, and turns into a
 *    direction arrow that rotates with the heading while moving
 *  - pan away and a "Back to my location" button glides you home
 *  - pins group into numbered clusters when zoomed out, so the map stays readable
 *  - a scale bar, an accuracy ring, and tiles that fade in instead of popping
 *
 * Map pictures come from OpenStreetMap's public tile servers, which need no key. They
 * need an internet connection, and the attribution in the corner is required by OSM's
 * terms. OSM asks that apps keep to light use, so a busy production app should move to a
 * paid tile provider. The colours are softened with a filter so the map reads calm, and
 * darkened properly at night. When tiles cannot load, the map falls back to a plain grid
 * and every marker still works.
 */

export type PinTone = 'danger' | 'amber' | 'emerald' | 'civic' | 'violet' | 'muted'
export const TONE_HEX: Record<PinTone, string> = {
  danger: '#EA4335',
  amber: '#F29900',
  emerald: '#34A853',
  civic: '#1A73E8',
  violet: '#8E6BBF',
  muted: '#7B8794',
}

export interface MapPin {
  id: string
  lat: number
  lng: number
  tone: PinTone
  label: string
  icon?: IconKey
  /** the pin's own colour, so each kind of issue looks different. Falls back to the tone. */
  hex?: string
  /** drawn as a small dot on the pin, so how bad it is stays visible whatever the colour */
  severity?: 'high' | 'medium' | 'low'
}

export interface MapZone {
  id: string
  lat: number
  lng: number
  radiusM: number
  hex: string
  label: string
}

export interface MapUser {
  pos: GeoPoint
  headingDeg: number | null
  mode: TravelMode
}

const TILE = 256
const MIN_Z = 12
const MAX_Z = 19
export const BLUE = '#1A73E8'
/** pins closer together than this many pixels merge into one numbered cluster */
const CLUSTER_PX = 38
/** from this zoom in, every pin is shown on its own */
const CLUSTER_UNTIL_ZOOM = 16

const lngToX = (lng: number, z: number) => ((lng + 180) / 360) * TILE * 2 ** z
const latToY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z
}
const xToLng = (x: number, z: number) => (x / (TILE * 2 ** z)) * 360 - 180
const yToLat = (y: number, z: number) => {
  const n = Math.PI - (2 * Math.PI * y) / (TILE * 2 ** z)
  return (Math.atan(Math.sinh(n)) * 180) / Math.PI
}
/** metres covered by one screen pixel at this latitude and zoom */
const metresPerPx = (lat: number, z: number) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z

const metresBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180))

function tileUrl(z: number, x: number, y: number) {
  return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
}

/** Softens the colourful default style so it reads like a quiet navigation map, and darkens it for night. */
/**
 * Two looks. "Standard" keeps the map's own natural colours (green parks, blue water, warm roads on a
 * cream ground) so it clearly reads as a map and stands apart from the app's navy and pale blue. "Soft"
 * mutes everything for a calmer, greyer picture.
 */
export type MapStyle = 'standard' | 'soft'
const STYLE_KEY = 'thirdeye:mapstyle'
const TILE_FILTER: Record<MapStyle, { light: string; dark: string }> = {
  standard: {
    light: 'saturate(1.25) contrast(1.04)',
    dark: 'invert(1) hue-rotate(180deg) brightness(0.82) contrast(0.95) saturate(0.85)',
  },
  soft: {
    light: 'saturate(0.55) brightness(1.04) contrast(0.96)',
    dark: 'invert(1) hue-rotate(180deg) brightness(0.8) contrast(0.92) saturate(0.55)',
  },
}
const STYLE_LABEL: Record<MapStyle, { name: string; blurb: string }> = {
  standard: { name: 'Standard', blurb: 'Full colour' },
  soft: { name: 'Soft', blurb: 'Muted and calm' },
}

const NICE_M = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000]

/** A Google-style teardrop pin with a white icon inside. */
export function Pin({ hex, Icon, big, severity }: { hex: string; Icon: (typeof ICONS)[IconKey]; big: boolean; severity?: 'high' | 'medium' | 'low' }) {
  const w = big ? 42 : 34
  const h = big ? 54 : 44
  return (
    <span
      className="relative block"
      // a clean white-edged pin with a soft shadow, so it stands out on light and dark maps alike
      style={{ width: w, height: h, filter: `drop-shadow(0 1px 1.5px rgba(15,23,42,0.35)) drop-shadow(0 5px 8px rgba(15,23,42,0.28))` }}
    >
      <svg viewBox="0 0 28 36" width={w} height={h} aria-hidden>
        <path
          d="M14 1C6.8 1 1 6.7 1 13.7c0 9.1 11.3 19.5 12 20.1.6.5 1.4.5 2 0 .7-.6 12-11 12-20.1C27 6.7 21.2 1 14 1z"
          fill={hex}
          stroke="#fff"
          strokeWidth="2.2"
        />
      </svg>
      <Icon
        className="absolute text-white"
        style={{ left: '50%', top: big ? 11 : 9, width: big ? 21 : 17, height: big ? 21 : 17, transform: 'translateX(-50%)' }}
        strokeWidth={2.4}
      />
      {severity && severity !== 'low' && (
        <span
          aria-hidden
          className="absolute -right-0.5 -top-0.5 h-[13px] w-[13px] rounded-full border-2 border-white"
          style={{ background: severity === 'high' ? '#EA4335' : '#F9AB00' }}
        />
      )}
    </span>
  )
}

/** Everything a map engine needs from the page. Any engine (this 2D one, or a future 3D one) takes exactly these. */
export interface LiveMapProps {
  user: MapUser | null
  trail: GeoPoint[]
  pins: MapPin[]
  zones: MapZone[]
  /** where to look when there is no live position yet */
  fallbackCenter: GeoPoint
  follow: boolean
  onFollowChange: (on: boolean) => void
  /** zoom used while following. Closer on foot, wider when driving. */
  suggestedZoom?: number
  /** draws a faint ring of this size around the user */
  alertRadiusM?: number
  selectedId?: string | null
  /** markers and zones that are alerting right now: they pulse so the eye finds them */
  highlightIds?: ReadonlySet<string>
  onSelectPin?: (id: string) => void
  /** a tap on empty map (not a drag), so a card can be dismissed */
  onBackgroundClick?: (lat: number, lng: number) => void
  /** the next tap sets the user's position by hand, so show a crosshair */
  placing?: boolean
  /** always draw every pin on its own, never as a numbered group */
  noCluster?: boolean
  /** glide to this spot, with a little room for a card below it. A new `key` triggers a new glide. */
  focus?: { lat: number; lng: number; key: string } | null
  /** let the plain mouse wheel zoom, for when the map fills the screen */
  wheelZoom?: boolean
  /** what the way-back button says, such as "my location" or the area name */
  homeLabel?: string
  /** with no known position, the round locate button asks for it instead of just recentring */
  onLocateRequest?: () => void
  className?: string
}

export function LiveMap({
  user,
  trail,
  pins,
  zones,
  fallbackCenter,
  follow,
  onFollowChange,
  suggestedZoom = 16,
  alertRadiusM,
  selectedId,
  highlightIds,
  onSelectPin,
  onBackgroundClick,
  placing,
  noCluster,
  focus,
  wheelZoom,
  homeLabel = 'my location',
  onLocateRequest,
  className,
}: LiveMapProps) {
  const { resolved } = useTheme()
  const dark = resolved === 'dark'
  const wrap = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 640, h: 420 })
  const [zoom, setZoom] = useState(suggestedZoom)
  const [center, setCenter] = useState<{ lat: number; lng: number }>(() => user?.pos ?? fallbackCenter)
  const [tileLoaded, setTileLoaded] = useState(false)
  const [tileErrors, setTileErrors] = useState(0)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ dist: number } | null>(null)
  const fly = useRef<number | null>(null)
  const [hint, setHint] = useState(() => {
    try {
      return localStorage.getItem('thirdeye:maphint') !== '1'
    } catch {
      return false
    }
  })
  // the spot "back" goes to: the user when we know where they are, otherwise the area being shown
  const home = user?.pos ?? fallbackCenter

  const [mapStyle, setMapStyle] = useState<MapStyle>(() => {
    try {
      return localStorage.getItem(STYLE_KEY) === 'soft' ? 'soft' : 'standard'
    } catch {
      return 'standard'
    }
  })
  const [layersOpen, setLayersOpen] = useState(false)
  const chooseStyle = (s: MapStyle) => {
    setMapStyle(s)
    setLayersOpen(false)
    try {
      localStorage.setItem(STYLE_KEY, s)
    } catch {
      /* ignore */
    }
  }

  // the heading as a running total of degrees, so crossing north (359 to 1) turns the short way
  // round instead of spinning almost a full circle backwards
  const [hdg, setHdg] = useState<number | null>(null)
  const rawHeading = user?.headingDeg ?? null
  useEffect(() => {
    if (rawHeading === null) return
    setHdg((prev) => {
      if (prev === null) return rawHeading
      const delta = ((((rawHeading - prev) % 360) + 540) % 360) - 180
      return prev + delta
    })
  }, [rawHeading])
  const prevFollow = useRef(follow)

  // the marker's drawn position glides toward each new fix instead of jumping to it
  const [shown, setShown] = useState<{ lat: number; lng: number } | null>(user ? { lat: user.pos.lat, lng: user.pos.lng } : null)
  const shownRef = useRef(shown)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 640, h: el.clientHeight || 420 }))
    ro.observe(el)
    setSize({ w: el.clientWidth || 640, h: el.clientHeight || 420 })
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!user) {
      shownRef.current = null
      setShown(null)
      return
    }
    const to = { lat: user.pos.lat, lng: user.pos.lng }
    const from = shownRef.current
    // a first fix, or a jump of more than a few km (a simulation starting), is shown straight away
    if (!from || metresBetween(from, to) > 3000) {
      shownRef.current = to
      setShown(to)
      return
    }
    const t0 = performance.now()
    const dur = 750
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur)
      const e = 1 - (1 - k) * (1 - k)
      const p = { lat: from.lat + (to.lat - from.lat) * e, lng: from.lng + (to.lng - from.lng) * e }
      shownRef.current = p
      setShown(p)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [user?.pos.lat, user?.pos.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  const stopFly = useCallback(() => {
    if (fly.current != null) cancelAnimationFrame(fly.current)
    fly.current = null
  }, [])

  /** Glide the view to a place instead of jumping. */
  const flyTo = useCallback(
    (to: { lat: number; lng: number }, ms = 500) => {
      stopFly()
      const from = { lat: center.lat, lng: center.lng }
      const t0 = performance.now()
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / ms)
        const e = 1 - Math.pow(1 - k, 3)
        setCenter({ lat: from.lat + (to.lat - from.lat) * e, lng: from.lng + (to.lng - from.lng) * e })
        fly.current = k < 1 ? requestAnimationFrame(tick) : null
      }
      fly.current = requestAnimationFrame(tick)
    },
    [center.lat, center.lng, stopFly],
  )

  // follow mode keeps the live position centred, and zooms to suit how the user is travelling
  useEffect(() => {
    if (follow && shown && fly.current == null) setCenter({ lat: shown.lat, lng: shown.lng })
  }, [follow, shown])
  useEffect(() => {
    if (follow) setZoom(suggestedZoom)
  }, [follow, suggestedZoom])
  // coming back to follow mode after panning away: glide home
  useEffect(() => {
    if (follow && !prevFollow.current) flyTo({ lat: home.lat, lng: home.lng })
    prevFollow.current = follow
  }, [follow]) // eslint-disable-line react-hooks/exhaustive-deps

  // asked to look at a spot (a tapped pin, the nearest issue): glide there, pin a little above centre
  useEffect(() => {
    if (!focus) return
    const z = Math.max(zoom, 16)
    setZoom(z)
    const cy = latToY(focus.lat, z) + size.h * 0.14
    flyTo({ lat: yToLat(cy, z), lng: focus.lng }, 550)
  }, [focus?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  // nothing to follow: sit on the fallback until the user moves the map themselves
  useEffect(() => {
    if (!user && !drag.current) setCenter({ lat: fallbackCenter.lat, lng: fallbackCenter.lng })
  }, [user, fallbackCenter.lat, fallbackCenter.lng])
  useEffect(() => () => stopFly(), [stopFly])

  const changeZoom = useCallback((d: number) => setZoom((z) => Math.max(MIN_Z, Math.min(MAX_Z, z + d))), [])

  // wheel zoom needs Ctrl or Cmd (which a trackpad pinch also sends), so a plain scroll still scrolls the page
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    let last = 0
    const onWheel = (e: WheelEvent) => {
      if (!wheelZoom && !e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const now = Date.now()
      if (now - last < 160) return
      last = now
      changeZoom(e.deltaY < 0 ? 1 : -1)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [changeZoom, wheelZoom])

  const ox = lngToX(center.lng, zoom) - size.w / 2
  const oy = latToY(center.lat, zoom) - size.h / 2
  const proj = useCallback(
    (lat: number, lng: number) => ({ x: lngToX(lng, zoom) - ox, y: latToY(lat, zoom) - oy }),
    [zoom, ox, oy],
  )

  const tiles = useMemo(() => {
    const n = 2 ** zoom
    const list: { key: string; src: string; left: number; top: number }[] = []
    const x0 = Math.floor(ox / TILE)
    const x1 = Math.floor((ox + size.w) / TILE)
    const y0 = Math.max(0, Math.floor(oy / TILE))
    const y1 = Math.min(n - 1, Math.floor((oy + size.h) / TILE))
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const wrapped = ((x % n) + n) % n
        list.push({
          key: `${zoom}/${x}/${y}`,
          src: tileUrl(zoom, wrapped, y),
          left: x * TILE - ox,
          top: y * TILE - oy,
        })
      }
    }
    return list
  }, [zoom, ox, oy, size.w, size.h])

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-map-control]')) return
    stopFly()
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    if (pointers.current.size === 2) {
      // a second finger: switch from dragging to pinch zooming
      const [a, b] = [...pointers.current.values()]
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) }
      drag.current = null
      return
    }
    drag.current = { x: e.clientX, y: e.clientY, moved: false }
  }
  const dismissHint = () => {
    setHint(false)
    try {
      localStorage.setItem('thirdeye:maphint', '1')
    } catch {
      /* ignore */
    }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const ratio = dist / Math.max(1, pinch.current.dist)
      // tiles come in whole zoom levels, so each spread or squeeze past about a half steps one level
      if (ratio > 1.45) {
        changeZoom(1)
        pinch.current.dist = dist
      } else if (ratio < 0.69) {
        changeZoom(-1)
        pinch.current.dist = dist
      }
      return
    }
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    if (!d.moved) onFollowChange(false)
    d.moved = true
    d.x = e.clientX
    d.y = e.clientY
    const cx = lngToX(center.lng, zoom) - dx
    const cy = latToY(center.lat, zoom) - dy
    setCenter({ lat: Math.max(-85, Math.min(85, yToLat(cy, zoom))), lng: xToLng(cx, zoom) })
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const had = pointers.current.delete(e.pointerId)
    if (hint && had) dismissHint()
    if (pinch.current) {
      // fingers lifting after a pinch must not turn into a tap or a drag
      if (pointers.current.size < 2) pinch.current = null
      drag.current = null
      return
    }
    // a touch or click that never moved is a tap on empty map
    if (had && e.type === 'pointerup' && drag.current && !drag.current.moved && wrap.current) {
      const r = wrap.current.getBoundingClientRect()
      onBackgroundClick?.(yToLat(oy + (e.clientY - r.top), zoom), xToLng(ox + (e.clientX - r.left), zoom))
    }
    drag.current = null
  }
  const onDoubleClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-map-control]') || zoom >= MAX_Z) return
    if (!follow && wrap.current) {
      // zoom in on the spot that was tapped, not the middle of the map
      const r = wrap.current.getBoundingClientRect()
      const dx = e.clientX - r.left - size.w / 2
      const dy = e.clientY - r.top - size.h / 2
      const nx = (lngToX(center.lng, zoom) + dx) * 2 - dx
      const ny = (latToY(center.lat, zoom) + dy) * 2 - dy
      setCenter({ lat: yToLat(ny, zoom + 1), lng: xToLng(nx, zoom + 1) })
    }
    changeZoom(1)
  }

  const youPx = user && shown ? proj(shown.lat, shown.lng) : null
  const trailPts = useMemo(
    () => trail.map((p) => proj(p.lat, p.lng)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
    [trail, proj],
  )

  // pins, grouped into numbered clusters when zoomed out
  const markers = useMemo(() => {
    type Item =
      | { kind: 'pin'; pin: MapPin; x: number; y: number }
      | { kind: 'cluster'; n: number; x: number; y: number; ids: string[] }
    const visible = pins
      .map((pin) => ({ pin, ...proj(pin.lat, pin.lng) }))
      .filter((p) => p.x > -40 && p.y > -60 && p.x < size.w + 40 && p.y < size.h + 40)
    if (noCluster || zoom >= CLUSTER_UNTIL_ZOOM) return visible.map((v): Item => ({ kind: 'pin', pin: v.pin, x: v.x, y: v.y }))
    const groups: { x: number; y: number; members: typeof visible }[] = []
    for (const v of visible) {
      // the pin being looked at is never swallowed by a cluster
      const g = v.pin.id === selectedId ? undefined : groups.find((c) => Math.hypot(c.x - v.x, c.y - v.y) < CLUSTER_PX)
      if (g) {
        g.members.push(v)
        g.x = g.members.reduce((s, m) => s + m.x, 0) / g.members.length
        g.y = g.members.reduce((s, m) => s + m.y, 0) / g.members.length
      } else groups.push({ x: v.x, y: v.y, members: [v] })
    }
    return groups.map((g): Item =>
      g.members.length === 1
        ? { kind: 'pin', pin: g.members[0].pin, x: g.members[0].x, y: g.members[0].y }
        : { kind: 'cluster', n: g.members.length, x: g.x, y: g.y, ids: g.members.map((m) => m.pin.id) },
    )
  }, [pins, proj, size.w, size.h, zoom, selectedId, noCluster])

  // zone labels. Warnings that overlap each other get their labels stacked, not piled on one spot.
  const zoneLabels = useMemo(() => {
    const placed: { x: number; y: number }[] = []
    const out: { id: string; label: string; hex: string; x: number; y: number }[] = []
    for (const z of zones) {
      const p = proj(z.lat, z.lng)
      if (p.x < -80 || p.y < -40 || p.x > size.w + 80 || p.y > size.h + 40) continue
      let y = p.y - 8
      for (let i = 0; i < 8 && placed.some((q) => Math.abs(q.x - p.x) < 110 && Math.abs(q.y - y) < 22); i++) y += 22
      placed.push({ x: p.x, y })
      out.push({ id: z.id, label: z.label, hex: z.hex, x: p.x, y })
    }
    return out
  }, [zones, proj, size.w, size.h])

  // scale bar, like Google Maps: a round distance and a bar of the right length
  const scale = useMemo(() => {
    const mpp = metresPerPx(center.lat, zoom)
    const target = mpp * 96
    const m = [...NICE_M].reverse().find((v) => v <= target) ?? NICE_M[0]
    return { px: m / mpp, label: formatDistance(m / 1000) }
  }, [center.lat, zoom])

  const zoomToCluster = (ids: string[], x: number, y: number) => {
    onFollowChange(false)
    stopFly()
    setCenter({ lat: yToLat(oy + y, zoom), lng: xToLng(ox + x, zoom) })
    setZoom((z) => Math.min(MAX_Z, z + 2))
    void ids
  }

  const awayM = metresBetween(center, home)
  const tilesFailed =!tileLoaded && tileErrors >= 3
  const driving = user?.mode === 'driving'
  const walking = user?.mode === 'walking'
  const tileFilter = TILE_FILTER[mapStyle][dark ? 'dark' : 'light']

  return (
    <div
      ref={wrap}
      className={cn(
        'relative h-full w-full touch-none select-none overflow-hidden',
        dark ? 'bg-[#1b1f24]' : 'bg-[#e8eaed]',
        placing ? 'cursor-crosshair' : drag.current ? 'cursor-grabbing' : 'cursor-grab',
        className,
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      role="application"
      aria-label="Live map of your surroundings"
    >
      {/* plain grid, always underneath, so the map still reads when tiles cannot load */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(${dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} 1px, transparent 1px), linear-gradient(90deg, ${dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} 1px, transparent 1px)`,
          backgroundSize: '40px 40px',
        }}
      />

      {/* map pictures, fading in as they arrive */}
      <div className="absolute inset-0" style={{ filter: tileFilter }}>
        {tiles.map((t) => (
          <img
            key={t.key}
            ref={(el) => {
              if (el && el.complete && el.naturalWidth > 0) el.style.opacity = '1'
            }}
            src={t.src}
            alt=""
            draggable={false}
            onLoad={(e) => {
              e.currentTarget.style.opacity = '1'
              setTileLoaded(true)
            }}
            onError={() => setTileErrors((n) => n + 1)}
            className="pointer-events-none absolute max-w-none"
            style={{ left: t.left, top: t.top, width: TILE, height: TILE, opacity: 0, transition: 'opacity 260ms ease-out' }}
          />
        ))}
      </div>

      {/* zones, trail, alert ring, accuracy */}
      <svg className="pointer-events-none absolute inset-0" width={size.w} height={size.h}>
        {zones.map((z) => {
          const p = proj(z.lat, z.lng)
          const r = Math.max(10, z.radiusM / metresPerPx(z.lat, zoom))
          const hl = highlightIds?.has(z.id)
          return (
            <circle
              key={z.id}
              className={hl ? 'animate-pulse' : undefined}
              cx={p.x}
              cy={p.y}
              r={r}
              fill={z.hex}
              fillOpacity={hl ? 0.26 : 0.13}
              stroke={z.hex}
              strokeOpacity={hl ? 0.95 : 0.55}
              strokeWidth={hl ? 2.75 : 1.25}
            />
          )
        })}
        {trail.length > 1 && (
          <>
            <polyline points={trailPts} fill="none" stroke="#fff" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
            <polyline points={trailPts} fill="none" stroke={BLUE} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
          </>
        )}
        {user && youPx && alertRadiusM ? (
          <circle
            cx={youPx.x}
            cy={youPx.y}
            r={Math.max(14, alertRadiusM / metresPerPx(user.pos.lat, zoom))}
            fill={BLUE}
            fillOpacity={0.04}
            stroke={BLUE}
            strokeOpacity={0.35}
            strokeWidth={1}
            strokeDasharray="2 5"
          />
        ) : null}
        {user && youPx && user.pos.accuracy ? (
          <circle
            cx={youPx.x}
            cy={youPx.y}
            r={Math.max(7, user.pos.accuracy / metresPerPx(user.pos.lat, zoom))}
            fill={BLUE}
            fillOpacity={0.13}
            stroke={BLUE}
            strokeOpacity={0.35}
            strokeWidth={1}
          />
        ) : null}
      </svg>

      {/* zone labels */}
      {zoneLabels.map((l) => (
        <span
          key={`l-${l.id}`}
          className="pointer-events-none absolute flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-md bg-white/95 px-2 py-0.5 text-[10.5px] font-semibold text-slate-800 shadow-[0_1px_4px_rgba(0,0,0,0.3)]"
          style={{ left: l.x, top: l.y }}
        >
          <span className="h-2 w-2 rounded-full" style={{ background: l.hex }} />
          {l.label}
        </span>
      ))}

      {/* issue pins and clusters */}
      {markers.map((m) => {
        if (m.kind === 'cluster') {
          return (
            <button
              key={`c-${m.ids[0]}-${m.n}`}
              data-map-control
              type="button"
              onClick={() => zoomToCluster(m.ids, m.x, m.y)}
              className="absolute flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#1f3a6e] text-[13px] font-bold text-white shadow-[0_2px_6px_rgba(0,0,0,0.4)] focus:outline-none"
              style={{ left: m.x, top: m.y, zIndex: 12 }}
              aria-label={`${m.n} issues here. Tap to zoom in.`}
            >
              {m.n}
            </button>
          )
        }
        const on = selectedId === m.pin.id
        const hl = !!highlightIds?.has(m.pin.id)
        const hex = m.pin.hex ?? TONE_HEX[m.pin.tone]
        const Icon = ICONS[m.pin.icon ?? 'other']
        return (
          <button
            key={m.pin.id}
            data-map-control
            type="button"
            onClick={() => onSelectPin?.(m.pin.id)}
            className="absolute -translate-x-1/2 -translate-y-full focus:outline-none"
            style={{ left: m.x, top: m.y, zIndex: on ? 30 : hl ? 20 : 10 }}
            aria-label={hl ? `Alert: ${m.pin.label}` : m.pin.label}
          >
            {hl && (
              <>
                <span aria-hidden className="absolute left-1/2 top-0 h-[30px] w-[30px] -translate-x-1/2 animate-ping rounded-full opacity-60" style={{ background: hex }} />
                <span aria-hidden className="absolute left-1/2 top-[-3px] h-9 w-9 -translate-x-1/2 rounded-full border-2" style={{ borderColor: hex }} />
              </>
            )}
            <Pin hex={hex} Icon={Icon} big={on} severity={m.pin.severity} />
          </button>
        )
      })}

      {/* you: a blue dot when still, a dot with a heading beam on foot, a car turned to face the road when driving */}
      {user && youPx && (
        <div className="pointer-events-none absolute z-40" style={{ left: youPx.x, top: youPx.y }} aria-label={driving ? 'You, driving' : walking ? 'You, walking' : 'You'}>
          {/* the beam of where you are heading, only once a direction is known */}
          {(driving || walking) && hdg !== null && (
            <svg
              className="absolute -left-[17px] -top-[17px] overflow-visible"
              width={34}
              height={34}
              viewBox="-17 -17 34 34"
              style={{ transform: `rotate(${hdg}deg)`, transition: 'transform 450ms ease-out' }}
            >
              <defs>
                <linearGradient id="beam" x1="0" y1="0" x2="0" y2="-1">
                  <stop offset="0" stopColor={BLUE} stopOpacity="0.4" />
                  <stop offset="1" stopColor={BLUE} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d="M0 0 L-17 -46 A 49 49 0 0 1 17 -46 Z" fill="url(#beam)" />
            </svg>
          )}
          {driving ? (
            <span
              className="absolute -left-[19px] -top-[19px] flex h-[38px] w-[38px] items-center justify-center rounded-full border-[3px] border-white shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
              style={{ background: BLUE }}
            >
              {/* a car seen from above, nose up, turned to the heading */}
              <svg
                width={22}
                height={22}
                viewBox="0 0 24 24"
                style={{ transform: `rotate(${hdg ?? 0}deg)`, transition: 'transform 450ms ease-out' }}
                aria-hidden
              >
                <rect x="6" y="2.5" width="12" height="19" rx="4.5" fill="#fff" />
                <path d="M7.9 8.2c1.4-.8 6.8-.8 8.2 0l-.9 3.1H8.8z" fill={BLUE} />
                <path d="M8.6 16.6h6.8l.5 2.2c-2.4.8-5.4.8-7.8 0z" fill={BLUE} />
                <rect x="4.6" y="7" width="1.7" height="3" rx=".8" fill="#fff" />
                <rect x="17.7" y="7" width="1.7" height="3" rx=".8" fill="#fff" />
              </svg>
            </span>
          ) : (
            <>
              {/* a slow pulse, so the eye finds "you are here" straight away */}
              <span className="absolute -left-[10px] -top-[10px] h-5 w-5 animate-ping rounded-full opacity-40" style={{ background: BLUE }} />
              <span
                className="absolute -left-[10px] -top-[10px] h-5 w-5 rounded-full border-[3px] border-white shadow-[0_1px_5px_rgba(0,0,0,0.45)]"
                style={{ background: BLUE }}
              />
              {walking && (
                <span className="absolute -left-[13px] -top-[40px] flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 border-white text-white shadow-[0_2px_6px_rgba(0,0,0,0.4)]" style={{ background: BLUE }}>
                  <Footprints className="h-3.5 w-3.5" strokeWidth={2.3} />
                </span>
              )}
            </>
          )}
        </div>
      )}

      {/* controls */}
      <MapFabStack className="absolute right-3 top-3 z-50">
        <MapFabStackButton onClick={() => changeZoom(1)} disabled={zoom >= MAX_Z} aria-label="Zoom in">
          <Plus className="h-[19px] w-[19px]" strokeWidth={2.2} />
        </MapFabStackButton>
        <span aria-hidden className="h-px w-6 bg-line" />
        <MapFabStackButton onClick={() => changeZoom(-1)} disabled={zoom <= MIN_Z} aria-label="Zoom out">
          <Minus className="h-[19px] w-[19px]" strokeWidth={2.2} />
        </MapFabStackButton>
      </MapFabStack>
      {/* map look: Standard (full colour) or Soft (muted) */}
      <div className="absolute right-3 top-[168px] z-50" data-map-control>
        <MapFab
          onClick={() => setLayersOpen((v) => !v)}
          aria-label="Map style"
          aria-expanded={layersOpen}
          title="Map style"
        >
          <Layers className="h-[19px] w-[19px]" />
        </MapFab>
        {layersOpen && (
          <div className="absolute right-0 top-14 w-[180px] overflow-hidden rounded-2xl border border-line bg-paper p-1.5 shadow-float">
            {(Object.keys(STYLE_LABEL) as MapStyle[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => chooseStyle(s)}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-canvas"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-ink">{STYLE_LABEL[s].name}</span>
                  <span className="block text-[11.5px] text-ink-faint">{STYLE_LABEL[s].blurb}</span>
                </span>
                {mapStyle === s && <Check className="h-4 w-4 shrink-0 text-[#1A73E8]" />}
              </button>
            ))}
          </div>
        )}
      </div>
      <MapFab
        onClick={() => {
          // nobody to centre on yet: ask for the user's position
          if (!user && onLocateRequest) {
            onLocateRequest()
            return
          }
          // already following but zoomed or nudged: still bring the view fully home
          if (follow) {
            setZoom(suggestedZoom)
            flyTo({ lat: home.lat, lng: home.lng })
          } else onFollowChange(true)
        }}
        active={follow && !!user}
        className="absolute bottom-9 right-3 z-50"
        aria-label={!user && onLocateRequest ? 'Show my location' : follow ? `Centre on ${homeLabel}` : `Back to ${homeLabel}`}
        title={!user && onLocateRequest ? 'Show my location' : follow ? `Centre on ${homeLabel}` : `Back to ${homeLabel}`}
      >
        <LocateFixed className="h-5 w-5" />
      </MapFab>

      {/* the obvious way home after panning away. Works with or without a live position. */}
      {!follow && !placing && (
        <MapPill onClick={() => onFollowChange(true)} className="absolute left-1/2 top-[64px] z-50 max-w-[calc(100%-7rem)] -translate-x-1/2 text-civic">
          <LocateFixed className="h-4 w-4 shrink-0" />
          <span className="truncate">
            Back to {homeLabel}
            {awayM > 40 ? <span className="font-medium text-ink-faint"> · {formatDistance(awayM / 1000)} away</span> : null}
          </span>
        </MapPill>
      )}

      {hint && (
        <button
          type="button"
          data-map-control
          onClick={dismissHint}
          className="absolute left-1/2 top-3 z-50 max-w-[70%] -translate-x-1/2 rounded-full bg-slate-900/85 px-3.5 py-1.5 text-center text-[11.5px] font-medium text-white shadow"
        >
          Drag to move. Pinch or use + and − to zoom. Tap a pin for details.
        </button>
      )}

      {tilesFailed && (
        <p className="absolute inset-x-3 bottom-16 z-40 rounded-lg bg-white px-3 py-2 text-center text-[11.5px] font-medium text-slate-700 shadow">
          Map pictures could not load, probably because you are offline. Your position and alerts still work.
        </p>
      )}

      {/* scale bar and attribution */}
      <div className="pointer-events-none absolute bottom-1.5 left-2 z-40 flex items-end gap-1.5 rounded bg-white/85 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
        <span className="relative inline-block h-[5px] border-x border-b border-slate-700" style={{ width: scale.px }} />
        <span className="tabular-nums leading-none">{scale.label}</span>
      </div>
      <p className="absolute bottom-0 right-0 z-40 rounded-tl bg-white/85 px-1.5 py-0.5 text-[10px] text-slate-600">
        © OpenStreetMap contributors
      </p>
    </div>
  )
}
