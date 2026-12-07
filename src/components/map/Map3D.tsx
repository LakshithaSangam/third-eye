import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// The worker is a separate file that maplibre looks for next to its own code. A production build moves that code into a
// bundled chunk, so the worker has to be shipped as an asset and its address handed over (see setWorkerUrl below).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { Check, Compass, Footprints, Layers, LocateFixed, Minus, Plus } from 'lucide-react'
import { ICONS } from '@/lib/issueIcons'
import { formatDistance } from '@/lib/geo'
import { useTheme } from '@/context/ThemeContext'
import { MAP_STYLES, resolveLook, useMapStylePref, type MapLook } from '@/lib/mapStyle'
import { MapStyleSwatch } from '@/components/ui/MapStyleSwatch'
import { useClickOutside } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { BLUE, Pin, TONE_HEX, LiveMap, type MapPin } from '@/components/ui/LiveMap'
import { MapFab, MapFabStack, MapFabStackButton, MapPill } from './MapFab'
import type { MapEngineProps } from './types'

/**
 * The main map engine: MapLibre GL JS on keyless data, no 3D building blocks.
 *
 *  - Satellite (the default): Esri World Imagery. Esri does NOT answer 404 where it has no imagery for a zoom level, it
 *    answers 200 with a grey "Map data not yet available" picture. So the source's real top zoom is found with Esri's own
 *    tilemap service for the place being looked at (`probeSatMaxZoom`), and MapLibre stretches the last real level beyond it
 *    (overzoom) instead of ever showing that grey picture.
 *  - Day / night: a clean street map drawn from OpenFreeMap vector tiles (OpenStreetMap data) with flat footprints.
 *  - Terrain: OpenTopoMap with hill shading.
 *  - Names (places, roads, landmarks) come from the vector tiles on every look, so they never depend on Esri's label tiles.
 *  - The 2D / 3D button is a camera tilt only. There are no extruded buildings.
 *  - The app's own pins, clusters, warning zones, the user marker and follow mode, as HTML markers and GeoJSON layers.
 *
 * If the browser cannot do WebGL it quietly falls back to the older flat map.
 * (The file keeps its name so the engine registry and imports stay as they are.)
 */

// in dev maplibre finds its worker by itself (see optimizeDeps in vite.config.ts)
if (import.meta.env.PROD) maplibregl.setWorkerUrl(workerUrl)

const satSource = (maxzoom: number) =>
  ({
    type: 'raster',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    tileSize: 256,
    maxzoom,
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
  }) as maplibregl.RasterSourceSpecification

const tileOf = (lat: number, lng: number, z: number) => {
  const n = 2 ** z
  const x = Math.floor(((lng + 180) / 360) * n)
  const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n)
  return { x, y }
}

/**
 * The highest zoom at which Esri really has imagery at this spot, asked of Esri's tilemap service (it answers 1 for a tile
 * that exists and 0 for one that would be the grey placeholder). Returns null if the question could not be answered.
 */
async function probeSatMaxZoom(lat: number, lng: number): Promise<number | null> {
  try {
    for (const z of [19, 18, 17, 16]) {
      const { x, y } = tileOf(lat, lng, z)
      const r = await fetch(`https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/tilemap/${z}/${y}/${x}/1/1?f=json`)
      if (!r.ok) return null
      const j = (await r.json()) as { data?: number[]; valid?: boolean }
      if (j.valid !== false && j.data?.[0] === 1) return z
    }
    return 15
  } catch {
    return null
  }
}

let satGen = 0
/**
 * Swaps the satellite source for one that declares the real top zoom. The new layer goes on top of the old one and the old
 * one is only removed once the new one has its tiles, so the picture never blanks while this happens.
 */
function setSatMaxZoom(map: MLMap, maxzoom: number) {
  const old = map.getStyle().layers.filter((l) => l.id === 'sat' || l.id.startsWith('sat-')).map((l) => l.id)
  const current = old[old.length - 1]
  if (current && (map.getSource(current) as { maxzoom?: number } | undefined)?.maxzoom === maxzoom) return
  const id = `sat-${++satGen}`
  const visibility = current ? map.getLayoutProperty(current, 'visibility') : 'none'
  map.addSource(id, satSource(maxzoom))
  map.addLayer({ id, type: 'raster', source: id, layout: { visibility: visibility ?? 'none' } }, map.getLayer('topo') ? 'topo' : undefined)
  let done = false
  const finish = () => {
    if (done) return
    done = true
    map.off('sourcedata', onData)
    for (const o of old) {
      if (map.getLayer(o)) map.removeLayer(o)
      if (map.getSource(o)) map.removeSource(o)
    }
  }
  const onData = (e: maplibregl.MapSourceDataEvent) => {
    if (e.sourceId === id && map.isSourceLoaded(id)) finish()
  }
  map.on('sourcedata', onData)
  window.setTimeout(finish, 5000)
}

const STYLE = {
  version: 8,
  // text for the place labels. Same host as the vector tiles below.
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    // the other map styles you can pick in Settings. Each is only drawn when it is the chosen one.
    // Esri's top zoom depends on where you are (see probeSatMaxZoom), 17 is safe nearly everywhere. Swapped once probed.
    sat: satSource(17),
    topo: {
      type: 'raster',
      tiles: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 17,
      attribution: '&copy; OpenStreetMap contributors, SRTM | Map style &copy; OpenTopoMap (CC-BY-SA)',
    },
    // elevation, only used to shade hills on the terrain look
    // (Mapterhorn's elevation tiles end at zoom 12, closer than that the last tile is stretched. Asking for more is a 404.)
    hillshadeSource: {
      type: 'raster-dem',
      tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
      encoding: 'terrarium',
      tileSize: 512,
      maxzoom: 12,
      attribution: '<a href="https://mapterhorn.com/attribution" target="_blank">&copy; Mapterhorn</a>',
    },
    // land, water, roads, building footprints, places: the base map is drawn from these
    ofm: {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
      attribution:
        '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
    },
  },
  layers: [
    { id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' } },
    { id: 'topo', type: 'raster', source: 'topo', layout: { visibility: 'none' } },
    { id: 'hills', type: 'hillshade', source: 'hillshadeSource', layout: { visibility: 'none' }, paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#473B24' } },
  ],
} as maplibregl.StyleSpecification

/** Following the user stays at most this close, so there is always room to see the streets around you. */
const MAX_FOLLOW_ZOOM = 18
const MIN_FOLLOW_ZOOM = 14
/** The camera can go this close. Beyond the imagery's real top zoom the last real picture is simply stretched (overzoom). */
const MAX_ZOOM = 20
const MIN_ZOOM = 3
/** how far the camera tips in the 3D view (0 is straight down) */
const TILT_PITCH = 60
const MAX_TILT_PITCH = 70
const TILT_KEY = 'thirdeye:map-3d'


const CLUSTER_PX = 38
const CLUSTER_UNTIL_ZOOM = 16

const metresBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180))

/** a circle of `r` metres around a point, as a closed ring of [lng, lat] */
function ring(lat: number, lng: number, r: number, steps = 56): [number, number][] {
  const dLat = r / 111_320
  const dLng = r / (111_320 * Math.cos((lat * Math.PI) / 180))
  const out: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const a = (2 * Math.PI * i) / steps
    out.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)])
  }
  return out
}

interface Entry {
  key: string
  lng: number
  lat: number
  anchor: 'bottom' | 'center'
  dy?: number
  z?: number
}

