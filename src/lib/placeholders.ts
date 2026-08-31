import type { IssueCategory, ViolationType } from '@/types'
import { VIOLATION_META } from './catalog'
import { seededRandom } from './utils'

/**
 * Self-contained SVG "photo" generators. The app ships with no binary assets;
 * these produce believable civic scenes as data URLs so uploads, previews and
 * before/after comparisons all have real visual content to work with.
 */

function encode(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s{2,}/g, ' ').trim())}`
}

const W = 960
const H = 640

/* ------------------------------------------------------------------ */
/*  Civic scene — one street, drawn in perspective toward a horizon    */
/* ------------------------------------------------------------------ */

const HORIZON = H * 0.44
const VPX = W * 0.53 // vanishing point, a touch right of centre
const NEAR_L = W * 0.05
const NEAR_R = W * 0.95
const FAR_HALF = 30 // half road width at the horizon

/** Project a road-space point onto the frame.
 *  t: 0 at the camera (bottom of frame) .. 1 at the horizon.
 *  u: -1 left kerb .. +1 right kerb (past ±1 lands on the pavement). */
function proj(t: number, u: number): { x: number; y: number; scale: number } {
  const y = H - t * (H - HORIZON)
  const leftAtT = NEAR_L + (VPX - FAR_HALF - NEAR_L) * t
  const rightAtT = NEAR_R + (VPX + FAR_HALF - NEAR_R) * t
  const x = leftAtT + ((u + 1) / 2) * (rightAtT - leftAtT)
  return { x, y, scale: 1 - t * 0.86 }
}

/** Irregular closed path around a centre — pothole and patch outlines. */
function blob(cx: number, cy: number, rx: number, ry: number, rng: () => number, n = 12): string {
  let d = ''
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2
    const j = 0.76 + rng() * 0.36
    const x = cx + Math.cos(a) * rx * j
    const y = cy + Math.sin(a) * ry * j
    d += (i === 0 ? 'M ' : ' L ') + x.toFixed(1) + ' ' + y.toFixed(1)
  }
  return d + ' Z'
}

/* Deterministic defect placement — the single source of truth shared by the
 * renderer (civicScene) and the detector (analyzeIssue), so bounding boxes land
 * exactly on the drawn defect in the bundled sample scene. */
interface PlacedDefect {
  cx: number
  cy: number
  rx: number
  ry: number
  scale: number
}

function placeDefects(
  seed: string,
  category: IssueCategory,
  condition: 'issue' | 'resolved' | 'partial',
  count: number,
): PlacedDefect[] {
  const rng = seededRandom(`civicdefect:${seed}:${category}:${condition}`)
  const out: PlacedDefect[] = []
  for (let i = 0; i < count; i++) {
    const t = 0.12 + (i / Math.max(1, count)) * 0.44 + rng() * 0.08
    const uRaw = (count > 1 ? -0.42 + (i / (count - 1)) * 0.84 : 0) + (rng() - 0.5) * 0.24
    const p = proj(t, Math.max(-0.5, Math.min(0.5, uRaw)))
    const rx = (30 + rng() * 20) * p.scale + 4
    const ry = rx * (0.5 + rng() * 0.12)
    out.push({ cx: p.x, cy: p.y, rx, ry, scale: p.scale })
  }
  return out
}

/** Detector regions for the sample scene, in frame fractions (0..1). */
export function civicDetectionBoxes(
  seed: string,
  category: IssueCategory,
  condition: 'issue' | 'resolved' | 'partial',
): { x: number; y: number; w: number; h: number; label: string; tone: 'danger' | 'amber' | 'civic' }[] {
  if (condition === 'resolved') return []
  const strength = condition === 'partial' ? 0.45 : 1
  const frac = (cx: number, cy: number, w: number, h: number, label: string, tone: 'danger' | 'amber' | 'civic') => ({
    x: (cx - w / 2) / W,
    y: (cy - h / 2) / H,
    w: w / W,
    h: h / H,
    label,
    tone,
  })

  switch (category) {
    case 'pothole':
    case 'damaged_road': {
      const n =
        category === 'pothole'
          ? Math.max(1, Math.round(4 * strength))
          : Math.max(2, Math.round(3 * strength))
      return placeDefects(seed, category, condition, n).map((d, i) =>
        frac(
          d.cx,
          d.cy,
          d.rx * 1.8,
          d.ry * 2,
          category === 'damaged_road' && i > 0 ? 'Surface cracking' : 'Pothole',
          'danger',
        ),
      )
    }
    case 'garbage': {
      const p = proj(0.26, -0.72)
      const s = p.scale
      return [
        frac(p.x - 30 * s, p.y - 4 * s, 170 * s, 96 * s, 'Waste accumulation', 'amber'),
        frac(p.x + 90 * s, p.y + 8 * s, 130 * s, 70 * s, 'Scattered litter', 'amber'),
      ]
    }
    case 'waterlogging': {
      const p = proj(0.12, 0.04)
      const s = p.scale
      return [frac(p.x, p.y, (250 * s + 40) * 1.7, (74 * s + 14) * 1.8, 'Standing water', 'civic')]
    }
    case 'broken_streetlight': {
      const p = proj(0.2, 1.18)
      const s = p.scale
      const topY = p.y - (200 * s + 30)
      return [frac(p.x - 46 * s, topY + 14 * s, 70 * s, 46 * s, 'Dark luminaire', 'danger')]
    }
    default:
      return placeDefects(seed, 'other', condition, 2).map((d) =>
        frac(d.cx, d.cy, d.rx * 2.1, d.ry * 2.3, 'Civic anomaly', 'amber'),
      )
  }
}

function defs(): string {
  return `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="hsl(206 46% 72%)"/>
      <stop offset="0.68" stop-color="hsl(202 40% 82%)"/>
      <stop offset="1" stop-color="hsl(40 32% 86%)"/>
    </linearGradient>
    <linearGradient id="asphalt" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6b7077"/>
      <stop offset="1" stop-color="#4a4f55"/>
    </linearGradient>
    <radialGradient id="haze" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#fff5e0" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#fff5e0" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vig" cx="0.5" cy="0.46" r="0.72">
      <stop offset="0" stop-color="#000" stop-opacity="0"/>
      <stop offset="0.72" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.32"/>
    </radialGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="2.4"/></filter>
  </defs>`
}

function sky(): string {
  return `
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    <ellipse cx="${(W * 0.68).toFixed(0)}" cy="${(HORIZON - 8).toFixed(0)}" rx="200" ry="130" fill="url(#haze)"/>`
}

function skyline(rng: () => number): string {
  let out = ''
  const block = (x: number, bw: number, bh: number, L: number) => {
    let s = `<rect x="${x.toFixed(0)}" y="${(HORIZON - bh).toFixed(0)}" width="${bw.toFixed(0)}" height="${bh.toFixed(0)}" fill="hsl(208 13% ${L}%)"/>`
    if (rng() > 0.5)
      s += `<rect x="${(x + bw * 0.28).toFixed(0)}" y="${(HORIZON - bh - 9).toFixed(0)}" width="16" height="9" fill="hsl(208 13% ${(L - 7).toFixed(0)}%)"/>`
    for (let wy = HORIZON - bh + 9; wy < HORIZON - 7; wy += 14)
      for (let wx = x + 5; wx < x + bw - 6; wx += 13)
        if (rng() > 0.44) {
          const lit = rng() > 0.72
          s += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="5" height="7" fill="${lit ? 'hsl(44 72% 78%)' : `hsl(208 15% ${(L - 13).toFixed(0)}%)`}"/>`
        }
    return s
  }
  // far, hazy layer across the whole width
  let x = -30
  while (x < W + 30) {
    const bw = 46 + rng() * 84
    out += block(x, bw, 34 + rng() * 78, 70 + Math.floor(rng() * 10))
    x += bw + 3 + rng() * 5
  }
  out += `<rect x="0" y="${(HORIZON - 92).toFixed(0)}" width="${W}" height="120" fill="hsl(202 40% 82%)" opacity="0.4"/>`
  // nearer, taller buildings framing the two sides, leaving the street mouth open
  const near = (from: number, to: number) => {
    let nx = from
    while (nx < to) {
      const bw = 50 + rng() * 80
      if (nx + bw > to) break
      out += block(nx, bw, 74 + rng() * 150, 58 + Math.floor(rng() * 10))
      nx += bw + 4 + rng() * 6
    }
  }
  near(-30, W * 0.34)
  near(W * 0.66, W + 30)
  return out
}

