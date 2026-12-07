import { pickEngine } from './engines'
import type { MapEngine, MapEngineProps } from './types'

/** The engine chosen at build time. Defaults to the built-in flat map. */
const engine: MapEngine = pickEngine(import.meta.env.VITE_MAP_ENGINE as string | undefined)

export const mapCapabilities = engine.capabilities

/**
 * The one map component the app uses. The Nearby screen renders this and nothing else, so swapping
 * the engine (3D terrain, navigation view, flyover) is a change in `engines.ts`, not in the screen.
 */
export function MapView(props: MapEngineProps) {
  const Engine = engine.Component
  return <Engine {...props} />
}

export type { MapPin, MapUser, MapZone, PinTone, MapCamera, MapViewMode, MapEngineProps } from './types'