/** Keeps one HTML marker per entry on the map and hands back each marker's element, so React can draw into it. */
function useMarkers(map: MLMap | null, entries: Entry[]) {
  const store = useRef(new Map<string, { marker: maplibregl.Marker; el: HTMLDivElement }>())
  const [els, setEls] = useState<Map<string, HTMLElement>>(new Map())
  useEffect(() => {
    if (!map) return
    const want = new Set(entries.map((e) => e.key))
    let changed = false
    for (const [k, v] of store.current) {
      if (!want.has(k)) {
        v.marker.remove()
        store.current.delete(k)
        changed = true
      }
    }
    for (const e of entries) {
      let v = store.current.get(e.key)
      if (!v) {
        const el = document.createElement('div')
        const marker = new maplibregl.Marker({ element: el, anchor: e.anchor, offset: [0, e.dy ?? 0] }).setLngLat([e.lng, e.lat]).addTo(map)
        v = { marker, el }
        store.current.set(e.key, v)
        changed = true
      } else {
        v.marker.setLngLat([e.lng, e.lat])
        if (e.dy !== undefined) v.marker.setOffset([0, e.dy])
      }
      v.el.style.zIndex = String(e.z ?? 10)
    }
    if (changed) setEls(new Map([...store.current].map(([k, v]) => [k, v.el])))
  }, [map, entries])
  useEffect(
    () => () => {
      for (const v of store.current.values()) {
        try {
          v.marker.remove()
        } catch {
          /* the map is already gone */
        }
      }
      store.current.clear()
    },
    [],
  )
  return els
}

type Item =
  | { kind: 'pin'; key: string; pin: MapPin; lng: number; lat: number }
  | { kind: 'cluster'; key: string; n: number; lng: number; lat: number }

