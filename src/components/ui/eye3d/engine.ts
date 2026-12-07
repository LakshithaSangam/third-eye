import * as THREE from 'three'
import { buildEyeGeometry, DISC } from './shapes'
import { buildCity, type City } from './city'
import { css, mix, readPalette, type Palette } from './palette'

export type AuthMode = 'signin' | 'signup'

export interface EngineOptions {
  /** false = draw a single still frame (reduced motion) */
  animate: boolean
  /** fraction of the visible height to lift the sculpture, so text can sit under it */
  lift: number
  onFail(): void
  onReady?(): void
}

export interface EyeEngine {
  setMode(mode: AuthMode): void
  dispose(): void
}

/* ------------------------------------------------------------------------------------------------------------------
 * Organic deformation. Done in the vertex shader so it costs the CPU nothing: a few slow, overlapping waves push the
 * glass forward and back (mostly) and sideways (barely), and the normals are corrected from the same field so the
 * reflections slide across the surface as it breathes. Amplitude is small enough that the silhouette is always the logo.
 * ---------------------------------------------------------------------------------------------------------------- */
interface MorphUniforms {
  uTime: { value: number }
  uAmp: { value: number }
  uPlane: { value: number }
  uSeed: { value: number }
}

const MORPH_COMMON = /* glsl */ `
uniform float uTime;
uniform float uAmp;
uniform float uPlane;
uniform float uSeed;
vec3 morphField(vec3 p) {
  float f1 = sin(p.x * 0.95 + uTime * 0.40 + uSeed) * cos(p.y * 1.3 - uTime * 0.31 + uSeed * 1.7);
  float f2 = sin(p.x * 1.35 - uTime * 0.27 + p.y * 0.9 + uSeed * 2.3);
  float f3 = cos(p.y * 1.5 + uTime * 0.35 - p.x * 0.8 + uSeed * 0.6);
  float edge = smoothstep(0.0, 3.0, abs(p.x));
  float dz = uAmp * (0.55 * f1 + 0.45 * f2) * (0.35 + 0.9 * edge);
  return vec3(uPlane * uAmp * 0.14 * f3, uPlane * uAmp * 0.18 * f2, dz);
}
`

