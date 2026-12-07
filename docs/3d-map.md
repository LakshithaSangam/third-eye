# The map engines

The Home screen draws its map through a small engine interface, so the map can change without redesigning
anything around it. Two engines ship:

| id | What it is | Needs |
|---|---|---|
| `map3d` (default) | MapLibre GL JS set up like the official [3D terrain example](https://maplibre.org/maplibre-gl-js/docs/examples/3d-terrain/): OpenStreetMap tiles, Mapterhorn terrain and hillshade, sky, tilted camera | WebGL, no key |
| `tile2d` | Flat slippy map on OpenStreetMap tiles | nothing |

`map3d` shows the flat map while its code loads, and for good if WebGL is missing. Set
`VITE_MAP_ENGINE=tile2d` in `.env` to force the flat map.

## How it is split

```
src/components/map/
  types.ts      the contract: MapEngineProps, MapCamera, MapViewMode, MapCapabilities
  engines.tsx   the registry. 'tile2d' is the flat map, 'map3d' loads Map3D.tsx on demand
  Map3D.tsx     the MapLibre engine
  MapView.tsx   the one component the app renders. It picks the engine from VITE_MAP_ENGINE
src/components/ui/LiveMap.tsx   the flat engine, and the pin / cluster artwork both engines share
src/pages/Nearby.tsx            renders <MapView/> and never imports a map library
```

Everything around the map is plain HTML: the toolbar, the feed, the alerts bar, the marker card, the
"you are not on the map" card, the alert toasts. None of it knows what draws the map.

## The 3D engine

`Map3D.tsx` is built on the official [3D terrain example](https://maplibre.org/maplibre-gl-js/docs/examples/3d-terrain/):
the same style (OpenStreetMap raster, two Mapterhorn `raster-dem` sources, the `hills` hillshade layer,
terrain exaggeration 1, `sky`), the same options (zoom 12, pitch 70, max zoom 18, max pitch 85) and the same
two controls (`NavigationControl`, then `TerrainControl`). There is no Satellite look, no tilt button and no
scale bar. The example's `hash: true` is left out, so the map does not write its camera into the page URL.

**What "enable / disable terrain" does** (the `TerrainControl` button): on, the land is really lifted, so hills
rise when the map is tilted. Off, the map is a flat sheet, though the painted hillshade stays. Around Zahirabad
(about 600 to 645 m) the difference is small. In the Alps it is dramatic.

**Map styles you can pick (Settings, then Appearance, then Map style).** The choice lives in `src/lib/mapStyle.ts`
(`thirdeye:maplook` in localStorage, read with `useMapStylePref`) and `applyLook` in `Map3D.tsx` draws it, changing live.
Automatic follows the app theme. The looks are data in the `LOOKS` table, so adding one is a new entry plus a layer.

| Look | Base | What makes it its own |
|---|---|---|
| Day | OpenStreetMap, more saturated | A warm sand wash over the base (`te-tint`), so it does not match the app's blue-white. Cream buildings with glass windows, warm sun |
| Night | OpenStreetMap, inverted to a warm dark ground | Glowing amber roads with a hot core (`te-road-glow`, `te-road-core`), street lamps along every road (`te-lamps-major`, `te-lamps-small`, a glow image placed along the lines), a glow under shops and food places, dark buildings with about half the windows lit |
| Satellite | Esri World Imagery plus Esri place names | Translucent white 3D buildings over the photos |
| Terrain | OpenTopoMap (contours, trails) | Light hill shading so it does not double up with the map's own. Best where there are hills |

Notes on how it is built:
- The window artwork is one small canvas pattern (`windowImage`) used as `fill-extrusion-pattern`. It is a texture
  only and says nothing about a real building.
- A background layer is not drawn while terrain is on, so the colour wash is a world-sized fill layer (`te-tint`).
- With terrain on, MapLibre keeps the base map as a picture draped on the land, and a changed colour grade does
  not show until terrain is applied again. `applyLook` does that once the map is idle (keeping the user's own
  terrain on or off choice).
- Screenshots of every look are in `docs/map-styles/`.

**3D buildings and places, from OpenFreeMap vector tiles** (the `ofm` source, `https://tiles.openfreemap.org/planet`):
- `te-b3d` extrudes every building footprint OpenStreetMap has, from zoom 14. Height is the tile's
  `render_height`, or 5 m when unknown. Huts and building types are not in this data.
- `te-poi` and `te-poi-label` show places by colour (food, shops, health, education, worship, other), from
  zoom 14.5, with names from zoom 16. Only what OpenStreetMap has tagged appears. Around Zahirabad that is
  sparse, and small stalls ("dabbas") show only if someone mapped them.
- Tap a place for a popup with its name and kind. Tap a building and it lifts and glows (`te-b3d-hi`, fed from the
  `te-pick` GeoJSON source) with a popup saying how many of the app's own reports are within 60 m (counted from
  the real pins, nothing invented). The tiles merge a tile's buildings into one shape and most have no id, so
  `outlineAt` picks the single outline under the tap.
- The raster base still shows without these tiles, and the buildings and places fade in when they arrive.

**Added for Third Eye, on top of the map:**
- Pins, glow, clusters, the user marker (dot, walker or car with a heading beam) and zone labels are React
  elements placed with MapLibre `Marker`s through portals, so both engines look like one app. Clustering is
  done on screen after each move.
- Warning zones, the trail and alert rings are GeoJSON layers (`te-zones`, `te-trail`, `te-rings`) added on
  top of the style.
- Follow mode and focus. The map opens like the example, then glides to the user (or the area) at the zoom
  that suits how they are moving, but never closer than zoom 14.5 (`VIEW_ZOOM`) so the tilted view keeps its horizon.
  Zooming in by hand still works.
- The compass button flattens the map to a top-down view, as in the example. Pressed again while the map is flat
  and facing north, it tips the map back to 70 degrees. Only a real drag releases follow mode, and a "Back to ..." pill brings it back.
- In development `window.__teMap` is the MapLibre instance, for poking from the console.

### The Home screen around it

On a desktop the map fills the whole screen (`src/pages/Nearby.tsx`). The only thing over it besides MapLibre's
own controls is one "Feed and alerts" button, top left. It opens a drawer with the place chip, Demo, Find me,
the category filter, the summary, and the Alerts and Feed tabs. The drawer closes on Esc, on a click outside
it, and when a report is picked to look at on the map. On a phone the toolbar sits above the map and the same
panel is a bottom sheet.

### Two build details that matter

1. **Dev:** `vite.config.ts` has `optimizeDeps: { exclude: ['maplibre-gl'] }`. MapLibre starts its worker
   from a file next to its own code, and pre-bundling leaves that file behind ("Worker failed to load").
2. **Production:** a build moves MapLibre into a bundled chunk, so the worker would 404. `Map3D.tsx`
   imports it as an asset (`maplibre-gl/dist/maplibre-gl-worker.mjs?url`) and calls
   `maplibregl.setWorkerUrl()` when `import.meta.env.PROD`. Verified on a production build served with
   `vite preview`. Re-check it when upgrading MapLibre, because the worker file name is internal.

The 3D engine is its own lazy chunk (about 1.1 MB, 308 KB gzipped), so the rest of the app does not pay for it.
In dev it is slower to appear (Vite serves it unbundled), and the flat map shows meanwhile.

### Why the base is raster

An earlier version drew the whole map from OpenFreeMap vector tiles. When that host was slow or blocked, only
thin outlines appeared and nothing else. The base is raster (as in the official example) so a real map shows
as soon as one image arrives. The vector tiles are used only for buildings and places on top.

### What the map looks like where you are

The dramatic relief in the example is Innsbruck in the Alps. Zahirabad is flat, so there the terrain shows only
as subtle shading. To see the full effect, call `window.__teMap.jumpTo({ center: [11.39085, 47.27574], zoom: 12, pitch: 70 })`
in development.

## Terms to check before production

- **OpenStreetMap tiles** (`tile.openstreetmap.org`) are a volunteer-run service with a
  [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). It is fine for development and a demo.
  A real launch should use a tile provider (or self-hosted tiles) and keep the attribution.
- **Mapterhorn** terrain: attribution is shown in the map corner and must stay. Check its terms for production volume.
- **Esri World Imagery** (Satellite) and **OpenTopoMap** (Terrain) are free to try but have their own usage terms and
  attribution, which the map shows. Check them before real traffic. Satellite imagery in particular can be restricted for commercial use.
- Mapterhorn answers 404 for tiles it does not hold. MapLibre copes, and the terrain still works.
- **OpenFreeMap** (buildings, places, map text) is a free community host. Check its terms and fair-use limits, or
  self-host the tiles, before real traffic. Attribution to OpenStreetMap and OpenMapTiles must stay.

## What an engine receives

`MapEngineProps` is the neutral description of the world:

| Prop | Meaning |
|---|---|
| `user` | live position, heading, and `still` / `walking` / `driving` |
| `trail` | where the user has been |
| `pins` | markers with a lat, lng, icon, `hex` colour, `severity` and label |
| `zones` | shaded warning circles (accident-prone, poorly lit, and so on) |
| `highlightIds` | markers and zones that are alerting right now, which should pulse |
| `selectedId`, `onSelectPin` | the open marker, and the tap callback |
| `follow`, `onFollowChange` | camera follows the user, and tells the page when the user panned away |
| `focus` | fly to a point (a new `key` triggers a new flight) |
| `camera`, `mode` | tilt, bearing, follow-heading, and `flat / terrain / navigation / flyover`. The flat engine ignores them. |

An engine reports back through `onSelectPin`, `onBackgroundClick`, `onFollowChange` and
`onLocateRequest`. That is the whole surface.

## Adding an engine

1. Write a component that takes `MapEngineProps`. Draw `pins`, `zones`, the user marker, and honour
   `follow`, `focus` and `highlightIds`.
2. Register it in `engines.tsx` with the capabilities it really has:

   ```tsx
   const Globe3D: MapEngine = {
     id: 'globe3d',
     label: 'Globe',
     capabilities: { tilt: true, rotate: true, terrain3d: true, buildings3d: true, flyover: true },
     Component: Globe3DMap,
   }
   export const ENGINES = { tile2d: Tile2D, map3d: Map3D, globe3d: Globe3D }
   ```
3. Set `VITE_MAP_ENGINE=globe3d` in `.env`.

`mapCapabilities` is exported from `MapView.tsx`. Use it to show a tilt, flyover or navigation-view
control only when the active engine can do it. Not done yet on the 3D engine: a flyover tour and a
turn-by-turn navigation camera. `camera` and `mode` are accepted but ignored.

## Notes for a navigation view

- `user.headingDeg` is the raw compass heading. Unwrap it so a turn from 359 to 1 degrees takes the short
  way before rotating a camera. `Map3D` draws the heading beam as `heading - mapBearing`.
- `suggestedZoom` already changes with how the user is moving (closer on foot, wider when driving).
- Pin colours are chosen per kind of issue in `ICON_HEX` (`src/lib/issueIcons.ts`).