export function Map3D(props: MapEngineProps) {
  const {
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
    homeLabel = 'my location',
    onLocateRequest,
    className,
  } = props
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MLMap | null>(null)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const { resolved } = useTheme()
  const [stylePref, setStylePref] = useMapStylePref()
  const look = resolveLook(stylePref, resolved === 'dark')
  const [styleVersion, setStyleVersion] = useState(0)
  // the sharpest satellite zoom that really exists where the camera is (see probeSatMaxZoom), and whether tiles are still coming
  const [satMax, setSatMax] = useState(17)
  const [busy, setBusy] = useState(false)
  const [zoom, setZoom] = useState(15)
  const [bearing, setBearing] = useState(0)
  // 2D (straight down) or 3D (tipped camera, buildings standing up). Remembered on this device.
  const [tilted, setTilted] = useState(() => {
    try {
      return window.localStorage.getItem(TILT_KEY) === '1'
    } catch {
      return false
    }
  })
  const tiltedRef = useRef(tilted)
  tiltedRef.current = tilted
  const [layersOpen, setLayersOpen] = useState(false)
  const layersRef = useClickOutside<HTMLDivElement>(() => setLayersOpen(false))
  const home = user?.pos ?? fallbackCenter
  const lookRef = useRef(look)
  lookRef.current = look

  // the freshest props, for map callbacks that were set up once
  const live = useRef(props)
  live.current = props

  // ───────────── make the map, once ─────────────
  useEffect(() => {
    const el = box.current
    if (!el) return
    let m: MLMap
    try {
      // starts flat and top-down (the 3D button tips the camera later). Attribution is added below as a small control of its own.
      m = new maplibregl.Map({
        container: el,
        zoom: 15,
        center: [live.current.fallbackCenter.lng, live.current.fallbackCenter.lat],
        pitch: 0,
        maxPitch: 0,
        minZoom: MIN_ZOOM,
        maxZoom: MAX_ZOOM,
        style: STYLE,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: false,
      })
    } catch (err) {
      // no WebGL here: use the flat map instead
      console.warn('The map could not start, showing the flat map instead.', err)
      setFailed(true)
      return
    }
    m.touchZoomRotate.disableRotation()
    m.keyboard.disableRotation()
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left')

    // the style is written in code, so it cannot fail to download. A missing tile is not worth giving up the map for.
    let styled = false
    m.on('load', () => {
      setLoaded(true)
      applyView(m, tiltedRef.current, false)
      // the credit line starts open; fold it away so it does not sit over the map (the (i) button still opens it)
      const credit = el.querySelector('.maplibregl-ctrl-attrib')
      credit?.removeAttribute('open')
      credit?.classList.remove('maplibregl-compact-show')
    })
    // The streets and buildings come from OpenFreeMap. If that host never answers, a blank map is no use: show the older flat map.
    let vectorOk = false
    m.on('sourcedata', (e) => {
      if (e.sourceId === 'ofm' && e.isSourceLoaded) vectorOk = true
    })
    const slow = window.setTimeout(() => {
      setLoaded(true)
      if (!vectorOk && (lookRef.current === 'day' || lookRef.current === 'night')) {
        console.warn('The map tiles did not arrive, showing the flat map instead.')
        setFailed(true)
      }
    }, 15000)
    m.on('error', (e) => {
      if (!styled) {
        console.warn('The map failed before it loaded, showing the flat map instead.', e?.error ?? e)
        setFailed(true)
      }
    })
    m.on('style.load', () => {
      styled = true
      installLayers(m)
      setStyleVersion((v) => v + 1)
    })
    // only a real drag by the user lets go of follow mode. Zooming, turning and tilting keep it.
    m.on('dragstart', (e) => {
      if ((e as { originalEvent?: unknown }).originalEvent) live.current.onFollowChange(false)
    })
    let raf = 0
    const camera = () => {
      raf = 0
      setZoom(m.getZoom())
      setBearing(Math.round(m.getBearing()))
    }
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(camera)
    }
    m.on('zoom', queue)
    m.on('rotate', queue)
    // a quiet "loading" hint, only if tiles take a while. The map itself stays interactive and keeps showing what it has.
    let busyTimer = 0
    m.on('dataloading', () => {
      if (!busyTimer) busyTimer = window.setTimeout(() => setBusy(true), 700)
    })
    m.on('idle', () => {
      window.clearTimeout(busyTimer)
      busyTimer = 0
      setBusy(false)
    })
    m.on('click', (e) => {
      const t = e.originalEvent?.target as HTMLElement | undefined
      if (t?.closest?.('[data-map-control]')) return
      live.current.onBackgroundClick?.(e.lngLat.lat, e.lngLat.lng)
    })
    const ro = new ResizeObserver(() => m.resize())
    ro.observe(el)
    // handy for poking at the map from the browser console while developing
    if (import.meta.env.DEV) (window as unknown as { __teMap?: MLMap }).__teMap = m
    setMap(m)
    return () => {
      window.clearTimeout(slow)
      window.clearTimeout(busyTimer)
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
      setMap(null)
      m.remove()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // day or night: the same map, graded and lit differently
  useEffect(() => {
    if (map && styleVersion > 0) applyLook(map, look)
  }, [map, look, styleVersion])

  // Satellite: ask Esri where its imagery really ends around the camera, and tell the map. Re-asked when the camera moves far.
  const satOn = LOOKS[look].base === 'sat'
  useEffect(() => {
    if (!map || styleVersion === 0 || !satOn) return
    let alive = true
    let running = false
    let again = false
    const cache = new Map<string, number>()
    const run = async () => {
      if (running) {
        again = true
        return
      }
      running = true
      do {
        again = false
        const c = map.getCenter()
        const cell = `${Math.round(c.lat * 20)}:${Math.round(c.lng * 20)}` // cells of about 5 km
        let z = cache.get(cell)
        if (z === undefined) {
          const got = await probeSatMaxZoom(c.lat, c.lng)
          if (got !== null) {
            z = got
            cache.set(cell, got)
          }
        }
        if (alive && z !== undefined) {
          setSatMaxZoom(map, z)
          setSatMax(z)
        }
      } while (again && alive)
      running = false
    }
    void run()
    map.on('moveend', run)
    return () => {
      alive = false
      map.off('moveend', run)
    }
  }, [map, styleVersion, satOn])

  // the 2D / 3D button: a real camera move, and the choice is remembered
  const firstView = useRef(true)
  useEffect(() => {
    try {
      window.localStorage.setItem(TILT_KEY, tilted ? '1' : '0')
    } catch {
      /* private mode: the choice lasts until the page is closed */
    }
    if (firstView.current) {
      firstView.current = false
      return // the first view is applied when the map has loaded
    }
    if (map && loaded) applyView(map, tilted, true)
  }, [map, loaded, tilted])

  // tap a building: it lifts and glows, with how many reports are near it. Tap a place: its name and kind.
  useEffect(() => {
    if (!map) return
    let popup: maplibregl.Popup | null = null
    const say = (lngLat: maplibregl.LngLatLike, lines: { text: string; strong?: boolean }[]) => {
      popup?.remove()
      const box = document.createElement('div')
      box.style.cssText = 'font:12.5px/1.35 Inter,system-ui,sans-serif;color:#1f2937;max-width:200px'
      for (const l of lines) {
        const p = document.createElement('div')
        p.textContent = l.text
        if (l.strong) p.style.cssText = 'font-weight:700;font-size:13px'
        box.appendChild(p)
      }
      popup = new maplibregl.Popup({ offset: 14, closeButton: false, maxWidth: '220px' }).setLngLat(lngLat).setDOMContent(box).addTo(map)
    }
    const clear = () => {
      popup?.remove()
      popup = null
      ;(map.getSource('te-pick') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: [] })
    }
    const onClick = (e: maplibregl.MapMouseEvent) => {
      if (!map.getLayer('te-poi')) return
      const poi = map.queryRenderedFeatures(e.point, { layers: ['te-poi'] })[0]
      if (poi) {
        clear()
        const kind = String(poi.properties?.subclass || poi.properties?.class || 'place').replace(/_/g, ' ')
        const name = poi.properties?.['name:latin'] || poi.properties?.name
        say(e.lngLat, [{ text: name ? String(name) : 'Unnamed place', strong: true }, { text: kind.charAt(0).toUpperCase() + kind.slice(1) }, { text: 'From OpenStreetMap' }])
        return
      }
      const b = map.getLayer('te-bldg') ? map.queryRenderedFeatures(e.point, { layers: ['te-bldg'] })[0] : undefined
      if (b) {
        const near = live.current.pins.filter((p) => metresBetween(p, { lat: e.lngLat.lat, lng: e.lngLat.lng }) <= 60).length
        popup?.remove()
        // most buildings have no id in the map data, so the tapped shape itself is drawn again, tinted and outlined
        // (the map data merges the buildings of a tile into one shape, so only the outline under the tap is kept)
        const one = outlineAt(b.geometry, e.lngLat.lng, e.lngLat.lat)
        ;(map.getSource('te-pick') as maplibregl.GeoJSONSource | undefined)?.setData({
          type: 'FeatureCollection',
          // a plain copy, the tapped shape is not safe to hand to the map's worker as it is
          features: one
            ? [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: JSON.parse(JSON.stringify(one)),
                },
              ]
            : [],
        })
        say(e.lngLat, [{ text: 'Building', strong: true }, { text: near ? `${near} report${near === 1 ? '' : 's'} within 60 m` : 'No reports within 60 m' }])
        return
      }
      clear()
    }
    const over = () => (map.getCanvas().style.cursor = 'pointer')
    const out = () => (map.getCanvas().style.cursor = live.current.placing ? 'crosshair' : '')
    map.on('click', onClick)
    map.on('mouseenter', 'te-poi', over)
    map.on('mouseleave', 'te-poi', out)
    map.on('mouseenter', 'te-bldg', over)
    map.on('mouseleave', 'te-bldg', out)
    return () => {
      map.off('click', onClick)
      map.off('mouseenter', 'te-poi', over)
      map.off('mouseleave', 'te-poi', out)
      map.off('mouseenter', 'te-bldg', over)
      map.off('mouseleave', 'te-bldg', out)
      popup?.remove()
    }
  }, [map])

  // ───────────── our own layers: zones, your trail, rings ─────────────
  useEffect(() => {
    if (!map) return
    const set = (id: string, data: GeoJSON.FeatureCollection) => (map.getSource(id) as GeoJSONSource | undefined)?.setData(data)
    set('te-zones', {
      type: 'FeatureCollection',
      features: zones.map((z) => ({
        type: 'Feature',
        properties: { hex: z.hex, hl: !!highlightIds?.has(z.id) },
        geometry: { type: 'Polygon', coordinates: [ring(z.lat, z.lng, z.radiusM)] },
      })),
    })
    set('te-trail', {
      type: 'FeatureCollection',
      features:
        trail.length > 1
          ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trail.map((p) => [p.lng, p.lat]) } }]
          : [],
    })
    const rings: GeoJSON.Feature[] = []
    if (user && alertRadiusM) {
      rings.push({ type: 'Feature', properties: { kind: 'alert' }, geometry: { type: 'Polygon', coordinates: [ring(user.pos.lat, user.pos.lng, alertRadiusM, 72)] } })
    }
    if (user && user.pos.accuracy) {
      rings.push({ type: 'Feature', properties: { kind: 'acc' }, geometry: { type: 'Polygon', coordinates: [ring(user.pos.lat, user.pos.lng, user.pos.accuracy)] } })
    }
    set('te-rings', { type: 'FeatureCollection', features: rings })
  }, [map, styleVersion, zones, trail, user, alertRadiusM, highlightIds])

  // alerting zones pulse
  useEffect(() => {
    if (!map) return
    const setOpacity = (v: unknown) => {
      if (map.getLayer('te-zones-fill')) map.setPaintProperty('te-zones-fill', 'fill-opacity', v as never)
    }
    const base = ['case', ['get', 'hl'], 0.26, 0.13]
    if (!zones.some((z) => highlightIds?.has(z.id))) {
      setOpacity(base)
      return
    }
    let t = 0
    const id = window.setInterval(() => {
      t += 0.3
      setOpacity(['case', ['get', 'hl'], 0.2 + 0.16 * Math.sin(t), 0.13])
    }, 90)
    return () => window.clearInterval(id)
  }, [map, styleVersion, zones, highlightIds])

  // ───────────── the camera ─────────────
  // the user's marker glides between GPS fixes
  const [shown, setShown] = useState<{ lat: number; lng: number } | null>(user ? { lat: user.pos.lat, lng: user.pos.lng } : null)
  const shownRef = useRef(shown)
  useEffect(() => {
    if (!user) {
      shownRef.current = null
      setShown(null)
      return
    }
    const to = { lat: user.pos.lat, lng: user.pos.lng }
    const from = shownRef.current
    if (!from || metresBetween(from, to) > 3000) {
      shownRef.current = to
      setShown(to)
      return
    }
    const t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 750)
      const e = 1 - (1 - k) * (1 - k)
      const p = { lat: from.lat + (to.lat - from.lat) * e, lng: from.lng + (to.lng - from.lng) * e }
      shownRef.current = p
      setShown(p)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [user?.pos.lat, user?.pos.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  // the heading as a running total, so crossing north turns the short way round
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

  // following keeps you in the middle
  useEffect(() => {
    if (!map || !follow || !shown) return
    if (map.isZooming() || map.isRotating()) return
    map.jumpTo({ center: [shown.lng, shown.lat] })
  }, [map, follow, shown])
  // coming back to follow mode, or the way you travel changing: glide to the right place and zoom
  useEffect(() => {
    if (!map || !follow) return
    map.easeTo({ center: [home.lng, home.lat], zoom: Math.min(MAX_FOLLOW_ZOOM, Math.max(MIN_FOLLOW_ZOOM, suggestedZoom)), duration: 650 })
  }, [map, follow, suggestedZoom]) // eslint-disable-line react-hooks/exhaustive-deps
  // nothing to follow: sit on the area being shown
  useEffect(() => {
    if (!map || user) return
    map.easeTo({ center: [fallbackCenter.lng, fallbackCenter.lat], duration: 500 })
  }, [map, user, fallbackCenter.lat, fallbackCenter.lng])
  // look at a spot, with the pin a little above centre so a card can sit below it
  useEffect(() => {
    if (!map || !focus) return
    const h = box.current?.clientHeight ?? 400
    map.easeTo({ center: [focus.lng, focus.lat], zoom: Math.max(map.getZoom(), 16), offset: [0, -h * 0.14], duration: 700 })
  }, [focus?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (map) map.getCanvas().style.cursor = placing ? 'crosshair' : ''
  }, [map, placing])

  // ───────────── pins, grouped into numbered clusters when far out ─────────────
  const [items, setItems] = useState<Item[]>([])
  const recluster = useCallback(() => {
    const m = map
    if (!m) return
    const w = m.getContainer().clientWidth
    const h = m.getContainer().clientHeight
    const z = m.getZoom()
    const visible = pins
      .map((pin) => ({ pin, ...m.project([pin.lng, pin.lat]) }))
      .filter((p) => p.x > -60 && p.y > -80 && p.x < w + 60 && p.y < h + 60)
    if (noCluster || z >= CLUSTER_UNTIL_ZOOM) {
      setItems(visible.map((v): Item => ({ kind: 'pin', key: v.pin.id, pin: v.pin, lng: v.pin.lng, lat: v.pin.lat })))
      return
    }
    const groups: { x: number; y: number; members: typeof visible }[] = []
    for (const v of visible) {
      const g = v.pin.id === selectedId ? undefined : groups.find((c) => Math.hypot(c.x - v.x, c.y - v.y) < CLUSTER_PX)
      if (g) {
        g.members.push(v)
        g.x = g.members.reduce((s, q) => s + q.x, 0) / g.members.length
        g.y = g.members.reduce((s, q) => s + q.y, 0) / g.members.length
      } else groups.push({ x: v.x, y: v.y, members: [v] })
    }
    setItems(
      groups.map((g): Item => {
        if (g.members.length === 1) {
          const p = g.members[0].pin
          return { kind: 'pin', key: p.id, pin: p, lng: p.lng, lat: p.lat }
        }
        const c = m.unproject([g.x, g.y])
        return { kind: 'cluster', key: `c-${g.members[0].pin.id}-${g.members.length}`, n: g.members.length, lng: c.lng, lat: c.lat }
      }),
    )
  }, [map, pins, noCluster, selectedId])
  useEffect(() => {
    recluster()
  }, [recluster, loaded])
  useEffect(() => {
    if (!map) return
    map.on('moveend', recluster)
    return () => {
      map.off('moveend', recluster)
    }
  }, [map, recluster])

  const pinEntries = useMemo<Entry[]>(
    () =>
      items.map((it) => ({
        key: it.key,
        lng: it.lng,
        lat: it.lat,
        anchor: it.kind === 'pin' ? 'bottom' : 'center',
        z: it.kind === 'pin' ? (it.pin.id === selectedId ? 30 : highlightIds?.has(it.pin.id) ? 20 : 10) : 12,
      })),
    [items, selectedId, highlightIds],
  )
  const pinEls = useMarkers(map, pinEntries)

  // zone labels. Warnings that overlap get their labels stacked, not piled on one spot.
  const labelEntries = useMemo<Entry[]>(() => {
    const placed: { lat: number; lng: number; dy: number }[] = []
    return zones.map((z) => {
      let dy = -8
      for (let i = 0; i < 8 && placed.some((q) => metresBetween(q, z) < 140 && Math.abs(q.dy - dy) < 22); i++) dy += 22
      placed.push({ lat: z.lat, lng: z.lng, dy })
      return { key: `z-${z.id}`, lng: z.lng, lat: z.lat, anchor: 'center', dy, z: 5 }
    })
  }, [zones])
  const labelEls = useMarkers(map, labelEntries)

  const youEntries = useMemo<Entry[]>(() => (user && shown ? [{ key: 'you', lng: shown.lng, lat: shown.lat, anchor: 'center', z: 40 }] : []), [user, shown])
  const youEls = useMarkers(map, youEntries)

  // ───────────── the rest ─────────────
  const awayM = map ? metresBetween(map.getCenter(), home) : 0
  const driving = user?.mode === 'driving'
  const walking = user?.mode === 'walking'
  const you = youEls.get('you')
  const turn = (hdg ?? 0) - bearing

  if (failed) return <LiveMap {...props} />

  return (
    <div className={cn('relative h-full w-full overflow-hidden bg-canvas', className)} role="application" aria-label="Live map of your surroundings">
      {/* MapLibre's own CSS makes its container `position: relative`, so it is sized with height, not inset */}
      <div ref={box} className="h-full w-full" />

      {/* issue pins and clusters */}
      {items.map((it) => {
        const el = pinEls.get(it.key)
        if (!el) return null
        if (it.kind === 'cluster') {
          return createPortal(
            <button
              data-map-control
              type="button"
              onClick={() => {
                onFollowChange(false)
                map?.easeTo({ center: [it.lng, it.lat], zoom: Math.min(MAX_ZOOM, (map?.getZoom() ?? 15) + 2), duration: 500 })
              }}
              className="flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-white bg-civic text-[14px] font-bold text-civic-on shadow-[0_4px_12px_rgba(15,23,42,0.35)] transition-transform duration-200 hover:scale-[1.08] focus:outline-none motion-reduce:transform-none"
              aria-label={`${it.n} issues here. Tap to zoom in.`}
            >
              {it.n}
            </button>,
            el,
            it.key,
          )
        }
        const on = selectedId === it.pin.id
        const hl = !!highlightIds?.has(it.pin.id)
        const hex = it.pin.hex ?? TONE_HEX[it.pin.tone]
        const Icon = ICONS[it.pin.icon ?? 'other']
        return createPortal(
          <button
            data-map-control
            type="button"
            onClick={() => onSelectPin?.(it.pin.id)}
            className={cn(
              'group/pin relative block origin-bottom transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] focus:outline-none hover:-translate-y-1 hover:scale-110 active:scale-95',
              on && 'fx-pin-selected',
            )}
            aria-label={hl ? `Alert: ${it.pin.label}` : it.pin.label}
          >
            {on && (
              <span aria-hidden className="pointer-events-none absolute -bottom-1 left-1/2 h-3 w-9 -translate-x-1/2">
                <span className="block h-full w-full animate-ring-out rounded-[50%] border-2" style={{ borderColor: hex }} />
              </span>
            )}
            {hl && (
              <>
                <span aria-hidden className="absolute left-1/2 top-0 h-[30px] w-[30px] -translate-x-1/2 animate-ping rounded-full opacity-60" style={{ background: hex }} />
                <span aria-hidden className="absolute left-1/2 top-[-3px] h-9 w-9 -translate-x-1/2 rounded-full border-2" style={{ borderColor: hex }} />
              </>
            )}
            <Pin hex={hex} Icon={Icon} big={on} severity={it.pin.severity} />
          </button>,
          el,
          it.key,
        )
      })}

      {/* zone labels */}
      {zones.map((z) => {
        const el = labelEls.get(`z-${z.id}`)
        return el
          ? createPortal(
              <span className="pointer-events-none flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-[0_2px_8px_rgba(15,23,42,0.22)]">
                <span className="h-2 w-2 rounded-full" style={{ background: z.hex }} />
                {z.label}
              </span>,
              el,
              `z-${z.id}`,
            )
          : null
      })}

      {/* you: a blue dot when still, a dot with a heading beam on foot, a car turned to face the road when driving */}
      {user &&
        you &&
        createPortal(
          <div className="pointer-events-none relative h-0 w-0" aria-label={driving ? 'You, driving' : walking ? 'You, walking' : 'You'}>
            {(driving || walking) && hdg !== null && (
              <svg
                className="absolute -left-[17px] -top-[17px] overflow-visible"
                width={34}
                height={34}
                viewBox="-17 -17 34 34"
                style={{ transform: `rotate(${turn}deg)`, transition: 'transform 450ms ease-out' }}
              >
                <defs>
                  <linearGradient id="beam3d" x1="0" y1="0" x2="0" y2="-1">
                    <stop offset="0" stopColor={BLUE} stopOpacity="0.4" />
                    <stop offset="1" stopColor={BLUE} stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d="M0 0 L-17 -46 A 49 49 0 0 1 17 -46 Z" fill="url(#beam3d)" />
              </svg>
            )}
            {driving ? (
              <span
                className="absolute -left-[19px] -top-[19px] flex h-[38px] w-[38px] items-center justify-center rounded-full border-[3px] border-white shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
                style={{ background: BLUE }}
              >
                <svg width={22} height={22} viewBox="0 0 24 24" style={{ transform: `rotate(${turn}deg)`, transition: 'transform 450ms ease-out' }} aria-hidden>
                  <rect x="6" y="2.5" width="12" height="19" rx="4.5" fill="#fff" />
                  <path d="M7.9 8.2c1.4-.8 6.8-.8 8.2 0l-.9 3.1H8.8z" fill={BLUE} />
                  <path d="M8.6 16.6h6.8l.5 2.2c-2.4.8-5.4.8-7.8 0z" fill={BLUE} />
                  <rect x="4.6" y="7" width="1.7" height="3" rx=".8" fill="#fff" />
                  <rect x="17.7" y="7" width="1.7" height="3" rx=".8" fill="#fff" />
                </svg>
              </span>
            ) : (
              <>
                <span className="absolute -left-[10px] -top-[10px] h-5 w-5 animate-ping rounded-full opacity-40" style={{ background: BLUE }} />
                <span className="absolute -left-[10px] -top-[10px] h-5 w-5 rounded-full border-[3px] border-white shadow-[0_1px_5px_rgba(0,0,0,0.45)]" style={{ background: BLUE }} />
                {walking && (
                  <span
                    className="absolute -left-[13px] -top-[40px] flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 border-white text-white shadow-[0_2px_6px_rgba(0,0,0,0.4)]"
                    style={{ background: BLUE }}
                  >
                    <Footprints className="h-3.5 w-3.5" strokeWidth={2.3} />
                  </span>
                )}
              </>
            )}
          </div>,
          you,
          'you',
        )}

      {/* the obvious way home after panning away */}
      {!follow && !placing && (
        <MapPill
          onClick={() => onFollowChange(true)}
          className="absolute left-1/2 top-[var(--map-top,12px)] z-50 max-w-[calc(100%-9rem)] -translate-x-1/2 text-civic md:max-w-[calc(100%-22rem)] lg:bottom-9 lg:top-auto lg:max-w-[min(32rem,calc(100%-30rem))]"
        >
          <LocateFixed className="h-4 w-4 shrink-0" />
          <span className="truncate">
            Back to {homeLabel}
            {awayM > 40 ? <span className="font-medium text-ink-faint"> · {formatDistance(awayM / 1000)} away</span> : null}
          </span>
        </MapPill>
      )}

      {/* the map's controls: 2D / 3D, map style, zoom, and north when the map has been turned */}
      <div className="absolute right-3 top-[var(--map-top,12px)] z-50 flex flex-col items-center gap-2.5 lg:right-4">
        <MapFabStack>
          <MapFabStackButton onClick={() => map?.zoomIn({ duration: 250 })} disabled={zoom >= MAX_ZOOM - 0.05} aria-label="Zoom in">
            <Plus className="h-[19px] w-[19px]" strokeWidth={2.2} />
          </MapFabStackButton>
          <span aria-hidden className="h-px w-6 bg-line" />
          <MapFabStackButton onClick={() => map?.zoomOut({ duration: 250 })} disabled={zoom <= MIN_ZOOM + 0.05} aria-label="Zoom out">
            <Minus className="h-[19px] w-[19px]" strokeWidth={2.2} />
          </MapFabStackButton>
        </MapFabStack>
        <MapFab
          onClick={() => setTilted((v) => !v)}
          aria-pressed={tilted}
          aria-label={tilted ? 'Switch to the flat 2D view' : 'Switch to the tilted 3D view'}
          title={tilted ? 'Back to flat 2D' : 'Tilt to 3D'}
          active={tilted}
          className="text-[13px] font-bold tracking-tight"
        >
          <span key={tilted ? '2D' : '3D'} className="fx-flip inline-block">
            {tilted ? '2D' : '3D'}
          </span>
        </MapFab>
        <div ref={layersRef} className="relative">
          <MapFab onClick={() => setLayersOpen((v) => !v)} aria-expanded={layersOpen} aria-label="Map style" title="Map style" active={layersOpen}>
            <Layers className="h-[19px] w-[19px]" />
          </MapFab>
          {layersOpen && (
            <div data-map-control className="absolute right-0 top-14 z-50 w-[280px] origin-top-right animate-[fx-pop-in_0.28s_cubic-bezier(0.2,0.8,0.2,1)_both] rounded-2xl border border-line bg-paper/95 p-1.5 shadow-float backdrop-blur-xl">
              {MAP_STYLES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => {
                    setStylePref(s.value)
                    setLayersOpen(false)
                  }}
                  className="group/sw flex w-full items-center gap-3 rounded-xl p-2 text-left transition duration-200 hover:translate-x-0.5 hover:bg-civic/10"
                >
                  <span className="h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-line transition duration-300 group-hover/sw:scale-110 group-hover/sw:shadow-lg">
                    <MapStyleSwatch look={s.value} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink">{s.label}</span>
                    <span className="line-clamp-2 text-[11.5px] leading-snug text-ink-faint">{s.desc}</span>
                  </span>
                  {stylePref === s.value && <Check className="h-4 w-4 shrink-0 text-civic" />}
                </button>
              ))}
            </div>
          )}
        </div>
        {bearing !== 0 && (
          <MapFab onClick={() => map?.easeTo({ bearing: 0, duration: 500 })} aria-label="Face north" title="Face north">
            <Compass className="h-5 w-5" style={{ transform: `rotate(${-bearing}deg)` }} />
          </MapFab>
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
          if (follow) map?.easeTo({ center: [home.lng, home.lat], zoom: Math.min(MAX_FOLLOW_ZOOM, Math.max(MIN_FOLLOW_ZOOM, suggestedZoom)), duration: 500 })
          else onFollowChange(true)
        }}
        active={follow && !!user}
        className="absolute bottom-9 right-3 z-50"
        aria-label={!user && onLocateRequest ? 'Show my location' : follow ? `Centre on ${homeLabel}` : `Back to ${homeLabel}`}
        title={!user && onLocateRequest ? 'Show my location' : follow ? `Centre on ${homeLabel}` : `Back to ${homeLabel}`}
      >
        <LocateFixed className="h-5 w-5" />
      </MapFab>

      {/* quiet status chips: still loading, or closer than the real photos go */}
      <div className="pointer-events-none absolute inset-x-3 bottom-16 z-40 flex flex-col items-center gap-2 lg:bottom-[5.5rem]" aria-live="polite">
        {!loaded && <Chip>Loading the map…</Chip>}
        {loaded && busy && <Chip spin>{satOn ? 'Loading imagery…' : 'Loading map…'}</Chip>}
        {loaded && satOn && zoom > satMax + 0.6 && <Chip>Closer than the sharpest imagery here. Zoom out for a clearer view.</Chip>}
      </div>
    </div>
  )
}