function street(rng: () => number): string {
  const nL = proj(0, -1)
  const fL = proj(1, -1)
  const nR = proj(0, 1)
  const fR = proj(1, 1)

  // pavement / ground below the horizon
  let out = `<rect x="0" y="${HORIZON.toFixed(1)}" width="${W}" height="${(H - HORIZON).toFixed(1)}" fill="#9a9f9d"/>`
  out += `<rect x="0" y="${HORIZON.toFixed(1)}" width="${W}" height="14" fill="#8a8f8d"/>`

  // kerb strips just outside each road edge
  const kerb = (side: number) => {
    const n = proj(0, side)
    const f = proj(1, side)
    const wN = 15
    const wF = 2
    return `<polygon points="${n.x.toFixed(1)},${n.y.toFixed(1)} ${f.x.toFixed(1)},${f.y.toFixed(1)} ${(f.x + side * wF).toFixed(1)},${f.y.toFixed(1)} ${(n.x + side * wN).toFixed(1)},${n.y.toFixed(1)}" fill="#bcb8ab"/>
      <polygon points="${(n.x + side * wN).toFixed(1)},${n.y.toFixed(1)} ${(f.x + side * wF).toFixed(1)},${f.y.toFixed(1)} ${(f.x + side * (wF + 2)).toFixed(1)},${f.y.toFixed(1)} ${(n.x + side * (wN + 7)).toFixed(1)},${n.y.toFixed(1)}" fill="#3f4247" opacity="0.45"/>`
  }
  out += kerb(-1) + kerb(1)

  // the carriageway
  out += `<polygon points="${nL.x.toFixed(1)},${nL.y.toFixed(1)} ${fL.x.toFixed(1)},${fL.y.toFixed(1)} ${fR.x.toFixed(1)},${fR.y.toFixed(1)} ${nR.x.toFixed(1)},${nR.y.toFixed(1)}" fill="url(#asphalt)"/>`

  // faint wheel tracks
  for (const u of [-0.42, 0.42]) {
    const n = proj(0, u)
    const f = proj(0.82, u)
    out += `<polygon points="${(n.x - 11).toFixed(1)},${n.y.toFixed(1)} ${(f.x - 2).toFixed(1)},${f.y.toFixed(1)} ${(f.x + 2).toFixed(1)},${f.y.toFixed(1)} ${(n.x + 11).toFixed(1)},${n.y.toFixed(1)}" fill="#3d4146" opacity="0.32"/>`
  }

  // aggregate speckle + a few tar repair patches
  for (let i = 0; i < 150; i++) {
    const t = Math.pow(rng(), 1.3)
    const u = (rng() * 2 - 1) * 0.96
    const p = proj(t, u)
    const r = (0.5 + rng() * 1.7) * p.scale + 0.2
    out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${rng() > 0.5 ? '#7d828a' : '#3d4146'}" opacity="${(0.22 + rng() * 0.3).toFixed(2)}"/>`
  }
  for (let i = 0; i < 2; i++) {
    const p = proj(0.14 + rng() * 0.44, (rng() * 2 - 1) * 0.5)
    const w = 74 * p.scale + 12
    const h = 22 * p.scale + 4
    out += `<path d="${blob(p.x, p.y, w, h, rng, 9)}" fill="#454a51" opacity="0.32"/>`
  }

  // centre lane dashes in perspective + solid edge lines
  const N = 13
  for (let i = 0; i < N; i++) {
    const a = proj(Math.pow(i / N, 1.5), 0.02)
    const b = proj(Math.pow((i + 0.55) / N, 1.5), 0.02)
    const w = 12 * a.scale + 1
    out += `<polygon points="${(a.x - w).toFixed(1)},${a.y.toFixed(1)} ${(b.x - w * 0.5).toFixed(1)},${b.y.toFixed(1)} ${(b.x + w * 0.5).toFixed(1)},${b.y.toFixed(1)} ${(a.x + w).toFixed(1)},${a.y.toFixed(1)}" fill="#f4b942" opacity="0.9"/>`
  }
  for (const side of [-0.92, 0.92]) {
    const n = proj(0, side)
    const f = proj(1, side)
    out += `<polygon points="${(n.x - 4).toFixed(1)},${n.y.toFixed(1)} ${(f.x - 1).toFixed(1)},${f.y.toFixed(1)} ${(f.x + 1).toFixed(1)},${f.y.toFixed(1)} ${(n.x + 4).toFixed(1)},${n.y.toFixed(1)}" fill="#e9ecef" opacity="0.65"/>`
  }
  return out
}

function trees(rng: () => number): string {
  let out = ''
  for (const t of [0.14, 0.34, 0.56, 0.8]) {
    for (const side of [-1.16, 1.16]) {
      if (rng() > 0.82) continue
      const p = proj(t, side)
      const sc = p.scale
      const h = 66 * sc + 6
      out += `<rect x="${(p.x - 2 * sc).toFixed(1)}" y="${(p.y - h).toFixed(1)}" width="${(4 * sc + 1).toFixed(1)}" height="${h.toFixed(1)}" fill="#5b4a36"/>`
      out += `<circle cx="${p.x.toFixed(1)}" cy="${(p.y - h).toFixed(1)}" r="${(19 * sc + 3).toFixed(1)}" fill="hsl(122 26% ${(36 + rng() * 10).toFixed(0)}%)"/>`
      out += `<circle cx="${(p.x - 9 * sc).toFixed(1)}" cy="${(p.y - h + 5 * sc).toFixed(1)}" r="${(13 * sc + 2).toFixed(1)}" fill="hsl(122 24% ${(32 + rng() * 8).toFixed(0)}%)"/>`
    }
  }
  return out
}

function distantCars(rng: () => number): string {
  let out = ''
  for (let i = 0; i < 3; i++) {
    const p = proj(0.6 + rng() * 0.3, (rng() > 0.5 ? 0.42 : -0.42) + (rng() - 0.5) * 0.2)
    const sc = p.scale
    const w = 46 * sc + 3
    const h = 22 * sc + 2
    const c = ['#2e7d9a', '#d8dbde', '#c0453f', '#40474f'][Math.floor(rng() * 4)]
    out += `<ellipse cx="${p.x.toFixed(1)}" cy="${(p.y + 1).toFixed(1)}" rx="${(w * 0.55).toFixed(1)}" ry="${(2.5 * sc + 1).toFixed(1)}" fill="#000" opacity="0.26"/>`
    out += `<rect x="${(p.x - w / 2).toFixed(1)}" y="${(p.y - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(h * 0.32).toFixed(1)}" fill="${c}"/>`
    out += `<rect x="${(p.x - w * 0.3).toFixed(1)}" y="${(p.y - h * 0.92).toFixed(1)}" width="${(w * 0.6).toFixed(1)}" height="${(h * 0.5).toFixed(1)}" rx="2" fill="#1f252b" opacity="0.6"/>`
    out += `<rect x="${(p.x - w * 0.44).toFixed(1)}" y="${(p.y - h * 0.5).toFixed(1)}" width="3" height="3" fill="#fff3cf"/>`
    out += `<rect x="${(p.x + w * 0.44 - 3).toFixed(1)}" y="${(p.y - h * 0.5).toFixed(1)}" width="3" height="3" fill="#fff3cf"/>`
  }
  return out
}

