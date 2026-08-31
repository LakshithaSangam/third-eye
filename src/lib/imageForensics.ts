/**
 * Lightweight, on-device image forensics used by the AI Evidence Authenticity
 * Engine. None of this is a production forensic model — it is a set of cheap
 * pixel statistics that let the demo respond to the *actual* image the user
 * uploaded (identical images really do match, a flat AI-looking gradient really
 * does read differently from a noisy phone photo) instead of tossing a coin.
 *
 * In a real deployment each stage would call a dedicated service: a trained
 * AI-image detector, a reverse-image index, an EXIF/metadata validator, a
 * copy-move / splicing forensics model. The shapes here mirror those outputs.
 */

export interface ImageStats {
  /** 0..1 — mean absolute local gradient (texture / detail) */
  edgeDensity: number
  /** 0..1 — estimated sensor-noise level (phone photos: higher; renders: low) */
  noise: number
  /** 0..1 — share of the frame that is near-flat colour (renders / screenshots: high) */
  flatArea: number
  /** 0..1 — how uneven block-to-block detail is (splices / paste-ins raise this) */
  blockInconsistency: number
  /** 0..1 — strength of a regular repeating pattern (grates, grilles, fences, tiles) */
  periodicity: number
  /** width / height of the decoded image */
  aspect: number
  /** average luminance 0..1 */
  brightness: number
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('decode failed'))
    img.src = src
  })
}

function grayscale(img: HTMLImageElement, w: number, h: number): Float32Array | null {
  if (typeof document === 'undefined') return null
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)
  const g = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    g[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255
  }
  return g
}

/**
 * 64-bit difference hash, returned as 16 hex chars. Robust to scale / mild
 * compression; near-identical images land within a few bits of each other.
 */
export async function perceptualHash(dataUrl: string): Promise<string | null> {
  try {
    const img = await loadImage(dataUrl)
    const w = 9
    const h = 8
    const g = grayscale(img, w, h)
    if (!g) return null
    let bits = ''
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w - 1; x++) {
        bits += g[y * w + x] < g[y * w + x + 1] ? '1' : '0'
      }
    }
    let hex = ''
    for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16)
    return hex
  } catch {
    return null
  }
}

export function hammingDistance(a?: string | null, b?: string | null): number {
  if (!a || !b || a.length !== b.length) return 64
  let d = 0
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16)
    while (x) {
      d += x & 1
      x >>= 1
    }
  }
  return d
}

