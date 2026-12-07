import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DISC } from './shapes'
import { css, mix, type Palette } from './palette'

/**
 * The miniature city that lives inside the iris: real 3D skyline blocks with lit windows, a winding road, lamps and a
 * few moving lights. It is composed to match the logo (tall spired tower left of centre, a lower roofed tower beside
 * it, the sun behind, the road sweeping in from the bottom) but is genuine geometry, so it shows true parallax as the
 * sculpture turns. The ground tilts up and away like a hillside seen from above, which is what gives the road its
 * perspective without tilting the whole camera.
 */
const R = DISC.r
const GROUND = { yFar: -0.58, zFar: -0.5, slope: 0.575 }
const baseY = (z: number) => (z >= GROUND.zFar ? GROUND.yFar - (z - GROUND.zFar) * GROUND.slope : GROUND.yFar)
const zOfY = (y: number) => GROUND.zFar - (y - GROUND.yFar) / GROUND.slope

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const COLS = 8
const ROWS = 16
const CELL = 16
const TILE_W = 0.56
const TILE_H = 1.12

/** a window pattern: the facade colour map and a matching emissive map (only the lit windows glow) */
function windowTextures(p: Palette) {
  const w = COLS * CELL
  const h = ROWS * CELL
  const face = document.createElement('canvas')
  const glow = document.createElement('canvas')
  face.width = glow.width = w
  face.height = glow.height = h
  const f = face.getContext('2d')!
  const g = glow.getContext('2d')!
  const body = mix(p.deep, p.forest, 0.55)
  const dark = mix(body, p.canvas, 0.35)
  f.fillStyle = css(body)
  f.fillRect(0, 0, w, h)
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  const r = rng(7)
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const x = col * CELL + 4
      const y = row * CELL + 4
      const lit = r() < 0.36
      f.fillStyle = css(dark)
      f.fillRect(x, y, 8, 9)
      if (lit) {
        const a = 0.55 + 0.45 * r()
        f.fillStyle = css(p.champagne, a)
        f.fillRect(x, y, 8, 9)
        g.fillStyle = css(p.champagne, a)
        g.fillRect(x, y, 8, 9)
      }
    }
  }
  const map = new THREE.CanvasTexture(face)
  const emissive = new THREE.CanvasTexture(glow)
  for (const t of [map, emissive]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
  }
  return { map, emissive }
}

function skyTexture(p: Palette) {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 256
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 256, 0, 0) // bottom -> top
  g.addColorStop(0, css(p.deep))
  g.addColorStop(0.26, css(mix(p.forest, p.champagne, 0.1)))
  g.addColorStop(0.31, css(mix(p.forest, p.champagne, 0.34)))
  g.addColorStop(0.46, css(mix(p.forest, p.deep, 0.35)))
  g.addColorStop(1, css(mix(p.deep, p.canvas, 0.55)))
  x.fillStyle = g
  x.fillRect(0, 0, 4, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function glowTexture(color: THREE.Color, core = 0.9) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, css(color, core))
  g.addColorStop(0.18, css(color, core * 0.55))
  g.addColorStop(0.5, css(color, core * 0.14))
  g.addColorStop(1, css(color, 0))
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** a box whose side faces carry the window pattern at a constant real-world scale; roofs use a plain facade texel */
function block(w: number, h: number, d: number, x: number, y0: number, z: number, r: () => number, tint: number) {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.attributes.uv as THREE.BufferAttribute
  const offU = Math.floor(r() * COLS) / COLS
  const offV = Math.floor(r() * ROWS) / ROWS
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i
      if (f === 2 || f === 3) {
        uv.setXY(k, 0.012, 0.99)
        continue
      }
      const extent = f < 2 ? d : w
      uv.setXY(k, (uv.getX(k) * extent) / TILE_W + offU, (uv.getY(k) * h) / TILE_H + offV)
    }
  }
  const n = g.attributes.position.count
  const col = new Float32Array(n * 3).fill(tint)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.translate(x, y0 + h / 2, z)
  return g
}