function Chip({ children, spin }: { children: React.ReactNode; spin?: boolean }) {
  return (
    <p className="flex w-fit max-w-full items-center gap-2 rounded-full border border-white/10 bg-[#08120E]/85 px-3.5 py-1.5 text-center text-[12px] font-medium text-slate-100 shadow-fab backdrop-blur-md">
      {spin && <span aria-hidden className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
      {children}
    </p>
  )
}

// ───────────── the map's colours ─────────────

/** Every colour the map uses. A look is one of these, so day and night differ only in colour, never in layout. */
interface Palette {
  land: string
  park: string
  wood: string
  water: string
  residential: string
  commercial: string
  industrial: string
  campus: string
  hospital: string
  sport: string
  /** flat building footprints. Opacity 0 hides them (satellite and terrain already show the real roofs). */
  building: string
  buildingEdge: string
  buildingOpacity: number
  /** the building you tapped */
  picked: string
  path: string
  rail: string
  roadMinor: string
  roadMinorCase: string
  roadTertiary: string
  roadTertiaryCase: string
  roadSecondary: string
  roadSecondaryCase: string
  roadPrimary: string
  roadPrimaryCase: string
  roadHighway: string
  roadHighwayCase: string
  roadText: string
  roadHalo: string
  placeText: string
  placeSubText: string
  waterText: string
  poiText: string
  poiHalo: string
  poiStroke: string
  /** the sky seen above the horizon when the camera is tipped */
  sky: Record<string, string | number>
  hills: boolean
}

const DAY: Palette = {
  land: '#f3f1ec',
  park: '#d3e9c8',
  wood: '#c6e0b9',
  water: '#a9d1f0',
  residential: '#efece5',
  commercial: '#eee6e2',
  industrial: '#e9e6e0',
  campus: '#ebe7f1',
  hospital: '#f5dfdd',
  sport: '#cfe6c5',
  building: '#ebe7de',
  buildingEdge: '#cdc6b6',
  buildingOpacity: 0.97,
  picked: '#2f6fe4',
  path: '#b9b2a2',
  rail: '#b0aca3',
  roadMinor: '#ffffff',
  roadMinorCase: '#cfc8b9',
  roadTertiary: '#ffffff',
  roadTertiaryCase: '#c2bba9',
  roadSecondary: '#fde9a6',
  roadSecondaryCase: '#dcc27a',
  roadPrimary: '#fddf8c',
  roadPrimaryCase: '#e2b548',
  roadHighway: '#f8b657',
  roadHighwayCase: '#dc8c2a',
  roadText: '#5a5e66',
  roadHalo: '#ffffff',
  placeText: '#2a2e36',
  placeSubText: '#7b7f87',
  waterText: '#4a7fb0',
  poiText: '#2f3541',
  poiHalo: '#ffffff',
  poiStroke: '#ffffff',
  sky: { 'sky-color': '#9cc5f5', 'horizon-color': '#eef3fa', 'fog-color': '#f3f1ec', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.2 },
  hills: false,
}

const NIGHT: Palette = {
  land: '#141821',
  park: '#1a2a25',
  wood: '#18271f',
  water: '#112a40',
  residential: '#1b2030',
  commercial: '#1f2130',
  industrial: '#1c1e29',
  campus: '#1f1f30',
  hospital: '#2a2028',
  sport: '#1b2d27',
  building: '#232b3a',
  buildingEdge: '#2d364a',
  buildingOpacity: 0.97,
  picked: '#5a95ff',
  path: '#4a5368',
  rail: '#3d4558',
  roadMinor: '#566078',
  roadMinorCase: '#10131a',
  roadTertiary: '#687490',
  roadTertiaryCase: '#10131a',
  roadSecondary: '#8390ac',
  roadSecondaryCase: '#10131a',
  roadPrimary: '#a4afc8',
  roadPrimaryCase: '#10131a',
  roadHighway: '#e2b266',
  roadHighwayCase: '#10131a',
  roadText: '#a9b3c6',
  roadHalo: '#10131a',
  placeText: '#dce2ee',
  placeSubText: '#8e99ad',
  waterText: '#6f93b8',
  poiText: '#c9d1e0',
  poiHalo: '#10131a',
  poiStroke: '#10131a',
  sky: { 'sky-color': '#060914', 'horizon-color': '#1d2547', 'fog-color': '#10131a', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.3 },
  hills: false,
}

/**
 * On satellite and terrain the picture is the base map. No building shapes are drawn over it (opacity 0, they stay in the map
 * only so a tap can find them); the names are ours, white with a dark edge so they read on any photo.
 */
const SAT: Palette = {
  ...DAY,
  water: '#0b1a2e',
  building: '#ffffff',
  buildingEdge: 'rgba(255,255,255,0)',
  buildingOpacity: 0,
  sky: { ...DAY.sky, 'sky-color': '#7fb0f0' },
  picked: '#4d8dff',
  roadText: '#ffffff',
  roadHalo: 'rgba(8,14,28,0.85)',
  placeText: '#ffffff',
  placeSubText: '#e6ecf8',
  waterText: '#bcdcff',
  poiText: '#ffffff',
  poiHalo: 'rgba(8,14,28,0.85)',
  poiStroke: '#ffffff',
}
const TOPO: Palette = {
  ...DAY,
  buildingEdge: 'rgba(120,86,50,0)',
  buildingOpacity: 0,
  hills: true,
}

interface LookSpec {
  /** which base map is drawn: our own vector map, or one of the picture bases */
  base: 'vector' | 'sat' | 'topo'
  pal: Palette
}

const LOOKS: Record<MapLook, LookSpec> = {
  day: { base: 'vector', pal: DAY },
  night: { base: 'vector', pal: NIGHT },
  satellite: { base: 'sat', pal: SAT },
  topo: { base: 'topo', pal: TOPO },
}

/** Which layer paints which colour, so a look can be applied (and re-applied) by id. Filled in by installLayers. */
interface Binding {
  id: string
  prop: string
  value: (p: Palette) => unknown
}
const BINDINGS: Binding[] = []

// ───────────── map layers that live inside the map's style ─────────────

type Ring = number[][]

function inRing(ring: Ring, x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/**
 * The single building outline under a point. The map data merges many buildings into one multi-part shape,
 * so this picks the part that holds the point (or the closest part within about 25 m).
 */
function outlineAt(geometry: GeoJSON.Geometry, lng: number, lat: number): GeoJSON.Polygon | null {
  const polys: Ring[][] =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
  let best: Ring[] | null = null
  let bestD = 0.00025 * 0.00025
  for (const poly of polys) {
    if (inRing(poly[0], lng, lat) && !poly.slice(1).some((h) => inRing(h, lng, lat))) return { type: 'Polygon', coordinates: poly }
    for (const [x, y] of poly[0]) {
      const d = (x - lng) * (x - lng) + (y - lat) * (y - lat)
      if (d < bestD) {
        bestD = d
        best = poly
      }
    }
  }
  return best ? { type: 'Polygon', coordinates: best } : null
}

/** [zoom, width] pairs as a smooth, slightly exponential width curve */
const widthAt = (stops: [number, number][], extra = 0): unknown => [
  'interpolate',
  ['exponential', 1.4],
  ['zoom'],
  ...stops.flatMap(([z, w]) => [z, w + (z < 13 ? extra * 0.35 : extra)]),
]

/** Adds the base map and the layers the app draws itself, on top. Safe to call on every style load. */
function installLayers(map: MLMap) {
  BINDINGS.length = 0
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
  for (const id of ['te-zones', 'te-trail', 'te-rings', 'te-pick']) {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: empty })
  }

  /** adds a layer once, painted with the day colours, and remembers how to repaint it for another look */
  const add = (spec: object, themed: Record<string, (p: Palette) => unknown> = {}) => {
    const s = spec as { id: string; paint?: Record<string, unknown> }
    for (const [prop, value] of Object.entries(themed)) BINDINGS.push({ id: s.id, prop, value })
    if (map.getLayer(s.id)) return
    const paint = { ...(s.paint ?? {}) }
    for (const [prop, value] of Object.entries(themed)) paint[prop] = value(DAY)
    map.addLayer({ ...s, paint } as unknown as maplibregl.LayerSpecification)
  }
  const base = (spec: Record<string, unknown>, themed: Record<string, (p: Palette) => unknown>) =>
    add({ source: 'ofm', ...spec, id: `te-base-${spec.id}` }, themed)
  const classes = (list: string[]) => ['in', ['get', 'class'], ['literal', list]]

  // ── the ground ──
  add({ id: 'te-base-bg', type: 'background' }, { 'background-color': (p) => p.land })
  base(
    {
      id: 'landcover',
      type: 'fill',
      'source-layer': 'landcover',
      filter: classes(['grass', 'wood', 'wetland']),
    },
    { 'fill-color': (p) => ['match', ['get', 'class'], 'wood', p.wood, p.park] },
  )
  base({ id: 'park', type: 'fill', 'source-layer': 'park' }, { 'fill-color': (p) => p.park })
  base(
    {
      id: 'landuse',
      type: 'fill',
      'source-layer': 'landuse',
      filter: classes(['residential', 'commercial', 'retail', 'industrial', 'hospital', 'school', 'college', 'university', 'kindergarten', 'pitch', 'stadium', 'playground', 'cemetery']),
    },
    {
      'fill-color': (p) => [
        'match',
        ['get', 'class'],
        ['commercial', 'retail'],
        p.commercial,
        'industrial',
        p.industrial,
        'hospital',
        p.hospital,
        ['school', 'college', 'university', 'kindergarten'],
        p.campus,
        ['pitch', 'stadium', 'playground', 'cemetery'],
        p.sport,
        p.residential,
      ],
    },
  )
  base({ id: 'water', type: 'fill', 'source-layer': 'water' }, { 'fill-color': (p) => p.water })
  base(
    {
      id: 'waterway',
      type: 'line',
      'source-layer': 'waterway',
      layout: { 'line-cap': 'round' },
      paint: { 'line-width': widthAt([[10, 0.5], [14, 1.5], [18, 5]]) },
    },
    { 'line-color': (p) => p.water },
  )

  // ── roads: from small to large, each with its outline, so the bigger road is always on top ──
  const road = (
    id: string,
    list: string[],
    minzoom: number,
    stops: [number, number][],
    fillKey: keyof Palette,
    caseKey: keyof Palette,
    outline = 1.8,
  ) => {
    const common = { type: 'line', 'source-layer': 'transportation', minzoom, filter: classes(list), layout: { 'line-cap': 'round', 'line-join': 'round' } }
    base({ ...common, id: `${id}-case`, paint: { 'line-width': widthAt(stops, outline) } }, { 'line-color': (p) => p[caseKey] })
    base({ ...common, id, paint: { 'line-width': widthAt(stops) } }, { 'line-color': (p) => p[fillKey] })
  }
  base(
    {
      id: 'path',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: classes(['path']),
      layout: { 'line-cap': 'round' },
      paint: { 'line-width': widthAt([[15, 0.7], [18, 2]]), 'line-dasharray': [2, 1.5] },
    },
    { 'line-color': (p) => p.path },
  )
  base(
    {
      id: 'rail',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: classes(['rail', 'transit']),
      paint: { 'line-width': widthAt([[11, 0.6], [16, 1.6]]), 'line-dasharray': [4, 3] },
    },
    { 'line-color': (p) => p.rail },
  )
  road('road-service', ['service', 'track'], 15, [[15, 1.2], [17, 3.5], [19, 9]], 'roadMinor', 'roadMinorCase', 1.4)
  road('road-minor', ['minor'], 13, [[13, 1], [15, 3.4], [17, 8], [19, 18]], 'roadMinor', 'roadMinorCase')
  road('road-tertiary', ['tertiary'], 11, [[11, 0.8], [13, 2], [15, 4.6], [17, 10], [19, 22]], 'roadTertiary', 'roadTertiaryCase')
  road('road-secondary', ['secondary'], 9, [[9, 0.7], [12, 2], [14, 4.2], [16, 8.5], [18, 17], [19, 26]], 'roadSecondary', 'roadSecondaryCase')
  road('road-primary', ['primary'], 7, [[7, 0.6], [11, 1.8], [14, 5], [16, 10], [18, 20], [19, 30]], 'roadPrimary', 'roadPrimaryCase')
  road('road-highway', ['trunk', 'motorway'], 5, [[5, 0.6], [10, 1.8], [14, 5.6], [16, 11], [18, 22], [19, 32]], 'roadHighway', 'roadHighwayCase', 2)

  // ── buildings: flat footprints, drawn on the street-map looks only (satellite already shows the real roofs) ──
  add(
    {
      id: 'te-bldg',
      type: 'fill',
      source: 'ofm',
      'source-layer': 'building',
      minzoom: 13.5,
    },
    { 'fill-color': (p) => p.building, 'fill-opacity': (p) => p.buildingOpacity },
  )
  add(
    {
      id: 'te-bldg-edge',
      type: 'line',
      source: 'ofm',
      'source-layer': 'building',
      minzoom: 15,
      paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.4, 18, 1], 'line-opacity': 0.9 },
    },
    { 'line-color': (p) => p.buildingEdge },
  )
  // the building that was tapped: a blue tint and outline, flat on the map
  add({ id: 'te-bldg-hi', type: 'fill', source: 'te-pick', paint: { 'fill-opacity': 0.3 } }, { 'fill-color': (p) => p.picked })
  add({ id: 'te-bldg-hi-line', type: 'line', source: 'te-pick', paint: { 'line-width': 2.5, 'line-opacity': 0.95 } }, { 'line-color': (p) => p.picked })

  // ── the app's own layers: warning zones, how far alerts reach, where you have been ──
  add({
    id: 'te-rings-fill',
    type: 'fill',
    source: 'te-rings',
    paint: { 'fill-color': BLUE, 'fill-opacity': ['case', ['==', ['get', 'kind'], 'acc'], 0.13, 0.04] },
  })
  add({ id: 'te-rings-line', type: 'line', source: 'te-rings', paint: { 'line-color': BLUE, 'line-opacity': 0.4, 'line-width': 1.2 } })
  add({
    id: 'te-zones-fill',
    type: 'fill',
    source: 'te-zones',
    paint: { 'fill-color': ['get', 'hex'], 'fill-opacity': ['case', ['get', 'hl'], 0.26, 0.13] },
  })
  add({
    id: 'te-zones-line',
    type: 'line',
    source: 'te-zones',
    paint: {
      'line-color': ['get', 'hex'],
      'line-opacity': ['case', ['get', 'hl'], 0.95, 0.6],
      'line-width': ['case', ['get', 'hl'], 2.75, 1.5],
    },
  })
  add({
    id: 'te-trail-casing',
    type: 'line',
    source: 'te-trail',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.9 },
  })
  add({
    id: 'te-trail-line',
    type: 'line',
    source: 'te-trail',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': BLUE, 'line-width': 5, 'line-opacity': 0.95 },
  })

  // ── names, quiet and on top ──
  const NAME = ['coalesce', ['get', 'name:latin'], ['get', 'name']]
  base(
    {
      id: 'water-label',
      type: 'symbol',
      'source-layer': 'water_name',
      minzoom: 10,
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Italic'], 'text-size': 12, 'text-max-width': 8 },
      paint: { 'text-halo-width': 1.2 },
    },
    { 'text-color': (p) => p.waterText, 'text-halo-color': (p) => p.water },
  )
  base(
    {
      id: 'road-label',
      type: 'symbol',
      'source-layer': 'transportation_name',
      minzoom: 14,
      filter: classes(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']),
      layout: {
        'symbol-placement': 'line',
        'text-field': NAME,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 18, 13],
        'text-letter-spacing': 0.02,
        'text-max-angle': 30,
      },
      paint: { 'text-halo-width': 1.6 },
    },
    { 'text-color': (p) => p.roadText, 'text-halo-color': (p) => p.roadHalo },
  )
  base(
    {
      id: 'place-sub',
      type: 'symbol',
      'source-layer': 'place',
      minzoom: 13,
      filter: classes(['suburb', 'neighbourhood', 'quarter']),
      layout: {
        'text-field': NAME,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10.5, 17, 13],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.1,
        'text-max-width': 7,
      },
      paint: { 'text-halo-width': 1.6 },
    },
    { 'text-color': (p) => p.placeSubText, 'text-halo-color': (p) => p.roadHalo },
  )
  base(
    {
      id: 'place',
      type: 'symbol',
      'source-layer': 'place',
      filter: classes(['city', 'town', 'village', 'hamlet']),
      layout: {
        'text-field': NAME,
        'text-font': ['Noto Sans Bold'],
        'text-size': [
          'interpolate',
          ['linear'],
          ['zoom'],
          5,
          ['match', ['get', 'class'], 'city', 12, 10.5],
          14,
          ['match', ['get', 'class'], 'city', 20, 'town', 17, 14],
        ],
        'text-max-width': 8,
      },
      paint: { 'text-halo-width': 1.8 },
    },
    { 'text-color': (p) => p.placeText, 'text-halo-color': (p) => p.roadHalo },
  )

  // ── shops, food, health, schools, worship: small quiet dots you can tap, so reports stay the loudest thing ──
  add(
    {
      id: 'te-poi',
      type: 'circle',
      source: 'ofm',
      'source-layer': 'poi',
      minzoom: 15,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 3, 18, 6],
        'circle-opacity': 0.92,
        'circle-color': [
          'match',
          ['get', 'class'],
          ['restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'ice_cream', 'bakery', 'food_court'],
          '#f97316',
          ['shop', 'grocery', 'clothing_store', 'convenience', 'supermarket', 'jewelry', 'butcher', 'kiosk', 'market', 'marketplace'],
          '#2563eb',
          ['hospital', 'pharmacy', 'doctors', 'clinic', 'dentist', 'veterinary'],
          '#dc2626',
          ['school', 'college', 'kindergarten', 'library', 'university'],
          '#7c3aed',
          ['place_of_worship'],
          '#0d9488',
          '#64748b',
        ],
        'circle-stroke-width': 1.5,
      },
    },
    { 'circle-stroke-color': (p) => p.poiStroke },
  )
  // landmarks (hospitals, schools, worship, police, stations, parks) are named from further out
  add(
    {
      id: 'te-poi-label-major',
      type: 'symbol',
      source: 'ofm',
      'source-layer': 'poi',
      minzoom: 14.5,
      filter: classes(['hospital', 'clinic', 'school', 'college', 'university', 'place_of_worship', 'police', 'fire_station', 'bus', 'railway', 'library', 'stadium', 'government', 'townhall', 'park']),
      layout: {
        'text-field': NAME,
        'text-font': ['Noto Sans Bold'],
        'text-size': 11.5,
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-optional': true,
        'text-max-width': 8,
      },
      paint: { 'text-halo-width': 1.6 },
    },
    { 'text-color': (p) => p.poiText, 'text-halo-color': (p) => p.poiHalo },
  )
  add(
    {
      id: 'te-poi-label',
      type: 'symbol',
      source: 'ofm',
      'source-layer': 'poi',
      minzoom: 16.5,
      layout: {
        'text-field': NAME,
        'text-font': ['Noto Sans Regular'],
        'text-size': 11,
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-optional': true,
        'text-max-width': 8,
      },
      paint: { 'text-halo-width': 1.4 },
    },
    { 'text-color': (p) => p.poiText, 'text-halo-color': (p) => p.poiHalo },
  )
}