/** nearest match (smallest hamming distance) of `hash` within `pool` */
export function nearestHash(
  hash: string | null | undefined,
  pool: { hash: string; ref: string }[],
): { ref: string; distance: number } | null {
  if (!hash) return null
  let best: { ref: string; distance: number } | null = null
  for (const p of pool) {
    const d = hammingDistance(hash, p.hash)
    if (!best || d < best.distance) best = { ref: p.ref, distance: d }
  }
  return best
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/**
 * How much the surface reads as a *regular, man-made structure* rather than an
 * irregular defect: a drain grate, a grille, a fence, tiling, or a round manhole
 * cover. A pothole or a broken road patch scores near zero here. Two shapes are
 * covered:
 *   - grille / bars / tiles: busy texture, very little flat area, and edges
 *     spread evenly across the frame (low block inconsistency).
 *   - round covers: a strong repeating ripple (concentric rings, radial slots)
 *     shows up as high periodicity even when the piece is otherwise smooth.
 * Returns 0..1. Above ~0.5 the app should not treat it as a pothole.
 */
export function regularityScore(s: ImageStats): number {
  const grille = clamp01(
    (s.edgeDensity - 0.3) * 2.2 + (0.3 - s.flatArea) * 1.6 + (0.4 - s.blockInconsistency) * 1.4,
  )
  const radial = s.periodicity >= 0.82 ? clamp01((s.periodicity - 0.82) / 0.15) : 0
  return Math.max(grille, radial)
}

export async function imageStats(dataUrl: string): Promise<ImageStats | null> {
  try {
    const img = await loadImage(dataUrl)
    const w = 64
    const h = 48
    const g = grayscale(img, w, h)
    if (!g) return null

    let gradSum = 0
    let bright = 0
    let flat = 0
    const at = (x: number, y: number) =>
      g[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const gx = at(x + 1, y) - at(x - 1, y)
        const gy = at(x, y + 1) - at(x, y - 1)
        const mag = Math.hypot(gx, gy)
        gradSum += mag
        if (mag < 0.02) flat++
        bright += g[y * w + x]
      }
    }
    const n = w * h
    const edgeDensity = Math.min(1, (gradSum / n) * 4)
    const flatArea = flat / n
    const brightness = bright / n

    // noise = high-frequency residual after a 3x3 blur
    let noiseSum = 0
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        let m = 0
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m += at(x + dx, y + dy)
        noiseSum += Math.abs(g[y * w + x] - m / 9)
      }
    }
    const noise = Math.min(1, (noiseSum / n) * 12)

    // block inconsistency: variance of per-block edge energy across an 8x6 grid
    const bx = 8
    const by = 6
    const blockE: number[] = []
    for (let j = 0; j < by; j++) {
      for (let i = 0; i < bx; i++) {
        let e = 0
        let c = 0
        for (let y = Math.floor((j * h) / by); y < Math.floor(((j + 1) * h) / by); y++) {
          for (let x = Math.floor((i * w) / bx); x < Math.floor(((i + 1) * w) / bx); x++) {
            e += Math.hypot(at(x + 1, y) - at(x - 1, y), at(x, y + 1) - at(x, y - 1))
            c++
          }
        }
        blockE.push(c ? e / c : 0)
      }
    }
    const mean = blockE.reduce((s, v) => s + v, 0) / blockE.length
    const varc = blockE.reduce((s, v) => s + (v - mean) ** 2, 0) / blockE.length
    const blockInconsistency = Math.min(1, Math.sqrt(varc) / (mean + 0.01))

    // periodicity: a grate / grille / fence produces a strong regular ripple in
    // the per-row or per-column edge profile. A pothole (irregular cavity) does
    // not. Autocorrelation of the profile at short lags picks the pattern up.
    const rowE = new Float32Array(h)
    const colE = new Float32Array(w)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const m = Math.hypot(at(x + 1, y) - at(x - 1, y), at(x, y + 1) - at(x, y - 1))
        rowE[y] += m
        colE[x] += m
      }
    const autoPeak = (arr: Float32Array): number => {
      const L = arr.length
      const avg = arr.reduce((s, v) => s + v, 0) / L
      let denom = 0
      for (let i = 0; i < L; i++) denom += (arr[i] - avg) ** 2
      // a flat profile (random texture, a plain cavity) has no pattern. Only a
      // strongly oscillating profile (parallel bars) is worth measuring.
      const cv = Math.sqrt(denom / L) / (avg + 1e-6)
      if (denom < 1e-6 || cv < 0.16) return 0
      let best = 0
      for (let lag = 2; lag <= Math.min(12, L - 2); lag++) {
        let num = 0
        for (let i = 0; i < L - lag; i++) num += (arr[i] - avg) * (arr[i + lag] - avg)
        best = Math.max(best, num / denom)
      }
      return Math.max(0, best)
    }
    const periodicity = Math.min(1, Math.max(autoPeak(rowE), autoPeak(colE)) * 1.25)

    return {
      edgeDensity,
      noise,
      flatArea,
      blockInconsistency,
      periodicity,
      aspect: img.width && img.height ? img.width / img.height : 1.5,
      brightness,
    }
  } catch {
    return null
  }
}

/**
 * A tiny stand-in "known internet image" index for the reverse-image-similarity
 * demo. In production this is a call to a reverse-image service; here, if an
 * upload's perceptual hash lands near one of these, we surface "Possible reused
 * image". Values are dHashes of a few generic stock-style compositions.
 */
export const WEB_IMAGE_INDEX: { hash: string; ref: string }[] = [
  { hash: '0f1f3f7fff7f3f1f', ref: 'stock: wet asphalt close-up' },
  { hash: 'ffffff7f3f1f0f07', ref: 'stock: overflowing bin, kerbside' },
  { hash: '00183c7eff7e3c18', ref: 'stock: street light against sky' },
  { hash: 'f0e0c08000000103', ref: 'stock: flooded road, cars' },
  { hash: '3c7effffff7e7e3c', ref: 'news wire: barricade / crowd' },
  { hash: 'aa55aa55aa55aa55', ref: 'meme template / checkerboard render' },
]
