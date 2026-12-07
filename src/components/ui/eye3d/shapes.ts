import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LIDS, IRIS, type Shape } from '../intro/artwork'

/**
 * The 3D sculpture is built from the SAME traced vector artwork as the logo and the intro animation (intro/artwork.ts),
 * so its silhouette is the real Third Eye mark, not a re-drawing. Logo space is 600 x 306 with y pointing down; the
 * scene uses 1 unit = 100 logo units with y up, centred on the eye (x 300, y 163).
 */
export const SCALE = 0.01
export const CX = 300
export const CY = 163

/** the iris disc in logo space (the circle the city sits in) */
export const DISC = { x: (303 - CX) * SCALE, y: -(169 - CY) * SCALE, r: 1.246 }

const loader = new SVGLoader()

function lidPath(shape: Shape): string {
  let d = ''
  let i = 0
  for (const c of shape.c) {
    if (c === 'Z') d += 'Z'
    else {
      const n = c === 'C' ? 3 : 1
      d += c
      for (let k = 0; k < n; k++, i += 2) d += `${shape.p[i]} ${shape.p[i + 1]}${k < n - 1 ? ' ' : ''}`
    }
  }
  return d
}

function shapesFromPath(d: string): THREE.Shape[] {
  const data = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${d}"/></svg>`)
  return data.paths.flatMap((p) => SVGLoader.createShapes(p))
}

const mapPoint = (v: THREE.Vector2) => new THREE.Vector2((v.x - CX) * SCALE, -(v.y - CY) * SCALE)

/** logo-space shape -> scene-space shape (y flipped, scaled, centred); curves are sampled densely enough to stay smooth */
function toScene(shape: THREE.Shape, divisions: number): THREE.Shape {
  const { shape: pts, holes } = shape.extractPoints(divisions)
  const out = new THREE.Shape(pts.map(mapPoint))
  out.holes = holes.map((h) => new THREE.Path(h.map(mapPoint)))
  return out
}

/**
 * A softly bevelled slab of glass: extruded, then welded so the surface shades as one smooth skin instead of facets.
 * (ExtrudeGeometry emits flat-shaded, unindexed triangles; dropping its normals/uvs and merging gives smooth normals.)
 */
function slab(shapes: THREE.Shape[], depth: number, bevel: number, bevelSegments: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shapes, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel * 1.5,
    bevelSize: bevel,
    bevelOffset: 0,
    bevelSegments,
    curveSegments: 4,
    steps: 1,
  })
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  const merged = mergeVertices(g, 1e-4)
  g.dispose()
  merged.computeVertexNormals()
  return merged
}

export interface EyeGeometry {
  wings: THREE.BufferGeometry[]
  ring: THREE.BufferGeometry
  arc: THREE.BufferGeometry
}

/** built one piece at a time, with `pause()` between pieces so the page stays responsive while it works */
export async function buildEyeGeometry(pause: () => Promise<void>): Promise<EyeGeometry> {
  const wings: THREE.BufferGeometry[] = []
  for (const l of [LIDS.upperLeft, LIDS.upperRight, LIDS.lowerLeft, LIDS.lowerRight]) {
    wings.push(slab(shapesFromPath(lidPath(l)).map((s) => toScene(s, 10)), 0.22, 0.03, 8))
    await pause()
  }
  const ring = slab(shapesFromPath(IRIS.ring).map((s) => toScene(s, 40)), 0.2, 0.02, 6)
  await pause()
  const arc = slab(shapesFromPath(IRIS.arc).map((s) => toScene(s, 40)), 0.16, 0.016, 6)
  return { wings, ring, arc }
}