interface B {
  x: number
  z: number
  w: number
  d: number
  top: number
  spire?: number // extra height of a thin mast
  step?: { w: number; top: number } // a narrower crown block
}

const MAIN: B[] = [
  { x: -0.13, z: -0.38, w: 0.25, d: 0.25, top: 0.6, spire: 0.3 },
  { x: -0.44, z: -0.32, w: 0.2, d: 0.22, top: 0.36 },
  { x: -0.68, z: -0.27, w: 0.26, d: 0.24, top: 0.04 },
  { x: -0.95, z: -0.2, w: 0.26, d: 0.24, top: -0.16 },
  { x: 0.2, z: -0.36, w: 0.3, d: 0.26, top: 0.36, step: { w: 0.18, top: 0.5 } },
  { x: 0.5, z: -0.42, w: 0.17, d: 0.2, top: 0.16 },
  { x: 0.7, z: -0.46, w: 0.24, d: 0.24, top: 0.04 },
  { x: 0.96, z: -0.46, w: 0.24, d: 0.24, top: -0.1 },
  { x: 1.16, z: -0.46, w: 0.2, d: 0.22, top: -0.26 },
]
const NEAR: B[] = [
  { x: -1.08, z: 0.12, w: 0.3, d: 0.3, top: -0.5 },
  { x: -0.8, z: 0.34, w: 0.22, d: 0.24, top: -0.84 },
  { x: 1.04, z: 0.14, w: 0.3, d: 0.3, top: -0.62 },
  { x: 0.8, z: 0.36, w: 0.2, d: 0.22, top: -0.9 },
]
const HAZE: B[] = [
  { x: -1.0, z: -0.85, w: 0.22, d: 0.2, top: 0.14 },
  { x: -0.78, z: -0.82, w: 0.18, d: 0.2, top: -0.06 },
  { x: -0.55, z: -0.8, w: 0.17, d: 0.2, top: 0.2 },
  { x: -0.3, z: -0.8, w: 0.16, d: 0.2, top: 0.3 },
  { x: 0.06, z: -0.8, w: 0.2, d: 0.2, top: 0.2 },
  { x: 0.42, z: -0.8, w: 0.17, d: 0.2, top: 0.32 },
  { x: 0.84, z: -0.8, w: 0.2, d: 0.2, top: 0.04 },
  { x: 1.06, z: -0.8, w: 0.17, d: 0.2, top: 0.2 },
]

/** keep every roof inside the iris circle */
function clampTop(b: B, top: number) {
  const dx = Math.abs(b.x - DISC.x) + b.w / 2
  const lim = DISC.y + Math.sqrt(Math.max(0, (R - 0.05) ** 2 - dx * dx))
  return Math.min(top, lim)
}

