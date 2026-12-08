import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { animate, cubicBezier, motion, useMotionValue, useTransform, type MotionValue } from 'framer-motion'
import { APERTURE, IRIS, LIDS, type Shape } from './intro/artwork'
import sceneMarkup from './intro/scene.svg?raw'

/**
 * The opening sequence: the Third Eye wakes up, blinks, and pulls you through itself into the app.
 *
 *   0.00 – 0.50  the mark fades in and settles
 *   0.52 – 0.94  blink 1
 *   1.08 – 1.52  blink 2
 *   1.52 – 1.72  anticipation (the eye narrows a touch; the mark's size stays still)
 *   1.72 – 2.60  blink 3: the eye shuts, holds for a beat, then opens as the camera starts to move
 *   2.05 – 3.75  the camera travels forward through the iris; the wings sweep past and out of view
 *   3.00 – 3.45  the city inside the eye gives way to the live app, which is seen through the iris
 *
 * HOW IT IS BUILT — nothing here is a picture that gets enlarged:
 *  - The mark is vector artwork (intro/artwork.ts: the frame, traced from the official logo into smooth curves;
 *    intro/scene.svg: the city, rebuilt by hand). It is razor sharp however far the camera travels.
 *  - A blink moves the WHOLE eye. The upper and lower wings are bent towards each other like lids, and an almond-shaped
 *    aperture (clip path that follows the inner edge of the wings) covers the ring, the city and the road behind them.
 *  - The "camera" is one transform. The wings travel faster than the iris (parallax), which is what gives depth.
 *  - The screen itself has a round hole the size of the iris. The hole grows with the iris and the city fades out,
 *    so the app is revealed from inside the eye. The surrounding colour is the app's own canvas colour, so there is no seam.
 *
 * Plays once for each page load, never when moving between pages. Reduced motion gets a calm fade, no blinking or zoom.
 * `localStorage['thirdeye:splash'] = 'off'` skips it (automated tests); `'t=1.25'` freezes it at 1.25 s (visual checks).
 */

/* ---- the logo's coordinate space (600 x 306) ---- */
const W = 600
const H = 306
const MARK_CX = 300 // centre of the whole mark
const MARK_CY = 153
const CX = 303 // centre of the iris (the round window with the city in it)
const CY = 169
const R = 124 // radius of the picture inside the dark ring
const MID = 163 // the line the lids close towards
const DROP = 14 // a shut eye settles a little below that line, like a real one
const LID_STEP = APERTURE.up.length - 1

const TOTAL = 3.8
const REDUCED_TOTAL = 1.5

/* ---- easings ---- */
const easeOutExpo = cubicBezier(0.16, 1, 0.3, 1)
const lidClose = cubicBezier(0.5, 0.02, 0.8, 0.45) // a lid snaps shut: slow to start, fast to finish
const lidOpen = cubicBezier(0.15, 0.65, 0.3, 1) // …and rises a little slower, settling
const easeInOut = cubicBezier(0.65, 0, 0.35, 1)
const dolly = cubicBezier(0.42, 0, 0.8, 0.82) // the camera eases into motion, then accelerates hard
const dissolve = cubicBezier(0.4, 0, 0.6, 1)

type Key = { t: number; v: number; e?: (p: number) => number }
/** value of a keyframe track at time t; `e` on a key shapes the segment that arrives at it */
function track(t: number, keys: Key[]): number {
  if (t <= keys[0].t) return keys[0].v
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]
    if (t <= b.t) {
      const a = keys[i - 1]
      const p = (t - a.t) / (b.t - a.t || 1)
      return a.v + (b.v - a.v) * (b.e ? b.e(p) : p)
    }
  }
  return keys[keys.length - 1].v
}