/** the names from our own vector data, drawn over the satellite picture too */
const NAME_LAYERS = new Set(['te-base-water-label', 'te-base-road-label', 'te-base-place-sub', 'te-base-place'])

/** Draws the chosen map look. Safe to call again whenever the look changes. */
function applyLook(map: MLMap, look: MapLook) {
  const L = LOOKS[look]
  const show = (id: string, on: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
  }
  for (const layer of map.getStyle().layers) {
    if (layer.id === 'sat' || layer.id.startsWith('sat-')) show(layer.id, L.base === 'sat')
    // our own street map is hidden when a picture base is chosen, except the names, which stay on satellite
    else if (layer.id.startsWith('te-base-')) show(layer.id, L.base === 'vector' || (L.base === 'sat' && NAME_LAYERS.has(layer.id)))
  }
  show('topo', L.base === 'topo')
  show('hills', L.pal.hills)
  // OpenTopoMap already prints its own place names, so ours would be doubled on it
  for (const id of ['te-poi-label-major', 'te-poi-label']) show(id, L.base !== 'topo')
  for (const b of BINDINGS) {
    if (map.getLayer(b.id)) map.setPaintProperty(b.id, b.prop as never, b.value(L.pal) as never)
  }
  map.setSky(L.pal.sky as never)
}

/**
 * Switches between the straight top-down view and the tipped 3D view with a real camera move. It is only the camera angle:
 * nothing is extruded, and the picture underneath is the same one. The centre and zoom stay where they are.
 */
function applyView(map: MLMap, tilted: boolean, animate: boolean) {
  const duration = animate ? 900 : 0
  if (tilted) {
    map.setMaxPitch(MAX_TILT_PITCH)
    map.dragRotate.enable()
    map.touchPitch.enable()
    map.touchZoomRotate.enableRotation()
    map.keyboard.enableRotation()
    map.easeTo({ pitch: TILT_PITCH, duration, easing: (t) => 1 - Math.pow(1 - t, 3) })
  } else {
    map.easeTo({ pitch: 0, bearing: 0, duration, easing: (t) => 1 - Math.pow(1 - t, 3) })
    const lock = () => {
      map.setMaxPitch(0)
      map.dragRotate.disable()
      map.touchPitch.disable()
      map.touchZoomRotate.disableRotation()
      map.keyboard.disableRotation()
    }
    if (duration) map.once('moveend', lock)
    else lock()
  }
}