function ribbon(
  pts: (s: number) => { x: number; y: number; nx: number; ny: number },
  width: (s: number) => number,
  s0: number,
  s1: number,
  lateral: (s: number) => number,
  lift: number,
  steps = 56,
  fade?: (s: number) => number,
) {
  const pos: number[] = []
  const col: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= steps; i++) {
    const s = s0 + ((s1 - s0) * i) / steps
    const c = pts(s)
    const w = width(s) / 2
    const l = lateral(s)
    for (const side of [-1, 1]) {
      const off = l + side * w
      const x = c.x + c.nx * off
      const y = c.y + c.ny * off
      pos.push(x, y, zOfY(y) + lift)
      col.push(1, 1, 1, fade ? fade(s) : 1)
    }
  }
  for (let i = 0; i < steps; i++) {
    const a = i * 2
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export interface City {
  group: THREE.Group
  update(t: number, intro: number): void
  dispose(): void
}

export function buildCity(p: Palette): City {
  const group = new THREE.Group()
  const disposables: { dispose(): void }[] = []
  const track = <T extends { dispose(): void }>(o: T) => (disposables.push(o), o)
  const add = (m: THREE.Object3D) => (group.add(m), m)

  // ---- the volume: sky, sun, and a dark wall so the diorama never shows a void when it turns ----
  const sky = track(skyTexture(p))
  const skyDisc = new THREE.Mesh(track(new THREE.CircleGeometry(R + 0.04, 72)), track(new THREE.MeshBasicMaterial({ map: sky })))
  skyDisc.position.set(DISC.x, DISC.y, -1)
  add(skyDisc)

  const wallGeo = track(new THREE.CylinderGeometry(R + 0.04, R + 0.04, 1.4, 72, 1, true))
  wallGeo.rotateX(Math.PI / 2)
  const wall = add(new THREE.Mesh(wallGeo, track(new THREE.MeshBasicMaterial({ color: mix(p.deep, p.canvas, 0.45), side: THREE.BackSide })))) as THREE.Mesh
  wall.position.set(DISC.x, DISC.y, -0.3)

  const sunTex = track(glowTexture(p.champagne, 0.95))
  const sun = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.5, 1.5)),
    track(new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })),
  )
  sun.position.set(0.42, 0.4, -0.96)
  add(sun)
  const sunDisc = new THREE.Mesh(track(new THREE.CircleGeometry(0.34, 48)), track(new THREE.MeshBasicMaterial({ color: mix(p.champagne, p.forest, 0.35), transparent: true, opacity: 0.8 })))
  sunDisc.position.set(0.42, 0.4, -0.95)
  add(sunDisc)

  // ---- buildings ----
  const tex = windowTextures(p)
  track(tex.map)
  track(tex.emissive)
  const r = rng(11)
  const mainMat = track(
    new THREE.MeshStandardMaterial({
      map: tex.map,
      emissiveMap: tex.emissive,
      emissive: p.champagne,
      emissiveIntensity: 1.5,
      vertexColors: true,
      roughness: 0.5,
      metalness: 0.3,
    }),
  )
  const hazeMat = track(new THREE.MeshStandardMaterial({ color: mix(p.forest, p.champagne, 0.16), roughness: 1, metalness: 0, emissive: mix(p.forest, p.champagne, 0.1), emissiveIntensity: 0.35 }))

  const mainGeos: THREE.BufferGeometry[] = []
  const spireGeos: THREE.BufferGeometry[] = []
  const tipPos: THREE.Vector3[] = []
  for (const b of [...MAIN, ...NEAR]) {
    const y0 = baseY(b.z)
    const top = clampTop(b, b.top)
    const h = Math.max(0.08, top - y0)
    const tint = 0.78 + r() * 0.4
    mainGeos.push(block(b.w, h, b.d, b.x, y0, b.z, r, tint))
    if (b.step) {
      const top2 = clampTop(b, b.step.top)
      mainGeos.push(block(b.step.w, top2 - top, b.d * 0.7, b.x, top, b.z, r, tint))
    }
    if (b.spire) {
      const sp = new THREE.CylinderGeometry(0.006, 0.02, b.spire, 8)
      sp.translate(b.x, top + b.spire / 2, b.z)
      spireGeos.push(sp)
      tipPos.push(new THREE.Vector3(b.x, top + b.spire, b.z))
    }
  }
  const mainMesh = new THREE.Mesh(track(mergeGeometries(mainGeos)!), mainMat)
  add(mainMesh)
  mainGeos.forEach((g) => g.dispose())
  if (spireGeos.length) {
    const spireMesh = new THREE.Mesh(track(mergeGeometries(spireGeos)!), track(new THREE.MeshStandardMaterial({ color: mix(p.forest, p.inkSoft, 0.35), roughness: 0.4, metalness: 0.6 })))
    add(spireMesh)
    spireGeos.forEach((g) => g.dispose())
  }

  const hazeGeos = HAZE.map((b) => {
    const y0 = GROUND.yFar - 0.02
    return block(b.w, clampTop(b, b.top) - y0, b.d, b.x, y0, b.z, () => 0, 1)
  })
  add(new THREE.Mesh(track(mergeGeometries(hazeGeos)!), hazeMat))
  hazeGeos.forEach((g) => g.dispose())

  // ---- ground: the part of the iris below the horizon, tilted up and away ----
  const ang = Math.asin((GROUND.yFar - DISC.y) / (R + 0.04))
  const shape = new THREE.Shape()
  const a0 = Math.PI - ang
  const a1 = 2 * Math.PI + ang
  for (let i = 0; i <= 48; i++) {
    const a = a0 + ((a1 - a0) * i) / 48
    const x = DISC.x + (R + 0.04) * Math.cos(a)
    const y = DISC.y + (R + 0.04) * Math.sin(a)
    i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)
  }
  shape.closePath()
  const groundGeo = track(new THREE.ShapeGeometry(shape))
  const gp = groundGeo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < gp.count; i++) gp.setZ(i, zOfY(gp.getY(i)))
  groundGeo.computeVertexNormals()
  add(new THREE.Mesh(groundGeo, track(new THREE.MeshStandardMaterial({ color: mix(p.deep, p.forest, 0.35), roughness: 0.4, metalness: 0.35, side: THREE.DoubleSide }))))

  // ---- the road ----
  // the road sweeps in from the bottom, past the rim of the iris and a little out of it toward the viewer, fading softly where it ends
  const curve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.27, -1.6, 0),
      new THREE.Vector3(-0.17, -1.4, 0),
      new THREE.Vector3(-0.08, -1.2, 0),
      new THREE.Vector3(0.02, -1.03, 0),
      new THREE.Vector3(0.3, -0.91, 0),
      new THREE.Vector3(0.78, -0.77, 0),
      new THREE.Vector3(1.2, -0.66, 0),
    ],
    false,
    'catmullrom',
    0.5,
  )
  const at = (s: number) => {
    const c = curve.getPoint(s)
    const t = curve.getTangent(s)
    return { x: c.x, y: c.y, nx: -t.y, ny: t.x }
  }
  // wider the nearer it is (lower on the screen), narrowing to the horizon
  const W = (s: number) => 0.09 + Math.min(0.78, Math.max(0, (-0.66 - curve.getPoint(s).y) * 0.72))
  const smooth = (x: number) => {
    const k = Math.min(1, Math.max(0, x))
    return k * k * (3 - 2 * k)
  }
  const tail = (s: number) => smooth(s / 0.2) // opacity ramps up over the first fifth of the road
  const bodyMat = track(new THREE.MeshStandardMaterial({ color: mix(p.canvas, p.forest, 0.35), roughness: 0.28, metalness: 0.5, side: THREE.DoubleSide, vertexColors: true, transparent: true }))
  const body = new THREE.Mesh(track(ribbon(at, W, 0, 1, () => 0, 0.004, 120, tail)), bodyMat)
  body.renderOrder = 1
  add(body)
  // the lane lines stop where the far end would leave the iris
  const farInside = (s: number) => {
    const a = at(s)
    return Math.hypot(a.x - DISC.x, a.y - DISC.y) < R - 0.07
  }
  const sIn0 = 0
  let sIn1 = 1
  while (sIn1 > 0.5 && !farInside(sIn1)) sIn1 -= 0.004
  const markMat = track(new THREE.MeshBasicMaterial({ color: p.champagne, side: THREE.DoubleSide, vertexColors: true, transparent: true }))
  for (const sgn of [-1, 1]) {
    const line = new THREE.Mesh(track(ribbon(at, (s) => W(s) * 0.055, sIn0, sIn1, (s) => sgn * (W(s) / 2 - W(s) * 0.07), 0.008, 120, tail)), markMat)
    line.renderOrder = 2
    add(line)
  }
  const dashGeos: THREE.BufferGeometry[] = []
  const DASH = 12
  for (let k = 0; k < DASH; k++) {
    const span = sIn1 - sIn0
    const a = sIn0 + 0.03 + (k / DASH) * (span - 0.03)
    const b = a + ((span - 0.03) / DASH) * 0.5
    dashGeos.push(ribbon(at, (s) => W(s) * 0.04, a, b, () => 0, 0.008, 4, tail))
  }
  const dashes = new THREE.Mesh(track(mergeGeometries(dashGeos)!), markMat)
  dashes.renderOrder = 2
  add(dashes)
  dashGeos.forEach((g) => g.dispose())

  // ---- lamps and spire light ----
  const glowTex = track(glowTexture(p.champagne, 1))
  const glowMat = track(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  const sprites: { s: THREE.Sprite; base: number }[] = []
  const lampPost = track(new THREE.CylinderGeometry(0.008, 0.01, 1, 6))
  const lampMat = track(new THREE.MeshStandardMaterial({ color: mix(p.forest, p.inkSoft, 0.4), roughness: 0.5, metalness: 0.6 }))
  const lamps = [
    { x: -0.62, yb: -1.1, h: 0.42 },
    { x: 0.62, yb: -0.92, h: 0.3 },
    { x: 0.98, yb: -0.78, h: 0.2 },
  ]
  for (const l of lamps) {
    const z = zOfY(l.yb)
    const post = new THREE.Mesh(lampPost, lampMat)
    post.scale.set(1, l.h, 1)
    post.position.set(l.x, l.yb + l.h / 2, z)
    add(post)
    const bulb = new THREE.Sprite(glowMat)
    const size = 0.12 + l.h * 0.25
    bulb.scale.set(size, size, 1)
    bulb.position.set(l.x, l.yb + l.h, z + 0.02)
    add(bulb)
    sprites.push({ s: bulb, base: size })
  }
  for (const tp of tipPos) {
    const s = new THREE.Sprite(glowMat)
    s.scale.set(0.1, 0.1, 1)
    s.position.copy(tp).add(new THREE.Vector3(0, 0, 0.03))
    add(s)
    sprites.push({ s, base: 0.1 })
  }

  // ---- traffic: a few slow lights on the road ----
  const cars: { s: THREE.Sprite; lane: number; speed: number; phase: number; base: number }[] = []
  const lanes = [-0.2, 0.2, -0.2, 0.2]
  lanes.forEach((lane, i) => {
    const s = new THREE.Sprite(
      track(new THREE.SpriteMaterial({ map: glowTex, color: lane < 0 ? p.champagne : p.gold, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })),
    )
    add(s)
    cars.push({ s, lane, speed: (lane < 0 ? -1 : 1) * (0.045 + 0.012 * (i % 3)), phase: i / lanes.length, base: 0.17 })
  })

  const update = (t: number, intro: number) => {
    mainMat.emissiveIntensity = (1.35 + 0.1 * Math.sin(t * 0.7)) * intro
    for (const c of cars) {
      const s = (((t * c.speed + c.phase) % 1) + 1) % 1
      const a = at(s)
      const off = c.lane * W(s)
      const x = a.x + a.nx * off
      const y = a.y + a.ny * off
      const k = 0.25 + 0.75 * (1 - s)
      c.s.position.set(x, y + 0.015, zOfY(y) + 0.03)
      c.s.scale.setScalar(c.base * k)
      c.s.material.opacity = Math.min(1, Math.max(0, Math.min(s - 0.12, 0.9 - s)) * 7) * intro
    }
    sprites.forEach((o, i) => o.s.scale.setScalar(o.base * (1 + 0.06 * Math.sin(t * 1.3 + i))))
  }

  return {
    group,
    update,
    dispose() {
      disposables.forEach((d) => d.dispose())
    },
  }
}