/** how open the eye is: 1 = fully open, 0 = shut */
const OPEN: Key[] = [
  { t: 0, v: 1 },
  { t: 0.52, v: 1 },
  { t: 0.66, v: 0, e: lidClose }, // blink 1
  { t: 0.7, v: 0 },
  { t: 0.94, v: 1, e: lidOpen },
  { t: 1.08, v: 1 },
  { t: 1.22, v: 0, e: lidClose }, // blink 2
  { t: 1.26, v: 0 },
  { t: 1.52, v: 1, e: lidOpen },
  { t: 1.54, v: 1 },
  { t: 1.7, v: 0.94, e: easeInOut }, // anticipation: the eye narrows a touch (the size of the mark does not change)
  { t: 1.86, v: 0, e: lidClose }, // blink 3 shuts…
  { t: 2.0, v: 0 }, // …holds a beat…
  { t: 2.62, v: 1, e: lidOpen }, // …and opens as the camera starts to move
]
const APPEAR: Key[] = [{ t: 0, v: 0 }, { t: 0.5, v: 1, e: easeOutExpo }]
const SETTLE: Key[] = [{ t: 0, v: 0.94 }, { t: 0.5, v: 1, e: easeOutExpo }] // done before the first blink, so the size never changes again until the push through the eye
const TRAVEL: Key[] = [{ t: 2.05, v: 0 }, { t: 3.75, v: 1, e: dolly }]
const CITY: Key[] = [{ t: 3.0, v: 1 }, { t: 3.45, v: 0, e: dissolve }]
const SAFETY: Key[] = [{ t: 3.7, v: 1 }, { t: TOTAL, v: 0 }] // only matters if the hole somehow did not cover the screen
const WING_PARALLAX = 1.16 // the wings are nearer the camera than the iris, so they rush past faster

/* ---- the idle screensaver replays parts of the same timeline (see IdleScreensaver) ---- */
const REST = 0.5 // the eye is fully in, open, at its normal size
const BLINK_END = 0.96 // …and this is just after blink 1
const PUSH_START = 1.54 // from here: the narrowing, blink 3 and the travel through the iris, to the end
const IDLE_BLINK_SLOWDOWN = 1.7 // the same blink, a little slower
const IDLE_BLINK_PAUSE = 2800 // ms the eye stays open between blinks

/* ---- shapes that follow the lids ---- */
const lidY = (y: number, o: number) => MID + (1 - o) * DROP + (y - MID) * o

/** a traced wing, with every point pulled towards the closing line */
function bend(shape: Shape, o: number): string {
  let d = ''
  let i = 0
  const p = shape.p
  for (const c of shape.c) {
    if (c === 'Z') d += 'Z'
    else {
      const n = c === 'C' ? 3 : 1
      d += c
      for (let k = 0; k < n; k++, i += 2) d += `${p[i]} ${lidY(p[i + 1], o).toFixed(1)}${k < n - 1 ? ' ' : ''}`
    }
  }
  return d
}
const xAt = (i: number) => ((i * 599) / LID_STEP).toFixed(1)
const edge = (which: 'up' | 'lo', o: number): string => {
  const a = APERTURE[which]
  let d = ''
  for (let i = 0; i <= LID_STEP; i++) d += `${i ? 'L' : 'M'}${xAt(i)} ${lidY(a[i], o).toFixed(1)}`
  return d
}
const EVERYTHING = 'M-3000 -3000H3000V3000H-3000Z'
/** the open part of the eye: an almond that follows the inner edge of the wings */
function aperture(o: number): string {
  if (o >= 0.999) return EVERYTHING
  let back = ''
  for (let i = LID_STEP; i >= 0; i--) back += `L${xAt(i)} ${lidY(APERTURE.lo[i], o).toFixed(1)}`
  return `${edge('up', o)}${back}Z`
}

/** keeps an SVG attribute in step with a motion value (the plain `transform` attribute has no hidden origin or box to trip over) */
function useAttr(ref: RefObject<SVGGElement>, value: MotionValue<string>) {
  useLayoutEffect(() => {
    const set = (v: string) => ref.current?.setAttribute('transform', v)
    set(value.get())
    return value.on('change', set)
  }, [ref, value])
}

/** the intro plays once for each page load; this survives re-renders and React strict-mode double mounting */
let finished = false

function readSwitch(): string | null {
  try {
    return localStorage.getItem('thirdeye:splash')
  } catch {
    return null
  }
}

const waiting = new Set<() => void>()
let revealing = false
export const introIsOver = () => finished || revealing || readSwitch() === 'off'
function wakeWaiting() {
  waiting.forEach((w) => w())
  waiting.clear()
}

