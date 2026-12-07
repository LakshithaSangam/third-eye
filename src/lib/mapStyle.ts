import { useCallback, useSyncExternalStore } from 'react'

/**
 * Which kind of map the Home screen shows. Picked in Settings, kept on this device.
 *  - auto: day map in the light theme, night map in the dark theme
 *  - the others are fixed whatever the app theme is
 */
export type MapStylePref = 'auto' | 'day' | 'night' | 'satellite' | 'topo'
/** What is actually drawn. 'auto' is turned into 'day' or 'night' from the app theme. */
export type MapLook = Exclude<MapStylePref, 'auto'>

export const MAP_STYLES: { value: MapStylePref; label: string; desc: string }[] = [
  { value: 'auto', label: 'Automatic', desc: 'Day map in the light theme, night map in the dark theme.' },
  { value: 'day', label: 'Day', desc: 'A clean, bright street map with clear roads.' },
  { value: 'night', label: 'Night', desc: 'A calm dark map that is easy on the eyes after sunset.' },
  { value: 'satellite', label: 'Satellite', desc: 'Real aerial photos with road, place and landmark names on top.' },
  { value: 'topo', label: 'Terrain', desc: 'Contour lines and hill shading, for hills and open country.' },
]

/** satellite photos with names on top, until someone picks something else */
const DEFAULT_PREF: MapStylePref = 'satellite'

const KEY = 'thirdeye:maplook'
const EVENT = 'thirdeye:maplook-change'

// used when the browser will not let the page store anything
let memory: MapStylePref | null = null

function read(): MapStylePref {
  if (memory) return memory
  try {
    const v = window.localStorage.getItem(KEY)
    return v === 'auto' || v === 'day' || v === 'night' || v === 'satellite' || v === 'topo' ? v : DEFAULT_PREF
  } catch {
    return DEFAULT_PREF
  }
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

/** The chosen map style, and a setter. Every map on the page updates when it changes. */
export function useMapStylePref(): [MapStylePref, (p: MapStylePref) => void] {
  const pref = useSyncExternalStore(subscribe, read, () => DEFAULT_PREF)
  const set = useCallback((p: MapStylePref) => {
    try {
      window.localStorage.setItem(KEY, p)
    } catch {
      memory = p // private mode, the choice just lasts until the page is closed
    }
    window.dispatchEvent(new Event(EVENT))
  }, [])
  return [pref, set]
}

export function resolveLook(pref: MapStylePref, dark: boolean): MapLook {
  return pref === 'auto' ? (dark ? 'night' : 'day') : pref
}