function potholes(placed: PlacedDefect[], rng: () => number): string {
  let out = ''
  for (const d of placed) {
    const { cx: px, cy: py, rx, ry, scale: sc } = d
    const rim = blob(px, py, rx * 1.1, ry * 1.1, rng)
    out += `<path d="${rim}" fill="#797e87" opacity="0.42"/>`
    out += `<path d="${rim}" fill="none" stroke="#2b2e33" stroke-width="${(1.3 * sc + 0.6).toFixed(1)}" opacity="0.5"/>`
    out += `<path d="${blob(px, py, rx, ry, rng)}" fill="#242629"/>`
    out += `<path d="${blob(px, py - ry * 0.12, rx * 0.64, ry * 0.58, rng, 10)}" fill="#111316"/>`
    if (rng() > 0.5)
      out += `<ellipse cx="${(px - rx * 0.22).toFixed(1)}" cy="${(py - ry * 0.16).toFixed(1)}" rx="${(rx * 0.38).toFixed(1)}" ry="${(ry * 0.26).toFixed(1)}" fill="#607f8c" opacity="0.35"/>`
    for (let k = 0; k < 3; k++) {
      const ang = rng() * Math.PI * 2
      let cx = px + Math.cos(ang) * rx
      let cy = py + Math.sin(ang) * ry
      let dd = `M ${cx.toFixed(1)} ${cy.toFixed(1)}`
      for (let seg = 0; seg < 3; seg++) {
        cx += Math.cos(ang) * (15 * sc + 4) + (rng() - 0.5) * 10
        cy += Math.sin(ang) * (12 * sc + 3) + (rng() - 0.5) * 8
        dd += ` L ${cx.toFixed(1)} ${cy.toFixed(1)}`
      }
      out += `<path d="${dd}" stroke="#26282c" stroke-width="${(sc + 0.4).toFixed(1)}" fill="none" opacity="0.7"/>`
    }
  }
  return out
}