/**
 * True once the opening animation has finished (or is switched off). Heavy work on the page underneath, such as loading
 * and compiling the 3D login scene, waits for this: the intro runs on a real-time clock, so anything that blocks the main
 * thread while it plays shows up as skipped frames in the blinks.
 */
export function useIntroDone(): boolean {
  const [done, setDone] = useState(introIsOver)
  useEffect(() => {
    if (introIsOver()) {
      setDone(true)
      return
    }
    const wake = () => setDone(true)
    waiting.add(wake)
    return () => {
      waiting.delete(wake)
    }
  }, [])
  return done
}

export function SplashScreen() {
  const mode = readSwitch()
  const [gone, setGone] = useState(finished || mode === 'off')
  if (gone || typeof document === 'undefined') return null
  return createPortal(
    <Intro
      mode={mode}
      onDone={() => {
        finished = true
        wakeWaiting()
        setGone(true)
      }}
    />,
    document.body,
  )
}

/** the screen size, how big the mark is on it, and how far the camera must travel for the iris to fill the screen */
function frame() {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const fit = Math.min(vw * (vw < 700 ? 0.8 : 0.46), 600, (vh * 0.5 * W) / H) / W // screen pixels per logo unit
  const cover = Math.hypot(vw, vh) / 2 / (R * fit) // growth at which the iris alone covers the whole screen
  return { vw, vh, fit, lnZoom: Math.log(cover * 2) }
}

