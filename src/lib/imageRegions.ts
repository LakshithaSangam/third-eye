import type { IssueCategory } from '@/types'
import { clamp, seededRandom } from './utils'

/**
 * Lightweight, on-device region estimator.
 *
 * This build has no trained vision model. Instead of leaving real photos with no
 * outline (or drawing boxes at fixed guessed positions), this reads the actual
 * pixels: it scores every cell of a small grid by how dark it is relative to its
 * surroundings, how much edge/texture energy it carries and how saturated it is,
 * weights that by where the given kind of defect usually sits in frame, then
 * returns the strongest one-to-few blobs as boxes.
 *
 * It is a heuristic saliency pass, not a detector — callers must label the boxes
 * as "estimated". It responds to the image, so it tends to land on the pothole /
 * pile / dark luminaire when that is the most salient thing in the shot, and it
 * degrades to an empty result (no box) if the image can't be read.
 */

export type RegionKind = IssueCategory | 'traffic'

export interface EstRegion {
  x: number
  y: number
  w: number
  h: number
  /** 0..1 — strength of this blob relative to the peak in the frame */
  score: number
}

interface KindWeight {
  /** darker than the local mean */
  dark: number
  /** absolute darkness */
  absdark: number
  /** brighter than mid grey (water, glare) */
  bright: number
  /** gradient magnitude (texture / edges) */
  edge: number
  /** colour saturation */
  sat: number
}

const W: Record<RegionKind | 'default', KindWeight> = {
  pothole: { dark: 2.3, absdark: 1.1, bright: 0, edge: 1.5, sat: 0.15 },
  damaged_road: { dark: 1.3, absdark: 0.5, bright: 0, edge: 2.6, sat: 0.15 },
  garbage: { dark: 0.5, absdark: 0.2, bright: 0.2, edge: 1.9, sat: 1.7 },
  waterlogging: { dark: 0, absdark: 0, bright: 2.1, edge: -0.9, sat: 0.3 },
  broken_streetlight: { dark: 1.7, absdark: 1.6, bright: 0.4, edge: 1.0, sat: 0.2 },
  public_safety: { dark: 0.7, absdark: 0.3, bright: 0.3, edge: 1.7, sat: 1.3 },
  other: { dark: 1.0, absdark: 0.5, bright: 0.2, edge: 1.5, sat: 0.6 },
  traffic: { dark: 0.6, absdark: 0.2, bright: 0.2, edge: 2.7, sat: 1.1 },
  default: { dark: 1.0, absdark: 0.5, bright: 0.2, edge: 1.6, sat: 0.6 },
}

const GRID_W = 40

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image decode failed'))
    img.src = src
  })
}

function gauss(v: number, mu: number, sig: number): number {
  const d = (v - mu) / sig
  return Math.exp(-0.5 * d * d)
}

/** where in the frame this kind of thing tends to be — never fully zero */
function spatialPrior(kind: RegionKind, fx: number, fy: number): number {
  if (kind === 'broken_streetlight') {
    return gauss(fy, 0.26, 0.24) * gauss(fx, 0.5, 0.42) + 0.15
  }
  // road surface, debris, vehicles: lower-centre band
  return gauss(fy, 0.62, 0.34) * gauss(fx, 0.5, 0.44) + 0.12
}

/** separable box blur, integer radius */
function boxBlur(src: Float32Array, cols: number, rows: number, r: number): Float32Array {
  const tmp = new Float32Array(cols * rows)
  const out = new Float32Array(cols * rows)
  const win = r * 2 + 1
  for (let y = 0; y < rows; y++) {
    let acc = 0
    for (let x = -r; x <= r; x++) acc += src[y * cols + clamp(x, 0, cols - 1)]
    for (let x = 0; x < cols; x++) {
      tmp[y * cols + x] = acc / win
      const add = src[y * cols + clamp(x + r + 1, 0, cols - 1)]
      const sub = src[y * cols + clamp(x - r, 0, cols - 1)]
      acc += add - sub
    }
  }
  for (let x = 0; x < cols; x++) {
    let acc = 0
    for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, rows - 1) * cols + x]
    for (let y = 0; y < rows; y++) {
      out[y * cols + x] = acc / win
      const add = tmp[clamp(y + r + 1, 0, rows - 1) * cols + x]
      const sub = tmp[clamp(y - r, 0, rows - 1) * cols + x]
      acc += add - sub
    }
  }
  return out
}

