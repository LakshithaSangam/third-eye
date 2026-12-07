/**
 * The contract between the Nearby screen and whatever draws the map.
 *
 * The page never talks to a map library. It hands a map engine a small, neutral description of the
 * world (where the user is, what is around them, what is alerting) and reacts to a few callbacks
 * (a marker was tapped, the user panned away). Everything else on the screen, the left panel, the
 * toolbar, the marker card, the alert toasts, is plain HTML layered over the map slot, so it keeps
 * working unchanged when the engine underneath is replaced.
 *
 * To plug in a 3D engine, implement `MapEngineProps` in a component, register it in `./engines.tsx`
 * and set `VITE_MAP_ENGINE` to its id. See `docs/3d-map.md`.
 */
import type { LiveMapProps } from '@/components/ui/LiveMap'

export type { MapPin, MapUser, MapZone, PinTone } from '@/components/ui/LiveMap'

/** How the camera looks at the world. A flat 2D engine ignores everything but `zoom`. */
export interface MapCamera {
  /** the zoom to settle on while following the user */
  zoom?: number
  /** 0 looks straight down, higher tips the camera towards the horizon (navigation view) */
  tiltDeg?: number
  /** 0 keeps north up. A navigation engine can rotate the map to the heading instead. */
  bearingDeg?: number
  /** turn the map with the direction of travel */
  followHeading?: boolean
}

/** The map style a 3D engine may offer on top of the flat one. */
export type MapViewMode = 'flat' | 'terrain' | 'navigation' | 'flyover'

export type MapEngineProps = LiveMapProps & {
  camera?: MapCamera
  mode?: MapViewMode
}

/** What an engine can do, so the page can show or hide controls honestly. */
export interface MapCapabilities {
  tilt: boolean
  rotate: boolean
  terrain3d: boolean
  buildings3d: boolean
  flyover: boolean
}

export interface MapEngine {
  id: string
  label: string
  capabilities: MapCapabilities
  Component: React.ComponentType<MapEngineProps>
}