function cracks(placed: PlacedDefect[], rng: () => number): string {
  let out = ''
  for (const def of placed) {
    const branches = 3 + Math.floor(rng() * 3)
    for (let b = 0; b < branches; b++) {
      let x = def.cx
      let y = def.cy
      const ang = rng() * Math.PI * 2
      let d = `M ${x.toFixed(1)} ${y.toFixed(1)}`
      const segs = 4 + Math.floor(rng() * 4)
      for (let s = 0; s < segs; s++) {
        x += Math.cos(ang) * (16 + rng() * 22) + (rng() - 0.5) * 24
        y += Math.abs(Math.sin(ang)) * (9 + rng() * 15) + (rng() - 0.3) * 12
        d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`
      }
      out += `<path d="${d}" stroke="#232528" stroke-width="${(1 + rng() * 2.2).toFixed(1)}" fill="none" opacity="0.8" stroke-linecap="round"/>`
      out += `<path d="${d}" stroke="#8b9097" stroke-width="0.7" fill="none" opacity="0.4"/>`
    }
  }
  return out
}

function garbage(rng: () => number, density: number): string {
  const p = proj(0.26, -0.72)
  const sc = p.scale
  let out = `<ellipse cx="${p.x.toFixed(0)}" cy="${(p.y + 6).toFixed(0)}" rx="${(120 * sc).toFixed(0)}" ry="${(32 * sc).toFixed(0)}" fill="#4a453a" opacity="0.5"/>`
  for (let i = 0; i < 5; i++)
    out += `<ellipse cx="${(p.x + (rng() - 0.5) * 90 * sc).toFixed(0)}" cy="${(p.y - rng() * 18 * sc).toFixed(0)}" rx="${((28 + rng() * 26) * sc).toFixed(0)}" ry="${((16 + rng() * 14) * sc).toFixed(0)}" fill="hsl(${[36, 92, 26][Math.floor(rng() * 3)]} 18% ${(28 + rng() * 16).toFixed(0)}%)"/>`
  const bags = Math.round(6 * density) + 2
  for (let i = 0; i < bags; i++) {
    const bx = p.x + (rng() - 0.5) * 150 * sc
    const by = p.y - rng() * 26 * sc
    const bs = (11 + rng() * 12) * sc
    out += `<path d="M ${bx.toFixed(0)} ${by.toFixed(0)} q ${(-bs * 0.7).toFixed(0)} ${(-bs).toFixed(0)} 0 ${(-bs * 1.4).toFixed(0)} q ${(bs * 0.7).toFixed(0)} ${(-bs * 0.4).toFixed(0)} ${bs.toFixed(0)} 0 q ${(bs * 0.4).toFixed(0)} ${bs.toFixed(0)} ${(-bs * 0.2).toFixed(0)} ${(bs * 1.5).toFixed(0)} Z" fill="hsl(0 0% ${(16 + rng() * 18).toFixed(0)}%)"/>`
  }
  for (let i = 0; i < Math.round(16 * density); i++) {
    const lx = p.x + (rng() - 0.4) * 220 * sc
    const ly = p.y + (rng() - 0.5) * 38 * sc
    const ls = (3 + rng() * 6) * sc
    out += `<rect x="${lx.toFixed(0)}" y="${ly.toFixed(0)}" width="${ls.toFixed(1)}" height="${(ls * 0.7).toFixed(1)}" rx="1" transform="rotate(${(rng() * 90).toFixed(0)} ${lx.toFixed(0)} ${ly.toFixed(0)})" fill="hsl(${[32, 190, 0, 48, 140, 210][Math.floor(rng() * 6)]} 40% ${(46 + rng() * 20).toFixed(0)}%)" opacity="0.92"/>`
  }
  return out
}

function water(rng: () => number): string {
  const p = proj(0.12, 0.04)
  const sc = p.scale
  const rx = 250 * sc + 40
  const ry = 74 * sc + 14
  return `
    <ellipse cx="${p.x.toFixed(0)}" cy="${p.y.toFixed(0)}" rx="${rx.toFixed(0)}" ry="${ry.toFixed(0)}" fill="#37515f" opacity="0.72"/>
    <ellipse cx="${p.x.toFixed(0)}" cy="${(p.y - ry * 0.12).toFixed(0)}" rx="${(rx * 0.82).toFixed(0)}" ry="${(ry * 0.68).toFixed(0)}" fill="#5c8090" opacity="0.55"/>
    <rect x="${(p.x - 12).toFixed(0)}" y="${(p.y - ry * 0.9).toFixed(0)}" width="24" height="${(ry * 0.9).toFixed(0)}" fill="#2e3a40" opacity="0.22"/>
    <ellipse cx="${(p.x - rx * 0.3).toFixed(0)}" cy="${(p.y - ry * 0.28).toFixed(0)}" rx="${(rx * 0.26).toFixed(0)}" ry="${(ry * 0.15).toFixed(0)}" fill="#d0e4ea" opacity="0.5"/>
    <path d="M ${(p.x - rx * 0.7).toFixed(0)} ${(p.y + ry * 0.2).toFixed(0)} q ${(rx * 0.7).toFixed(0)} ${(-ry * 0.4).toFixed(0)} ${(rx * 1.4).toFixed(0)} 0" stroke="#d7e6ec" stroke-width="2" fill="none" opacity="0.45"/>
    <path d="M ${(p.x - rx * 0.5).toFixed(0)} ${(p.y + ry * 0.5).toFixed(0)} q ${(rx * 0.5).toFixed(0)} ${(-ry * 0.3).toFixed(0)} ${rx.toFixed(0)} 0" stroke="#d7e6ec" stroke-width="1.5" fill="none" opacity="0.3"/>`
}

function repairPatches(rng: () => number): string {
  let out = ''
  for (let i = 0; i < 3; i++) {
    const p = proj(0.08 + rng() * 0.5, (rng() * 2 - 1) * 0.5)
    const w = (44 + rng() * 26) * p.scale + 8
    const h = (26 + rng() * 14) * p.scale + 5
    out += `<path d="${blob(p.x, p.y, w, h, rng, 8)}" fill="#31343a"/>`
    out += `<path d="${blob(p.x, p.y, w, h, rng, 8)}" fill="none" stroke="#1f2124" stroke-width="2" opacity="0.5"/>`
  }
  return out
}

/** A public-safety hazard: a barrier bar across the road, traffic cones and caution tape. */
function hazard(rng: () => number): string {
  const cone = (t: number, u: number) => {
    const p = proj(t, u)
    const s = p.scale
    const h = 34 * s + 8
    const w = 16 * s + 5
    return `<polygon points="${p.x.toFixed(0)},${(p.y - h).toFixed(0)} ${(p.x - w).toFixed(0)},${p.y.toFixed(0)} ${(p.x + w).toFixed(0)},${p.y.toFixed(0)}" fill="#e5601f"/>
      <rect x="${(p.x - w * 0.7).toFixed(0)}" y="${(p.y - h * 0.62).toFixed(0)}" width="${(w * 1.4).toFixed(0)}" height="${(h * 0.2).toFixed(0)}" fill="#f4f4f0"/>
      <ellipse cx="${p.x.toFixed(0)}" cy="${p.y.toFixed(0)}" rx="${(w * 1.15).toFixed(0)}" ry="${(w * 0.4).toFixed(0)}" fill="#c94e16"/>`
  }
  const bar = proj(0.1, 0)
  const barR = proj(0.1, 0.9)
  const barW = 10 * bar.scale + 3
  const tape =
    `<path d="M ${bar.x.toFixed(0)} ${(bar.y - 46 * bar.scale).toFixed(0)} L ${barR.x.toFixed(0)} ${(barR.y - 40 * barR.scale).toFixed(0)}" stroke="#f2c200" stroke-width="${barW.toFixed(0)}" stroke-dasharray="${(barW * 2).toFixed(0)} ${(barW * 1.4).toFixed(0)}"/>`
  return `${tape}
    ${cone(0.16, -0.55)}${cone(0.2, 0.1)}${cone(0.13, 0.6)}${cone(0.26, -0.2)}
    <rect x="${(bar.x - 6).toFixed(0)}" y="${(bar.y - 70 * bar.scale).toFixed(0)}" width="12" height="${(70 * bar.scale).toFixed(0)}" fill="#b8bcc2"/>
    <circle cx="${bar.x.toFixed(0)}" cy="${(bar.y - 74 * bar.scale).toFixed(0)}" r="${(7 * bar.scale + 2).toFixed(0)}" fill="${rng() > 0.5 ? '#d64545' : '#f2c200'}"/>`
}

function streetlight(on: boolean): string {
  const p = proj(0.2, 1.18)
  const sc = p.scale
  const poleH = 200 * sc + 30
  const topY = p.y - poleH
  const glow = on
    ? `<polygon points="${(p.x - 58 * sc).toFixed(0)},${topY.toFixed(0)} ${(p.x + 8 * sc).toFixed(0)},${topY.toFixed(0)} ${(p.x + 34 * sc).toFixed(0)},${p.y.toFixed(0)} ${(p.x - 150 * sc).toFixed(0)},${p.y.toFixed(0)}" fill="#f4b942" opacity="0.14" filter="url(#soft)"/>
       <circle cx="${(p.x - 44 * sc).toFixed(0)}" cy="${(topY + 6).toFixed(0)}" r="${(18 * sc + 3).toFixed(0)}" fill="#f4b942" opacity="0.45" filter="url(#soft)"/>`
    : ''
  return `${glow}
    <rect x="${(p.x - 3 * sc).toFixed(1)}" y="${topY.toFixed(1)}" width="${(6 * sc + 1.5).toFixed(1)}" height="${poleH.toFixed(1)}" fill="#3a3f45"/>
    <path d="M ${p.x.toFixed(1)} ${topY.toFixed(1)} q ${(-32 * sc).toFixed(1)} ${(-6 * sc).toFixed(1)} ${(-46 * sc).toFixed(1)} ${(18 * sc).toFixed(1)}" stroke="#3a3f45" stroke-width="${(5 * sc + 1.5).toFixed(1)}" fill="none"/>
    <rect x="${(p.x - 56 * sc).toFixed(1)}" y="${(topY + 10 * sc).toFixed(1)}" width="${(20 * sc + 4).toFixed(1)}" height="${(8 * sc + 3).toFixed(1)}" rx="2" fill="${on ? '#ffe9b0' : '#2b2f34'}"/>`
}

export interface SceneOptions {
  seed: string
  category: IssueCategory
  condition: 'issue' | 'resolved' | 'partial'
}

export function civicScene({ seed, category, condition }: SceneOptions): string {
  const rng = seededRandom(`${seed}:${category}:${condition}`)
  const clock = seededRandom(`${seed}:clock`)

  let defects = ''
  if (condition === 'issue' || condition === 'partial') {
    const strength = condition === 'partial' ? 0.45 : 1
    switch (category) {
      case 'pothole':
        defects = potholes(placeDefects(seed, 'pothole', condition, Math.max(1, Math.round(4 * strength))), rng)
        break
      case 'damaged_road': {
        const placed = placeDefects(seed, 'damaged_road', condition, Math.max(2, Math.round(3 * strength)))
        defects = cracks(placed, rng) + potholes(placed.slice(0, 2), rng)
        break
      }
      case 'garbage':
        defects = garbage(rng, strength)
        break
      case 'waterlogging':
        defects = water(rng)
        break
      case 'broken_streetlight':
        defects = ''
        break
      case 'public_safety':
        defects = hazard(rng)
        break
      default:
        defects = potholes(placeDefects(seed, 'other', condition, 2), rng) + garbage(rng, 0.4 * strength)
    }
  } else if (category === 'pothole' || category === 'damaged_road') {
    defects = repairPatches(rng)
  }

  const light =
    category === 'broken_streetlight' ? streetlight(condition === 'resolved') : ''

  const hh = String(6 + Math.floor(clock() * 14)).padStart(2, '0')
  const mm = String(Math.floor(clock() * 60)).padStart(2, '0')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${defs()}
    ${sky()}
    ${skyline(rng)}
    ${street(rng)}
    ${trees(rng)}
    ${distantCars(rng)}
    ${light}
    ${defects}
    <rect width="${W}" height="${H}" fill="url(#vig)"/>
    <rect width="${W}" height="${H}" fill="black" opacity="${condition === 'issue' ? 0.05 : 0.015}"/>
    <rect x="10" y="${H - 34}" width="212" height="22" rx="4" fill="black" opacity="0.42"/>
    <circle cx="24" cy="${H - 23}" r="4" fill="#d64545"/>
    <text x="34" y="${H - 18}" font-family="Inter, sans-serif" font-size="12" fill="#fff" opacity="0.92">CAM 04 · ${seed.slice(0, 6).toUpperCase()} · ${hh}:${mm}</text>
  </svg>`
  return encode(svg)
}

/* ------------------------------------------------------------------ */
/*  Traffic junction — a legible top-down scene drawn from the events  */
/* ------------------------------------------------------------------ */

const TW = 960
const TH = 540

// road geometry, as fractions of the frame
const RD = { xL: 0.4, xR: 0.6, yT: 0.32, yB: 0.68 }
const LANE = {
  EB: 0.585, // eastbound lane centre (lower half, cars face +x)
  WB: 0.415, // westbound lane centre (upper half, cars face -x)
  SB: 0.545, // southbound lane centre (right half, cars face +y)
  NB: 0.455, // northbound lane centre (left half, cars face -y)
}
const STOP_W = 0.375 // west stop line
const STOP_E = 0.625 // east stop line

type Dir = 'E' | 'W' | 'N' | 'S'
type SlotKind = 'lane' | 'stopline' | 'kerb'

export interface JunctionSlot {
  cx: number
  cy: number
  dir: Dir
  kind: SlotKind
}

/** Fixed spots around the junction. analyzeTraffic pins each event to one so the
 *  scene and the bounding boxes always line up. */
export const JUNCTION_SLOTS: JunctionSlot[] = [
  { cx: 0.14, cy: LANE.EB, dir: 'E', kind: 'lane' },
  { cx: STOP_W - 0.02, cy: LANE.EB, dir: 'E', kind: 'stopline' },
  { cx: 0.74, cy: LANE.EB, dir: 'E', kind: 'lane' },
  { cx: 0.88, cy: LANE.WB, dir: 'W', kind: 'lane' },
  { cx: STOP_E + 0.02, cy: LANE.WB, dir: 'W', kind: 'stopline' },
  { cx: 0.26, cy: LANE.WB, dir: 'W', kind: 'lane' },
  { cx: LANE.SB, cy: 0.12, dir: 'S', kind: 'lane' },
  { cx: LANE.NB, cy: 0.88, dir: 'N', kind: 'lane' },
  { cx: 0.82, cy: 0.2, dir: 'E', kind: 'kerb' },
  { cx: 0.18, cy: 0.82, dir: 'E', kind: 'kerb' },
]

export type SceneVehicleClass = 'motorcycle' | 'car' | 'truck' | 'bus' | 'auto_rickshaw'

/** One tracked vehicle to draw: compliant (green) or a confirmed violation (red). */
export interface SceneVehicle {
  vclass: SceneVehicleClass
  /** fractions of the frame, 0..1 (identical to the bounding box) */
  box: { x: number; y: number; w: number; h: number }
  status: 'compliant' | 'violation'
  violation?: ViolationType
  /** ANPR string to stamp on the plate in-frame — must match the analysis read */
  plate?: string
}

const ROT: Record<Dir, number> = { E: 0, W: 180, S: 90, N: -90 }
const CAR_COLORS = ['#2e7d9a', '#dfe3e6', '#3ba55d', '#b0b7c0', '#c0453f']

/** Recognisable top-down car, centred at the origin, nose toward +x. */
function carTop(len: number, color: string): string {
  const w = len * 0.52
  return `
    <rect x="${(-len / 2).toFixed(1)}" y="${(-w / 2).toFixed(1)}" width="${len.toFixed(1)}" height="${w.toFixed(1)}" rx="${(w * 0.32).toFixed(1)}" fill="${color}"/>
    <rect x="${(-len * 0.3).toFixed(1)}" y="${(-w / 2).toFixed(1)}" width="${(len * 0.52).toFixed(1)}" height="${w.toFixed(1)}" fill="#000" opacity="0.17"/>
    <path d="M ${(len * 0.05).toFixed(1)} ${(-w * 0.42).toFixed(1)} L ${(len * 0.24).toFixed(1)} ${(-w * 0.28).toFixed(1)} L ${(len * 0.24).toFixed(1)} ${(w * 0.28).toFixed(1)} L ${(len * 0.05).toFixed(1)} ${(w * 0.42).toFixed(1)} Z" fill="#e2eff5"/>
    <path d="M ${(-len * 0.3).toFixed(1)} ${(-w * 0.36).toFixed(1)} L ${(-len * 0.42).toFixed(1)} ${(-w * 0.24).toFixed(1)} L ${(-len * 0.42).toFixed(1)} ${(w * 0.24).toFixed(1)} L ${(-len * 0.3).toFixed(1)} ${(w * 0.36).toFixed(1)} Z" fill="#c6d9e2" opacity="0.8"/>
    <rect x="${(len * 0.42).toFixed(1)}" y="${(-w / 2 + 2).toFixed(1)}" width="4" height="5" rx="1.5" fill="#fff3cf"/>
    <rect x="${(len * 0.42).toFixed(1)}" y="${(w / 2 - 7).toFixed(1)}" width="4" height="5" rx="1.5" fill="#fff3cf"/>`
}

/** Top-down two-wheeler with a rider, centred at the origin, nose toward +x.
 *  Long and thin with wheels at the ends so it never reads as a car.
 *  helmet=false draws a bare (skin tone) head — the "no helmet" case. */
function bikeTop(helmet = false): string {
  const jacket = '#39424c'
  const head = helmet
    ? // a smooth one-colour dome with a visor slot — clearly a helmet
      `<circle cx="7" cy="0" r="6" fill="#2f6d8c"/>
       <circle cx="7" cy="0" r="6" fill="none" stroke="#0d1418" stroke-width="1.3"/>
       <rect x="10.4" y="-3.4" width="3.4" height="6.8" rx="1.3" fill="#0d1418"/>
       <ellipse cx="4.6" cy="-2.2" rx="2.4" ry="1.4" fill="#ffffff" opacity="0.35"/>`
    : // bare head: a large skin face toward the front, dark hair over the back of
      // the crown with tufts poking past the outline so it never reads as a helmet
      `<circle cx="7" cy="0" r="5.4" fill="#e0a877"/>
       <path d="M7 -5.4 A5.4 5.4 0 0 0 7 5.4 A5.4 5.4 0 0 0 2.4 2.7 A6 6 0 0 1 2.4 -2.7 A5.4 5.4 0 0 0 7 -5.4 Z" fill="#3a2415"/>
       <circle cx="2.6" cy="-4.4" r="1.7" fill="#3a2415"/>
       <circle cx="2.6" cy="4.4" r="1.7" fill="#3a2415"/>
       <circle cx="1" cy="0" r="1.9" fill="#3a2415"/>
       <line x1="4.5" y1="-3.6" x2="4.5" y2="3.6" stroke="#2a1a0e" stroke-width="0.8"/>
       <circle cx="9.6" cy="0" r="1" fill="#9a6a44"/>`
  return `
    <rect x="-18" y="-2" width="38" height="4" rx="1.6" fill="#15171a"/>
    <rect x="16" y="-6" width="6" height="12" rx="2" fill="#0d0e10"/>
    <rect x="-22" y="-5.5" width="6" height="11" rx="2" fill="#0d0e10"/>
    <ellipse cx="-4" cy="0" rx="10" ry="7.5" fill="${jacket}"/>
    <rect x="0" y="-9.5" width="10" height="3.4" rx="1.6" fill="${jacket}"/>
    <rect x="0" y="6.1" width="10" height="3.4" rx="1.6" fill="${jacket}"/>
    ${head}`
}

/** A CCTV-style zoom crop that spells out the "no helmet" call: a front view of
 *  the rider's head and shoulders with hair and face clearly visible, and the
 *  missing helmet drawn as a dashed outline with a red strike. Top-down alone is
 *  ambiguous, so review consoles show a crop like this. */
const NHI_W = 96
const NHI_H = 74
function noHelmetInset(cx: number, cy: number): string {
  const hw = NHI_W / 2
  const hh = NHI_H / 2
  return `<g transform="translate(${cx.toFixed(0)} ${cy.toFixed(0)})">
    <rect x="${-hw}" y="${-hh}" width="${NHI_W}" height="${NHI_H}" rx="7" fill="#11141a" stroke="#f4b942" stroke-width="2"/>
    <rect x="${-hw + 4}" y="${-hh + 4}" width="${NHI_W - 8}" height="${NHI_H - 8}" rx="4" fill="#222932"/>
    <path d="M-23 ${hh - 6} Q0 ${hh - 26} 23 ${hh - 6} L23 ${hh - 4} L-23 ${hh - 4} Z" fill="#39424c"/>
    <rect x="-5" y="7" width="10" height="10" fill="#e0a877"/>
    <ellipse cx="0" cy="-6" rx="12.5" ry="13.5" fill="#e0a877"/>
    <circle cx="-12.5" cy="-4" r="2.4" fill="#d99a68"/>
    <circle cx="12.5" cy="-4" r="2.4" fill="#d99a68"/>
    <path d="M-12.5 -7 C-13.5 -25 13.5 -25 12.5 -7 C6.5 -17 -6.5 -17 -12.5 -7 Z" fill="#3a2415"/>
    <circle cx="-4.6" cy="-5" r="1.5" fill="#241a12"/>
    <circle cx="4.6" cy="-5" r="1.5" fill="#241a12"/>
    <path d="M-8 1 Q0 4 8 1" stroke="#8a5a38" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <path d="M-16.5 -6 A16.5 16 0 0 1 16.5 -6" fill="none" stroke="#d64545" stroke-width="2.6" stroke-dasharray="4 3"/>
    <line x1="-15" y1="-19" x2="16" y2="5" stroke="#d64545" stroke-width="3.2" stroke-linecap="round"/>
  </g>`
}

export function slotToBox(s: JunctionSlot): { x: number; y: number; w: number; h: number } {
  const horiz = s.dir === 'E' || s.dir === 'W'
  const w = horiz ? 0.13 : 0.075
  const h = horiz ? 0.1 : 0.14
  return { x: s.cx - w / 2, y: s.cy - h / 2, w, h }
}

function defaultVehicles(): SceneVehicle[] {
  const used = new Set<number>()
  const take = (prefer: SlotKind) => {
    let idx = JUNCTION_SLOTS.findIndex((s, i) => !used.has(i) && s.kind === prefer)
    if (idx < 0) idx = JUNCTION_SLOTS.findIndex((_, i) => !used.has(i))
    used.add(idx)
    return idx
  }
  const vio: SceneVehicle[] = (
    [
      ['wrong_side', 'lane'],
      ['helmet', 'lane'],
      ['signal_jump', 'stopline'],
      ['illegal_parking', 'kerb'],
    ] as [ViolationType, SlotKind][]
  ).map(([type, prefer]) => ({
    vclass: type === 'helmet' ? 'motorcycle' : 'car',
    box: slotToBox(JUNCTION_SLOTS[take(prefer)]),
    status: 'violation',
    violation: type,
  }))
  const comp: SceneVehicle[] = []
  for (let i = 0; i < JUNCTION_SLOTS.length && comp.length < 4; i++) {
    if (used.has(i)) continue
    used.add(i)
    comp.push({
      vclass: i % 3 === 0 ? 'motorcycle' : i % 3 === 1 ? 'car' : 'auto_rickshaw',
      box: slotToBox(JUNCTION_SLOTS[i]),
      status: 'compliant',
    })
  }
  return [...vio, ...comp]
}

/** Top-down body for a compliant vehicle, by class. Nose toward +x. */
function vehicleShape(vclass: SceneVehicleClass, horiz: boolean, color: string): string {
  if (vclass === 'motorcycle') return `<g transform="scale(1.5)">${bikeTop(true)}</g>`
  const len =
    vclass === 'bus' ? (horiz ? 104 : 78) : vclass === 'truck' ? (horiz ? 92 : 70) : vclass === 'auto_rickshaw' ? (horiz ? 50 : 40) : horiz ? 66 : 52
  return carTop(len, vclass === 'auto_rickshaw' ? '#e0b23a' : color)
}

export function trafficScene(
  seed: string,
  vehicles?: SceneVehicle[],
  durationSeconds?: number,
): string {
  const fleet = vehicles && vehicles.length ? vehicles : defaultVehicles()
  const vios = fleet.filter((v) => v.status === 'violation' && v.violation)
  const compliant = fleet.filter((v) => v.status === 'compliant')
  const loop = durationSeconds ? Math.max(8, Math.min(30, durationSeconds)) : 0

  const xL = RD.xL * TW
  const xR = RD.xR * TW
  const yT = RD.yT * TH
  const yB = RD.yB * TH
  const midX = TW / 2
  const midY = TH / 2

  // --- static junction ------------------------------------------------
  const blocks = `
    <rect width="${TW}" height="${TH}" fill="#3c424a"/>
    <rect x="16" y="16" width="${xL - 40}" height="${yT - 40}" rx="8" fill="#59616d"/>
    <rect x="${xR + 24}" y="16" width="${TW - xR - 40}" height="${yT - 40}" rx="8" fill="#59616d"/>
    <rect x="16" y="${yB + 24}" width="${xL - 40}" height="${TH - yB - 40}" rx="8" fill="#59616d"/>
    <rect x="${xR + 24}" y="${yB + 24}" width="${TW - xR - 40}" height="${TH - yB - 40}" rx="8" fill="#59616d"/>`

  const carriageways = `
    <rect x="0" y="${yT}" width="${TW}" height="${yB - yT}" fill="#54595f"/>
    <rect x="${xL}" y="0" width="${xR - xL}" height="${TH}" fill="#54595f"/>
    <rect x="${xL}" y="${yT}" width="${xR - xL}" height="${yB - yT}" fill="#5d636b"/>`

  const centreLines = `
    <rect x="0" y="${midY - 1.5}" width="${TW}" height="3" fill="#f4b942" opacity="0.85"/>
    <rect x="${midX - 1.5}" y="0" width="3" height="${TH}" fill="#f4b942" opacity="0.85"/>`

  // lane dividers on each approach (dashed white)
  const dHoriz = (y: number, from: number, to: number) =>
    Array.from({ length: 40 }, (_, i) => from + i * 26)
      .filter((x) => x < to)
      .map((x) => `<rect x="${x}" y="${y - 1.5}" width="15" height="3" fill="#e9ecef" opacity="0.55"/>`)
      .join('')
  const dVert = (x: number, from: number, to: number) =>
    Array.from({ length: 24 }, (_, i) => from + i * 26)
      .filter((y) => y < to)
      .map((y) => `<rect x="${x - 1.5}" y="${y}" width="3" height="15" fill="#e9ecef" opacity="0.55"/>`)
      .join('')
  const lanes = `
    ${dHoriz(TH * (LANE.EB + LANE.WB) / 2, 0, xL - 30)}
    ${dHoriz(TH * (LANE.EB + LANE.WB) / 2, xR + 30, TW)}
    ${dVert(TW * (LANE.SB + LANE.NB) / 2, 0, yT - 30)}
    ${dVert(TW * (LANE.SB + LANE.NB) / 2, yB + 30, TH)}`

  // large flow arrows so lane direction is obvious
  const arrow = (x: number, y: number, dir: Dir, sc = 1) => {
    const p =
      dir === 'E'
        ? `M0 ${-14 * sc} L${20 * sc} 0 L0 ${14 * sc}`
        : dir === 'W'
          ? `M0 ${-14 * sc} L${-20 * sc} 0 L0 ${14 * sc}`
          : dir === 'S'
            ? `M${-14 * sc} 0 L0 ${20 * sc} L${14 * sc} 0`
            : `M${-14 * sc} 0 L0 ${-20 * sc} L${14 * sc} 0`
    return `<path d="${p}" transform="translate(${x} ${y})" stroke="#ffffff" stroke-width="${7 * sc}" fill="none" opacity="0.13" stroke-linecap="round" stroke-linejoin="round"/>`
  }
  const flow = `
    ${arrow(TW * 0.14, TH * LANE.EB, 'E')}${arrow(TW * 0.78, TH * LANE.EB, 'E')}
    ${arrow(TW * 0.22, TH * LANE.WB, 'W')}${arrow(TW * 0.86, TH * LANE.WB, 'W')}
    ${arrow(TW * LANE.SB, TH * 0.14, 'S', 0.8)}${arrow(TW * LANE.NB, TH * 0.86, 'N', 0.8)}`

  // zebra crossings + stop lines on the west and east approaches
  const zebra = (x0: number) =>
    Array.from({ length: 6 }, (_, i) => `<rect x="${x0 + i * 13}" y="${yT + 8}" width="8" height="${yB - yT - 16}" fill="#e9ecef" opacity="0.75"/>`).join('')
  const stops = `
    ${zebra(xL - 62)}${zebra(xR + 14)}
    <rect x="${xL - 70}" y="${yT}" width="6" height="${yB - yT}" fill="#e9ecef" opacity="0.9"/>
    <rect x="${xR + 64}" y="${yT}" width="6" height="${yB - yT}" fill="#e9ecef" opacity="0.9"/>`

  // signal head, red lamp lit
  const signal = `
    <rect x="${xL - 108}" y="${yT - 104}" width="40" height="88" rx="9" fill="#15171a"/>
    <circle cx="${xL - 88}" cy="${yT - 82}" r="10" fill="#d64545"/>
    <circle cx="${xL - 88}" cy="${yT - 58}" r="10" fill="#4a3f24"/>
    <circle cx="${xL - 88}" cy="${yT - 34}" r="10" fill="#2a4a33"/>
    <rect x="${xL - 92}" y="${yT - 16}" width="8" height="${yB - yT + 20}" fill="#2b2f34"/>`

  // helper: infer travel direction from a box centre
  const dirAt = (px: number, py: number): Dir => {
    const inVert = px > xL && px < xR
    const inHoriz = py > yT && py < yB
    return inVert && !inHoriz ? (py < midY ? 'S' : 'N') : py < midY ? 'W' : 'E'
  }

  // --- compliant vehicles: detected, tracked, and cleared by the rule engine
  const compliantMarks = compliant
    .map((v, i) => {
      const px = (v.box.x + v.box.w / 2) * TW
      const py = (v.box.y + v.box.h / 2) * TH
      const laneDir = dirAt(px, py)
      const horiz = laneDir === 'E' || laneDir === 'W'
      const hw = horiz ? 46 : 28
      const hh = horiz ? 28 : 46
      const box = `<rect x="${(px - hw).toFixed(0)}" y="${(py - hh).toFixed(0)}" width="${hw * 2}" height="${hh * 2}" rx="6" fill="#3ba55d" fill-opacity="0.08" stroke="#3ba55d" stroke-width="2" stroke-opacity="0.75"/>`
      const shape = vehicleShape(v.vclass, horiz, CAR_COLORS[i % CAR_COLORS.length])
      const check = `<g transform="translate(${px.toFixed(0)} ${(py - hh - 9).toFixed(0)})"><circle r="7.5" fill="#2f8659"/><path d="M-3.2 0 L-1 2.6 L3.6 -3" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`
      return `${box}<g transform="translate(${px.toFixed(0)} ${py.toFixed(0)}) rotate(${ROT[laneDir]})">${shape}</g>${check}`
    })
    .join('')

  // a slow scan line so the still reads as "analysed footage", without implying
  // that the flagged (stationary) vehicles are moving
  const scan = loop
    ? `<style>@keyframes scan{0%{transform:translateY(${yT - 30}px);opacity:0}12%{opacity:0.5}88%{opacity:0.5}100%{transform:translateY(${yB + 30}px);opacity:0}}</style>
       <g style="animation:scan 3.2s ease-in-out infinite"><rect x="0" y="-2" width="${TW}" height="4" fill="#7fd4e6"/><rect x="0" y="-16" width="${TW}" height="32" fill="#7fd4e6" opacity="0.12"/></g>`
    : ''

  // --- one vehicle per CONFIRMED violation, each with a red reticle + label ---
  const marks = vios
    .map((v) => {
      const vt = v.violation as ViolationType
      const px = (v.box.x + v.box.w / 2) * TW
      const py = (v.box.y + v.box.h / 2) * TH
      const inVert = px > xL && px < xR
      const inHoriz = py > yT && py < yB
      const laneDir: Dir = inVert && !inHoriz ? (py < midY ? 'S' : 'N') : py < midY ? 'W' : 'E'
      const horiz = laneDir === 'E' || laneDir === 'W'

      let vehicle = ''
      let tint = '#d64545'
      let rot = ROT[laneDir]
      let cue = '' // drawn in world coordinates, relative to (px, py)

      // normal flow vector of this lane (unit-ish), so cues can face it
      const fx = laneDir === 'E' ? 1 : laneDir === 'W' ? -1 : 0
      const fy = laneDir === 'S' ? 1 : laneDir === 'N' ? -1 : 0

      if (vt === 'helmet') {
        tint = '#f4b942'
        // a rider on a two wheeler with a bare (helmet-less) head, scaled up so it reads
        vehicle = `<g transform="scale(1.9)">${bikeTop(false)}</g>`
        // plus a zoom-crop inset that makes the "no helmet" call unambiguous
        const gap = (horiz ? 36 : 54) + 12
        let iy = py - gap - NHI_H / 2
        if (iy - NHI_H / 2 < 8) iy = py + gap + NHI_H / 2 + 12 // flip below if it would clip the top
        const ix = Math.max(NHI_W / 2 + 6, Math.min(TW - NHI_W / 2 - 6, px))
        const anchorY = iy < py ? iy + NHI_H / 2 : iy - NHI_H / 2
        cue = `<line x1="${ix.toFixed(0)}" y1="${anchorY.toFixed(0)}" x2="${px.toFixed(0)}" y2="${py.toFixed(0)}" stroke="#f4b942" stroke-width="1.5" stroke-dasharray="3 2" opacity="0.9"/>${noHelmetInset(ix, iy)}`
      } else if (vt === 'wrong_side') {
        rot = ROT[laneDir] + 180 // the car faces against its own lane
        vehicle = carTop(horiz ? 84 : 66, '#c74848')
        // red arrow above the car, pointing the wrong way it is going
        const ax = px - fx * 40
        const ay = py - fy * 40 - (horiz ? 30 : 0)
        const tip = `${(ax - fx * 16).toFixed(0)} ${(ay - fy * 16).toFixed(0)}`
        const perp = horiz ? [0, 9] : [9, 0]
        cue = `<path d="M${(ax + fx * 16).toFixed(0)} ${(ay + fy * 16).toFixed(0)} L${tip} M${(ax - fx * 6 - perp[0]).toFixed(0)} ${(ay - fy * 6 - perp[1]).toFixed(0)} L${tip} L${(ax - fx * 6 + perp[0]).toFixed(0)} ${(ay - fy * 6 + perp[1]).toFixed(0)}" stroke="#d64545" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
      } else if (vt === 'illegal_parking') {
        tint = '#f4b942'
        rot = ROT[laneDir] + (px > midX ? 24 : -24)
        vehicle = carTop(72, '#8a94a0')
        // yellow kerb hatching under the car
        cue = Array.from({ length: 6 }, (_, i) => `<line x1="${(px - 34 + i * 13).toFixed(0)}" y1="${(py + 30).toFixed(0)}" x2="${(px - 34 + i * 13 + 10).toFixed(0)}" y2="${(py + 20).toFixed(0)}" stroke="#f4b942" stroke-width="3"/>`).join('')
      } else if (vt === 'signal_jump' || vt === 'stop_line') {
        // the nose of the car is right on the stop line (a marginal cross)
        vehicle = carTop(horiz ? 84 : 66, '#c74848')
        const sx = px + fx * 34
        const sy = py + fy * 34
        cue = horiz
          ? `<rect x="${(sx - 3).toFixed(0)}" y="${(py - 27).toFixed(0)}" width="7" height="54" fill="#d64545"/>`
          : `<rect x="${(px - 27).toFixed(0)}" y="${(sy - 3).toFixed(0)}" width="54" height="7" fill="#d64545"/>`
      } else if (vt === 'zebra_blocking') {
        tint = '#f4b942'
        vehicle = carTop(horiz ? 80 : 62, '#c74848')
        // white crossing bars under the car
        cue = Array.from({ length: 5 }, (_, i) =>
          horiz
            ? `<rect x="${(px - 30 + i * 15).toFixed(0)}" y="${(py - 34).toFixed(0)}" width="8" height="68" fill="#e9ecef" opacity="0.8"/>`
            : `<rect x="${(px - 34).toFixed(0)}" y="${(py - 30 + i * 15).toFixed(0)}" width="68" height="8" fill="#e9ecef" opacity="0.8"/>`,
        ).join('')
      } else if (vt === 'no_entry') {
        vehicle = carTop(horiz ? 80 : 62, '#c74848')
        cue = `<g transform="translate(${px.toFixed(0)} ${(py - (horiz ? 42 : 48)).toFixed(0)})"><circle r="11" fill="#d64545"/><rect x="-7" y="-2.5" width="14" height="5" rx="1" fill="#fff"/></g>`
      } else if (vt === 'illegal_uturn') {
        vehicle = carTop(horiz ? 80 : 62, '#c74848')
        cue = `<g transform="translate(${px.toFixed(0)} ${(py - (horiz ? 40 : 46)).toFixed(0)})"><path d="M-9 8 L-9 -3 A9 9 0 0 1 9 -3 L9 8" fill="none" stroke="#d64545" stroke-width="4" stroke-linecap="round"/><path d="M4 6 L9 10 L14 6" fill="none" stroke="#d64545" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>`
      } else {
        // generic marker: a flagged vehicle plus a small warning badge
        tint = '#f4b942'
        vehicle = carTop(horiz ? 80 : 62, '#8a94a0')
        cue = `<g transform="translate(${px.toFixed(0)} ${(py - (horiz ? 42 : 48)).toFixed(0)})"><path d="M0 -11 L11 8 L-11 8 Z" fill="#f4b942" stroke="#1b1d20" stroke-width="1.5" stroke-linejoin="round"/><rect x="-1.4" y="-4" width="2.8" height="7" rx="1.2" fill="#1b1d20"/><circle cx="0" cy="5.2" r="1.5" fill="#1b1d20"/></g>`
      }

      const hw = horiz ? 54 : 36
      const hh = horiz ? 36 : 54
      const halo = `<rect x="${(px - hw).toFixed(0)}" y="${(py - hh).toFixed(0)}" width="${hw * 2}" height="${hh * 2}" rx="12" fill="${tint}" opacity="0.22" stroke="${tint}" stroke-width="2" stroke-opacity="0.55"/>`

      // label chip, unrotated, just below the box (or above if near the bottom)
      const chipAbove = py + hh + 6 > TH - 24
      const text = VIOLATION_META[vt].label.toUpperCase()
      const cw = text.length * 6.4 + 14
      const ty = chipAbove ? py - hh - 20 : py + hh + 4
      const chip = `<g transform="translate(${(px - cw / 2).toFixed(0)} ${ty.toFixed(0)})"><rect width="${cw.toFixed(0)}" height="16" rx="3" fill="${tint}"/><text x="${(cw / 2).toFixed(0)}" y="11.5" text-anchor="middle" font-family="Inter,sans-serif" font-size="9.5" font-weight="700" fill="#1b1d20">${text}</text></g>`

      // number plate stamped in-frame — the SAME string the analysis reports, so
      // the ANPR read on the card always matches what's visible here
      let plateTag = ''
      if (v.plate) {
        const pnum = v.plate
        const indW = 12
        const pw = pnum.length * 6.6 + 16 + indW
        const pyy = chipAbove ? ty - 19 : ty + 18
        plateTag = `<g transform="translate(${(px - pw / 2).toFixed(0)} ${pyy.toFixed(0)})">
          <rect width="${pw.toFixed(0)}" height="16" rx="2.5" fill="#f6f6f1" stroke="#14161a" stroke-width="1.1"/>
          <rect width="${indW}" height="16" rx="2.5" fill="#1a3a8f"/>
          <text x="${(indW / 2).toFixed(1)}" y="10.5" text-anchor="middle" font-family="Inter,sans-serif" font-size="4.4" font-weight="700" fill="#ffffff">IND</text>
          <text x="${(indW + (pw - indW) / 2).toFixed(1)}" y="12" text-anchor="middle" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="9" font-weight="700" letter-spacing="0.6" fill="#111111">${pnum}</text>
        </g>`
      }

      return `${halo}<g transform="translate(${px.toFixed(0)} ${py.toFixed(0)}) rotate(${rot})">${vehicle}</g>${cue}${chip}${plateTag}`
    })
    .join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${TH}" viewBox="0 0 ${TW} ${TH}">
    ${blocks}${carriageways}${stops}${lanes}${centreLines}${flow}${signal}
    ${compliantMarks}
    ${marks}
    ${scan}
    <rect width="${TW}" height="${TH}" fill="#000" opacity="0.03"/>
    <rect x="14" y="${TH - 32}" width="212" height="22" rx="4" fill="#000" opacity="0.42"/>
    <text x="22" y="${TH - 17}" font-family="Inter,sans-serif" font-size="12" fill="#fff">JUNCTION CAM · ${seed.slice(0, 6).toUpperCase()}</text>
  </svg>`
  return encode(svg)
}

/** Static single frame — used for list thumbnails. */
export function trafficPoster(seed: string, vehicles?: SceneVehicle[]): string {
  return trafficScene(seed, vehicles)
}

/** The player frame — same scene, with the scan sweep. */
export function trafficClip(
  seed: string,
  vehicles: SceneVehicle[],
  durationSeconds: number,
): string {
  return trafficScene(seed, vehicles, durationSeconds)
}
