import { lazy, Suspense } from 'react'
import { LiveMap } from '@/components/ui/LiveMap'
import type { MapEngine, MapEngineProps } from './types'

/** The flat engine: a slippy map on OpenStreetMap tiles. Needs no key and no extra library. */
const Tile2D: MapEngine = {
  id: 'tile2d',
  label: 'Flat map',
  capabilities: { tilt: false, rotate: false, terrain3d: false, buildings3d: false, flyover: false },
  // the flat engine has no camera tilt, so `camera` and `mode` are accepted and ignored
  Component: function Tile2DMap({ camera, mode, ...rest }: MapEngineProps) {
    void camera
    void mode
    return <LiveMap {...rest} />
  },
}

/**
 * The main engine: MapLibre GL JS with satellite photos (or a clean street map), and a 2D / 3D camera switch. It is loaded only when the map is first
 * shown, so the rest of the app does not carry its weight. While it loads, and if it ever cannot
 * start (no WebGL), the flat map is shown instead.
 */
const LazyMap3D = lazy(() => import('./Map3D').then((m) => ({ default: m.Map3D })))
const Map3D: MapEngine = {
  id: 'map3d',
  label: '3D map',
  capabilities: { tilt: true, rotate: true, terrain3d: false, buildings3d: false, flyover: false },
  Component: function Map3DEngine(props: MapEngineProps) {
    const { camera, mode, ...rest } = props
    void camera
    void mode
    return (
      <Suspense fallback={<LiveMap {...rest} />}>
        <LazyMap3D {...props} />
      </Suspense>
    )
  },
}

/**
 * Register a new engine here, then set VITE_MAP_ENGINE to its id. `tile2d` forces the flat map.
 */
export const ENGINES: Record<string, MapEngine> = {
  [Tile2D.id]: Tile2D,
  [Map3D.id]: Map3D,
}

export const DEFAULT_ENGINE_ID = Map3D.id

export function pickEngine(id: string | undefined): MapEngine {
  return (id && ENGINES[id]) || ENGINES[DEFAULT_ENGINE_ID]
}