export function Intro({
  mode,
  onDone,
  idle,
}: {
  mode: string | null
  onDone: () => void
  /** screensaver use: blink in place until `waking` turns true, then play the travel into the app */
  idle?: { waking: boolean }
}) {
  const isIdle = !!idle
  const waking = !!idle?.waking
  const reduce = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const freeze = mode?.startsWith('t=') ? Number(mode.slice(2)) : null
  const total = reduce ? REDUCED_TOTAL : TOTAL
  const dark = useMemo(() => document.documentElement.dataset.theme === 'dark', [])
  const ink = dark ? 'rgb(var(--c-ink))' : '#1B242C' // the mark's ink: its own dark ink on light, the app's light ink on dark

  const [f, setF] = useState(frame)
  useEffect(() => {
    const on = () => setF(frame())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  /* the single clock everything is derived from */
  const t = useMotionValue(isIdle ? REST : (freeze ?? 0))
  const open = useTransform(t, (s) => (reduce ? 1 : track(s, OPEN)))
  const appear = useTransform(t, (s) => track(s, reduce ? [{ t: 0, v: 0 }, { t: 0.5, v: 1, e: easeOutExpo }] : APPEAR))
  const city = useTransform(t, (s) => (reduce ? 1 : track(s, CITY)))
  const holeOpen = useTransform(city, (c) => 1 - c) // the window onto the app opens only as the city fades
  const overlay = useTransform(t, (s) => (reduce ? track(s, [{ t: 0.9, v: 1 }, { t: total, v: 0, e: dissolve }]) : track(s, SAFETY)))

  /* camera: where it looks, and how close it is. The iris and the wings travel at different speeds */
  const cam = (s: number, wings: boolean) => {
    const z = reduce ? 0 : track(s, TRAVEL)
    const rest = reduce ? 1 : track(s, SETTLE)
    const grow = Math.exp(f.lnZoom * z * (wings ? WING_PARALLAX : 1))
    const k = f.fit * rest * grow
    const cx = MARK_CX + (CX - MARK_CX) * z // the camera glides from the middle of the mark to the middle of the iris
    const cy = MARK_CY + (CY - MARK_CY) * z
    return `translate(${f.vw / 2} ${f.vh / 2}) scale(${k}) translate(${-cx} ${-cy})`
  }
  const irisTf = useTransform(t, (s) => cam(s, false))
  const wingTf = useTransform(t, (s) => cam(s, true))
  const irisRef = useRef<SVGGElement>(null)
  const holeRef = useRef<SVGGElement>(null)
  const wingRef = useRef<SVGGElement>(null)
  useAttr(irisRef, irisTf)
  useAttr(holeRef, irisTf)
  useAttr(wingRef, wingTf)

  const clip = useTransform(open, aperture)
  const upperLeft = useTransform(open, (o) => bend(LIDS.upperLeft, o))
  const upperRight = useTransform(open, (o) => bend(LIDS.upperRight, o))
  const lowerLeft = useTransform(open, (o) => bend(LIDS.lowerLeft, o))
  const lowerRight = useTransform(open, (o) => bend(LIDS.lowerRight, o))
  const lashUp = useTransform(open, (o) => edge('up', o))
  const lashLo = useTransform(open, (o) => edge('lo', o))
  const lashWidth = useTransform(open, (o) => 1.6 + 3.4 * Math.pow(1 - Math.min(1, o), 0.8))
  const lashWidthLo = useTransform(lashWidth, (w) => w * 0.6)
  const lashOpacity = useTransform(open, (o) => Math.max(0, Math.min(1, (0.985 - o) * 12)))

  useEffect(() => {
    if (freeze !== null || isIdle) return
    const html = document.documentElement
    const root = document.getElementById('root')
    const prevOverflow = html.style.overflow
    html.style.overflow = 'hidden' // nothing scrolls or shifts while it plays
    let controls: ReturnType<typeof animate> | null = null
    let rootAnim: Animation | null = null
    let cancelled = false
    let completed = false
    let stopWatchRef: (() => void) | null = null
    // a beat to let fonts and layout settle so the first frame is clean
    const start = window.setTimeout(() => {
      if (cancelled) return
      // the moment the iris opens onto the app, whatever was waiting for the intro may start (the 3D login scene)
      const stopWatch = t.on('change', (v) => {
        if (v >= 2.9) {
          revealing = true
          wakeWaiting()
          stopWatch()
        }
      })
      stopWatchRef = stopWatch
      controls = animate(t, total, {
        duration: total,
        ease: 'linear',
        onComplete: () => {
          completed = true
          if (reduce || !root) html.style.overflow = prevOverflow
          onDone()
        },
      })
      // the app is already running underneath. It stays hidden until the iris opens onto it, then settles into place
      if (!reduce && root) {
        rootAnim = root.animate(
          [{ transform: 'scale(1.05)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }],
          { duration: 750, delay: 3000, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'backwards' },
        )
        rootAnim.finished.then(() => (html.style.overflow = prevOverflow)).catch(() => undefined)
      }
    }, 30)
    return () => {
      cancelled = true
      window.clearTimeout(start)
      controls?.stop()
      stopWatchRef?.()
      if (!completed) {
        rootAnim?.cancel() // interrupted (e.g. a hot reload): put everything back
        html.style.overflow = prevOverflow
      }
    }
  }, [freeze, isIdle, reduce, t, total, onDone])

  /* screensaver, waiting: only the blink repeats. Nothing animates between blinks */
  useEffect(() => {
    if (!isIdle || waking || reduce) return
    let timer = 0
    let controls: ReturnType<typeof animate> | null = null
    const blink = () => {
      t.set(REST)
      controls = animate(t, BLINK_END, {
        duration: (BLINK_END - REST) * IDLE_BLINK_SLOWDOWN,
        ease: 'linear',
        onComplete: () => {
          timer = window.setTimeout(blink, IDLE_BLINK_PAUSE)
        },
      })
    }
    timer = window.setTimeout(blink, 1200)
    return () => {
      window.clearTimeout(timer)
      controls?.stop()
    }
  }, [isIdle, waking, reduce, t])

  /* screensaver, woken: the same ending as the opening sequence */
  useEffect(() => {
    if (!waking) return
    const root = document.getElementById('root')
    let controls: ReturnType<typeof animate> | null = null
    let rootAnim: Animation | null = null
    const push = () => {
      const from = reduce ? 0.9 : PUSH_START
      t.set(from)
      controls = animate(t, total, { duration: total - from, ease: 'linear', onComplete: onDone })
      if (reduce || !root) return
      // a scrolled page only fades back in: scaling it would move its fixed bars for a moment
      const scrolls = document.documentElement.scrollHeight > window.innerHeight + 1
      rootAnim = root.animate(
        scrolls
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ transform: 'scale(1.05)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }],
        { duration: 750, delay: (3.0 - PUSH_START) * 1000, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'backwards' },
      )
    }
    const now = t.get()
    // woken in the middle of a blink: let the lids finish opening first, so nothing jumps
    if (!reduce && now > REST && now < BLINK_END) {
      controls = animate(t, BLINK_END, { duration: BLINK_END - now, ease: 'linear', onComplete: push })
    } else push()
    return () => {
      controls?.stop()
      rootAnim?.cancel()
    }
  }, [waking, reduce, t, total, onDone])

  const ID = 'te'
  return (
    <motion.div
      role="status"
      aria-label={isIdle ? 'Third Eye screensaver. Move, tap or press a key to continue' : 'Third Eye is loading'}
      data-splash
      className="fixed inset-0 z-[300] overflow-hidden"
      style={{ opacity: overlay, touchAction: 'none', color: ink }}
    >
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${f.vw} ${f.vh}`}
        preserveAspectRatio="none"
        style={{ display: 'block' }}
        shapeRendering="geometricPrecision"
        aria-hidden
        focusable="false"
      >
        <defs>
          {/* the lower wings fade gently towards their inner tips, as in the logo */}
          <linearGradient id={`${ID}-fadeL`} gradientUnits="userSpaceOnUse" x1="70" y1="190" x2="250" y2="300">
            <stop offset="0" stopColor="currentColor" />
            <stop offset="0.45" stopColor="currentColor" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0.4" />
          </linearGradient>
          <linearGradient id={`${ID}-fadeR`} gradientUnits="userSpaceOnUse" x1="530" y1="190" x2="345" y2="300">
            <stop offset="0" stopColor="currentColor" />
            <stop offset="0.45" stopColor="currentColor" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0.4" />
          </linearGradient>
          <clipPath id={`${ID}-aperture`}>
            <motion.path d={clip} />
          </clipPath>
          <clipPath id={`${ID}-round`}>
            <circle cx={CX} cy={CY} r={R + 0.6} />
          </clipPath>
          {/* the screen is the app's own canvas colour, with a round window the size of the iris that the app shows through */}
          <mask id={`${ID}-hole`} maskUnits="userSpaceOnUse" x="0" y="0" width={f.vw} height={f.vh}>
            <rect width={f.vw} height={f.vh} fill="#fff" />
            <g ref={holeRef}>
              <motion.circle cx={CX} cy={CY} r={R - 0.8} fill="#000" style={{ opacity: holeOpen }} />
            </g>
          </mask>
        </defs>

        <rect width={f.vw} height={f.vh} style={{ fill: 'rgb(var(--c-canvas))' }} mask={`url(#${ID}-hole)`} />

        <motion.g style={{ opacity: appear }}>
          {/* iris: ring, inner arc and the city, all behind the eyelids */}
          <g ref={irisRef}>
            <g clipPath={`url(#${ID}-aperture)`}>
              <motion.g style={{ opacity: city }}>
                <g clipPath={`url(#${ID}-round)`} dangerouslySetInnerHTML={{ __html: sceneMarkup }} />
              </motion.g>
              <path d={IRIS.ring} fillRule="evenodd" style={{ fill: ink }} />
              <path d={IRIS.arc} fillRule="evenodd" style={{ fill: ink }} />
            </g>
          </g>

          {/* wings: the upper and lower lids. They bend towards each other when the eye closes */}
          <g ref={wingRef}>
            <motion.path d={upperLeft} fillRule="evenodd" style={{ fill: ink }} />
            <motion.path d={upperRight} fillRule="evenodd" style={{ fill: ink }} />
            <motion.path d={lowerLeft} fillRule="evenodd" fill={`url(#${ID}-fadeL)`} />
            <motion.path d={lowerRight} fillRule="evenodd" fill={`url(#${ID}-fadeR)`} />
            {/* when the lids meet, the lash line is drawn along the closing edge */}
            <motion.g style={{ opacity: lashOpacity }} fill="none" strokeLinecap="round" strokeLinejoin="round">
              <motion.path d={lashUp} style={{ stroke: ink }} strokeWidth={lashWidth} />
              <motion.path d={lashLo} style={{ stroke: ink }} strokeWidth={lashWidthLo} />
            </motion.g>
          </g>
        </motion.g>
      </svg>
    </motion.div>
  )
}