export async function estimateRegions(
  dataUrl: string,
  kind: RegionKind,
  seed: string,
  count = 1,
): Promise<EstRegion[]> {
  if (!dataUrl || typeof document === 'undefined') return []
  try {
    const img = await loadImage(dataUrl)
    const aspect = img.width && img.height ? img.width / img.height : 1.5
    const cols = GRID_W
    const rows = clamp(Math.round(GRID_W / aspect), 12, 40)

    const cv = document.createElement('canvas')
    cv.width = cols
    cv.height = rows
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    if (!ctx) return []
    ctx.drawImage(img, 0, 0, cols, rows)
    const { data } = ctx.getImageData(0, 0, cols, rows)

    const n = cols * rows
    const lum = new Float32Array(n)
    const sat = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const r = data[i * 4] / 255
      const g = data[i * 4 + 1] / 255
      const b = data[i * 4 + 2] / 255
      lum[i] = 0.299 * r + 0.587 * g + 0.114 * b
      const mx = Math.max(r, g, b)
      const mn = Math.min(r, g, b)
      sat[i] = mx <= 0.001 ? 0 : (mx - mn) / mx
    }

    const at = (x: number, y: number) => lum[clamp(y, 0, rows - 1) * cols + clamp(x, 0, cols - 1)]
    const edge = new Float32Array(n)
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const gx = at(x + 1, y) - at(x - 1, y)
        const gy = at(x, y + 1) - at(x, y - 1)
        edge[y * cols + x] = Math.hypot(gx, gy)
      }

    const localMean = boxBlur(lum, cols, rows, 3)
    const w = W[kind] ?? W.default

    const score = new Float32Array(n)
    let max = 0
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x
        const darkRel = clamp(localMean[i] - lum[i], 0, 1)
        const brightRel = clamp(lum[i] - 0.5, 0, 0.5) * 2
        let s =
          w.dark * darkRel +
          w.absdark * (1 - lum[i]) * 0.5 +
          w.bright * brightRel +
          w.edge * edge[i] +
          w.sat * sat[i]
        s = Math.max(0, s) * spatialPrior(kind, (x + 0.5) / cols, (y + 0.5) / rows)
        score[i] = s
        if (s > max) max = s
      }
    if (max <= 0) return []

    // non-maximum suppression — pick up to `count` well-separated peaks. A wide
    // suppression radius keeps a second box from crowding the first.
    const supRx = Math.max(3, Math.round(cols * 0.26))
    const supRy = Math.max(3, Math.round(rows * 0.26))
    const taken = new Uint8Array(n)
    const peaks: { x: number; y: number; v: number }[] = []
    for (let k = 0; k < count; k++) {
      let bi = -1
      let bv = 0
      for (let i = 0; i < n; i++)
        if (!taken[i] && score[i] > bv) {
          bv = score[i]
          bi = i
        }
      // the first peak just needs to exist; later peaks must be genuinely strong
      if (bi < 0 || bv < max * (peaks.length === 0 ? 0.35 : 0.62)) break
      const px = bi % cols
      const py = (bi - px) / cols
      peaks.push({ x: px, y: py, v: bv })
      for (let yy = -supRy; yy <= supRy; yy++)
        for (let xx = -supRx; xx <= supRx; xx++) {
          const nx = px + xx
          const ny = py + yy
          if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) taken[ny * cols + nx] = 1
        }
    }

    // grow each peak only over its tight core (cells >= 62% of the peak score),
    // inside a small window, so the box hugs the defect rather than the scene
    const growWin = Math.max(2, Math.round(cols * 0.12))
    return peaks.map(({ x: px, y: py, v }) => {
      const thr = v * 0.62
      let x0 = px
      let x1 = px
      let y0 = py
      let y1 = py
      for (let yy = Math.max(0, py - growWin); yy <= Math.min(rows - 1, py + growWin); yy++)
        for (let xx = Math.max(0, px - growWin); xx <= Math.min(cols - 1, px + growWin); xx++)
          if (score[yy * cols + xx] >= thr) {
            x0 = Math.min(x0, xx)
            x1 = Math.max(x1, xx)
            y0 = Math.min(y0, yy)
            y1 = Math.max(y1, yy)
          }
      const pad = 0.6
      const fx = (x0 - pad) / cols
      const fy = (y0 - pad) / rows
      const fw = (x1 - x0 + 1 + pad * 2) / cols
      const fh = (y1 - y0 + 1 + pad * 2) / rows
      return {
        x: clamp(fx, 0.01, 0.95),
        y: clamp(fy, 0.01, 0.95),
        w: clamp(fw, 0.05, 0.4),
        h: clamp(fh, 0.05, 0.4),
        score: max <= 0 ? 0 : v / max,
      }
    })
  } catch {
    return []
  }
}