function makeMorph(material: THREE.Material, uniforms: MorphUniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${MORPH_COMMON}`)
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `#include <beginnormal_vertex>
        {
          const float e = 0.03;
          vec3 d0 = morphField(position);
          vec3 gx = (morphField(position + vec3(e, 0.0, 0.0)) - d0) / e;
          vec3 gy = (morphField(position + vec3(0.0, e, 0.0)) - d0) / e;
          mat3 J = mat3(vec3(1.0, 0.0, 0.0) + gx, vec3(0.0, 1.0, 0.0) + gy, vec3(0.0, 0.0, 1.0));
          objectNormal = normalize(transpose(inverse(J)) * objectNormal);
        }`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = position + morphField(position);')
  }
  material.customProgramCacheKey = () => 'eye-morph-v1'
}

/** a small studio built from emissive panels, baked to a reflection map: this is what the glass actually reflects */
function makeEnvironment(renderer: THREE.WebGLRenderer, p: Palette) {
  const env = new THREE.Scene()
  env.background = mix(p.canvas, p.deep, 0.55)
  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const panel = (w: number, h: number, color: THREE.Color, k: number, pos: [number, number, number]) => {
    const g = new THREE.PlaneGeometry(w, h)
    const m = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(k), side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(...pos)
    mesh.lookAt(0, 0, 0)
    env.add(mesh)
    geos.push(g)
    mats.push(m)
  }
  panel(12, 5, p.champagne, 3.2, [-6, 5, 5]) // warm key, high and to the left
  panel(4, 10, p.bright, 2.0, [7, 0.5, 2]) // cool emerald strip on the right
  panel(14, 3, p.bright, 1.3, [0, -6, 3])
  panel(30, 12, p.civic, 0.7, [0, 9, 3]) // broad soft dome overhead, so curved glass always has a gentle gradient to reflect // low fill
  panel(6, 6, p.champagne, 1.6, [0, 6, -6]) // top rim from behind
  panel(16, 2.4, p.civic, 1.5, [0, 1, -9]) // far glow
  const pm = new THREE.PMREMGenerator(renderer)
  const rt = pm.fromScene(env, 0.11)
  pm.dispose()
  geos.forEach((g) => g.dispose())
  mats.forEach((m) => m.dispose())
  return rt
}

function backdropTexture(p: Palette) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(128, 92, 4, 128, 100, 132)
  g.addColorStop(0, css(mix(p.forest, p.civic, 0.13)))
  g.addColorStop(0.4, css(mix(p.forest, p.civic, 0.04)))
  g.addColorStop(0.78, css(p.deep))
  g.addColorStop(1, css(mix(p.deep, p.canvas, 0.7)))
  x.fillStyle = g
  x.fillRect(0, 0, 256, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const easeOutQuart = (x: number) => 1 - (1 - x) ** 4

/** `localStorage['thirdeye:eye'] = 't=3.2'` freezes the sculpture at that moment, for visual checks and screenshots */
function frozenAt(): number | null {
  try {
    const m = /^t=([\d.]+)$/.exec(localStorage.getItem('thirdeye:eye') ?? '')
    return m ? parseFloat(m[1]) : null
  } catch {
    return null
  }
}

/** ask for a throwaway context first, so a device without WebGL falls back quietly instead of three.js logging errors */
function webglAvailable(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}

/** yield to the browser between build steps, so the page (and the opening animation) never waits on the sculpture */
const pause = () =>
  new Promise<void>((resolve) => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback
    if (ric) ric(() => resolve(), { timeout: 40 })
    else setTimeout(resolve, 0)
  })

export function createEyeEngine(host: HTMLElement, options: EngineOptions): EyeEngine {
  if (!webglAvailable()) {
    options.onFail()
    return { setMode() {}, dispose() {} }
  }
  const frozen = frozenAt()
  const opts: EngineOptions = frozen === null ? options : { ...options, animate: false }
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  } catch {
    opts.onFail()
    return { setMode() {}, dispose() {} }
  }

  const p = readPalette(host)
  let dpr = Math.min(window.devicePixelRatio || 1, 2)
  renderer.setPixelRatio(dpr)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
  renderer.domElement.setAttribute('aria-hidden', 'true')
  host.appendChild(renderer.domElement)

  const bin: { dispose(): void }[] = [] // everything that needs freeing, whenever it was made
  const own = <T extends { dispose(): void }>(o: T): T => (bin.push(o), o)

  const scene = new THREE.Scene()
  scene.background = own(backdropTexture(p))
  scene.environmentIntensity = 1

  const FOV = 22
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80)

  // ---- lights ----
  scene.add(new THREE.HemisphereLight(p.bright, p.canvas, 0.35))
  const key = new THREE.DirectionalLight(p.champagne, 1.1)
  key.position.set(-3, 4, 6)
  scene.add(key)
  const rim = new THREE.DirectionalLight(p.bright, 1.1)
  rim.position.set(4, -1, -3)
  scene.add(rim)
  const cursorLight = new THREE.PointLight(p.champagne, 12, 14, 2)
  cursorLight.position.set(0, 0.5, 3)
  scene.add(cursorLight)

  const root = new THREE.Group() // gets lifted and framed
  const sculpture = new THREE.Group() // turns, floats, deforms
  root.add(sculpture)
  scene.add(root)

  const time = { value: 0 }
  const amp = { value: 0.11 }
  const mk = (seed: number, plane: number, ampScale: number): MorphUniforms => ({
    uTime: time,
    uAmp: { get value() { return amp.value * ampScale }, set value(_v: number) {} } as { value: number },
    uPlane: { value: plane },
    uSeed: { value: seed },
  })

  const glassBase = {
    color: mix(p.bright, p.civic, 0.3).lerp(new THREE.Color(1, 1, 1), 0.35),
    metalness: 0,
    roughness: 0.075,
    transmission: 1,
    thickness: 0.22,
    ior: 1.45,
    attenuationColor: mix(p.civic, p.bright, 0.25),
    attenuationDistance: 1.1,
    clearcoat: 0.5,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.5,
    dispersion: 0.12,
  }

  // filled in by build()
  const wingMeshes: THREE.Mesh[] = []
  const softMats: THREE.MeshPhysicalMaterial[] = [] // the glass that can be made see-through-cheap on slow machines
  let lensMat: THREE.MeshPhysicalMaterial | null = null
  let city: City | null = null
  let built = false

  // ---- sizing ----
  let width = 1
  let height = 1
  const resize = () => {
    const r = host.getBoundingClientRect()
    width = Math.max(1, Math.round(r.width))
    height = Math.max(1, Math.round(r.height))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const needW = 6.35
    const needH = 3.9
    const dist = Math.max(needH / 2 / tan, needW / 2 / (tan * camera.aspect))
    camera.position.set(0, 0, dist)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    // tall panels (desktop) lift the sculpture to make room for the words beneath it; short ones (phones) barely do
    root.position.y = (camera.aspect < 1.05 ? opts.lift : camera.aspect < 1.8 ? opts.lift * 0.55 : 0) * 2 * dist * tan
    if (built && !opts.animate) renderOnce()
  }

  // ---- state ----
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 }
  let yaw = 0.22
  let yawVel = 0
  let yawTarget = 0.22
  let sweep = 1
  let sweepDir = 1
  let intro = opts.animate ? 0 : 1
  let t = frozen ?? (opts.animate ? 0 : 3.4)
  let raf = 0
  let running = false
  let visible = true
  let last = 0
  let disposed = false
  let degraded = 0
  let warm = 0 // frames drawn since the scene appeared; the entrance only starts once the GPU has settled
  const frameTimes: number[] = []

  const apply = (dt: number) => {
    // cursor (eased)
    const k = 1 - Math.exp(-dt / 0.18)
    pointer.x += (pointer.tx - pointer.x) * k
    pointer.y += (pointer.ty - pointer.y) * k

    // the spring that turns the sculpture toward the form on each side
    const acc = 38 * (yawTarget - yaw) - 7 * yawVel
    yawVel += acc * dt
    yaw += yawVel * dt
    sweep = Math.min(1, sweep + dt / 1.15)
    const pulse = Math.sin(Math.PI * sweep)

    const e = easeOutQuart(intro)
    sculpture.rotation.y = yaw + Math.sin(t * 0.23) * 0.3 + pointer.x * 0.3 + (1 - e) * -0.7
    sculpture.rotation.x = Math.sin(t * 0.17 + 1.2) * 0.1 - pointer.y * 0.18
    sculpture.rotation.z = Math.sin(t * 0.13) * 0.035
    sculpture.position.y = Math.sin(t * 0.6) * 0.07
    sculpture.scale.setScalar(0.88 + 0.12 * e)

    // wings glide in from either side at the start
    wingMeshes.forEach((m, i) => {
      const side = i % 2 === 0 ? -1 : 1
      m.position.x = side * (1 - e) * 0.9
      m.position.z = -(1 - e) * 1.0
    })

    amp.value = 0.11 * (1 + 1.1 * pulse)
    time.value = t

    // light follows the cursor and sweeps across on a mode change
    cursorLight.position.set(pointer.x * 3.4 + sweepDir * (sweep - 0.5) * 6, -pointer.y * 2.2 + 0.4, 3.2)
    cursorLight.intensity = 12 * (1 + 0.9 * pulse) * (0.4 + 0.6 * e)
    city?.update(t, e)
  }

  const renderOnce = () => {
    apply(0.016)
    renderer.render(scene, camera)
  }

  const degrade = () => {
    degraded++
    if (degraded === 1) {
      dpr = 1
      renderer.setPixelRatio(1)
      renderer.setSize(width, height, false)
    } else if (degraded === 2) {
      for (const m of softMats) {
        m.transmission = 0
        m.transparent = true
        m.opacity = m === lensMat ? 0.12 : 0.62
        m.needsUpdate = true
      }
    }
  }

  const frame = (now: number) => {
    if (!running) return
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (warm >= 3) {
      t += dt
      intro = Math.min(1, intro + dt / 2.0)
    }
    apply(dt)
    renderer.render(scene, camera)
    warm++

    // if the machine is struggling, step quality down instead of dropping the page's frame rate
    if (warm > 12) {
      frameTimes.push(dt * 1000)
      if (frameTimes.length >= 90) {
        const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length
        frameTimes.length = 0
        if (avg > 34 && degraded < 2) degrade()
      }
    }
  }

  const start = () => {
    if (!built || !opts.animate || running || disposed || !visible || document.hidden) return
    running = true
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }
  const stop = () => {
    running = false
    cancelAnimationFrame(raf)
  }

  const onVisibility = () => (document.hidden ? stop() : start())
  const io = new IntersectionObserver(([en]) => {
    visible = en.isIntersecting
    visible ? start() : stop()
  })
  io.observe(host)
  const ro = new ResizeObserver(resize)
  ro.observe(host)

  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches
  const onMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect()
    pointer.tx = clamp((e.clientX - (r.left + r.width / 2)) / (window.innerWidth * 0.5), -1, 1)
    pointer.ty = clamp((e.clientY - (r.top + r.height / 2)) / (window.innerHeight * 0.5), -1, 1)
  }
  const onLeave = () => {
    pointer.tx = 0
    pointer.ty = 0
  }
  if (opts.animate && finePointer) {
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
  }
  document.addEventListener('visibilitychange', onVisibility)

  const onLost = (e: Event) => {
    e.preventDefault()
    stop()
    opts.onFail()
  }
  renderer.domElement.addEventListener('webglcontextlost', onLost)

  /**
   * Builds the sculpture in small steps with a breather between each (and compiles the shaders off the main thread),
   * so nothing here ever freezes the page. The scene is only revealed once it is completely ready to move.
   */
  const build = async () => {
    resize()
    await pause()
    if (disposed) return
    const envRT = own(makeEnvironment(renderer, p))
    scene.environment = envRT.texture
    await pause()
    if (disposed) return

    const geom = await buildEyeGeometry(async () => {
      await pause()
    })
    geom.wings.forEach(own)
    own(geom.ring)
    own(geom.arc)
    if (disposed) return

    geom.wings.forEach((g, i) => {
      const m = own(new THREE.MeshPhysicalMaterial(glassBase))
      makeMorph(m, mk(i * 1.9 + 0.4, 1, 1))
      softMats.push(m)
      const mesh = new THREE.Mesh(g, m)
      wingMeshes.push(mesh)
      sculpture.add(mesh)
    })

    const ringMat = own(
      new THREE.MeshPhysicalMaterial({
        ...glassBase,
        color: mix(p.forest, p.civic, 0.55),
        dispersion: 0,
        transmission: 0.7,
        thickness: 0.4,
        roughness: 0.14,
        attenuationColor: mix(p.civic, p.canvas, 0.6),
        attenuationDistance: 0.3,
        envMapIntensity: 1.4,
      }),
    )
    makeMorph(ringMat, mk(5.1, 0, 0.35))
    softMats.push(ringMat)
    const ringMesh = new THREE.Mesh(geom.ring, ringMat)
    ringMesh.position.z = -0.05
    sculpture.add(ringMesh)

    const arcMat = own(new THREE.MeshPhysicalMaterial({ color: mix(p.gold, p.champagne, 0.72), metalness: 1, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.1, envMapIntensity: 1.6 }))
    makeMorph(arcMat, mk(7.7, 0, 0.35))
    const arcMesh = new THREE.Mesh(geom.arc, arcMat)
    arcMesh.position.z = 0.02
    sculpture.add(arcMesh)
    await pause()
    if (disposed) return

    // the glass lens over the city
    const lensR = DISC.r + 0.03
    const sag = 0.34
    const rs = (lensR * lensR + sag * sag) / (2 * sag)
    const lensGeo = own(new THREE.SphereGeometry(rs, 64, 20, 0, Math.PI * 2, 0, Math.asin(lensR / rs)))
    lensGeo.rotateX(Math.PI / 2)
    lensGeo.translate(DISC.x, DISC.y, sag - rs)
    lensMat = own(new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.16, transmission: 1, thickness: 0.12, ior: 1.18, clearcoat: 0, envMapIntensity: 0.7, attenuationColor: p.civic, attenuationDistance: 6, depthWrite: false }))
    softMats.push(lensMat)
    const lens = new THREE.Mesh(lensGeo, lensMat)
    lens.position.z = 0.04
    sculpture.add(lens)

    city = buildCity(p)
    own(city)
    city.group.position.z = 0.04
    sculpture.add(city.group)
    await pause()
    if (disposed) return

    // compile every shader program without blocking, then draw the first frame
    try {
      await renderer.compileAsync(scene, camera)
    } catch {
      /* the first render below compiles anything left */
    }
    if (disposed) return
    resize()
    built = true
    try {
      renderOnce()
      opts.onReady?.()
    } catch {
      opts.onFail()
      return
    }
    start()
  }
  void build().catch(() => opts.onFail())

  return {
    setMode(m) {
      const next = m === 'signup' ? -0.22 : 0.22
      if (next === yawTarget) return
      sweepDir = m === 'signup' ? 1 : -1
      yawVel += (next - yawTarget) * 2.4
      yawTarget = next
      sweep = 0
      if (built && !opts.animate) renderOnce()
    },
    dispose() {
      disposed = true
      stop()
      io.disconnect()
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('visibilitychange', onVisibility)
      renderer.domElement.removeEventListener('webglcontextlost', onLost)
      bin.forEach((o) => o.dispose())
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}
