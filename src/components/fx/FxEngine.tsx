import { useEffect, useRef } from 'react'

/**
 * The interaction engine. One set of passive, delegated listeners (no per-button listeners, no re-renders) that
 * adds a few carefully chosen behaviours to any element that opts in with a data attribute:
 *
 *   data-magnetic="0.25"   the element leans toward the cursor; [data-mag-inner] inside it leans a little further
 *   data-tilt="8"          the element tilts in 3D toward the cursor (max degrees)
 *   data-ripple            a soft ripple from the click point (clipped to [data-ripple-host] if present)
 *   .card / .fx-spot       a soft light follows the cursor (CSS reads --mx / --my)
 *
 * Plus a quiet ring that trails the mouse and swells over things you can press. The real cursor is never hidden,
 * the ring never captures a click, and it steps aside over text fields.
 *
 * Safety rules (this is what keeps the page itself perfectly still):
 *  - Only the element that opts in ever moves, never a container, and never by more than a few pixels. The shift is
 *    bounded by the element's own size (see `reach`) however far or fast the pointer travels, and elements that are
 *    large (a panel, a card, a wide section) are never made magnetic at all.
 *  - The pointer's offset is measured from the element's RESTING centre (its current shift is subtracted), so the
 *    element can never chase the cursor or drift out from under it.
 *  - Smoothing is time based, so it feels the same at 60 Hz and 144 Hz; scrolling, cancelling or leaving the window
 *    lets everything settle back to rest at once.
 *
 * Everything is off for touch / pen input and for people who ask for reduced motion (ripples included).
 * It animates only `translate`, `rotate`-style CSS vars and opacity, so it stays on the GPU and composes with Tailwind transforms.
 */
const INTERACTIVE = 'a[href],button,[role="button"],[role="switch"],[role="tab"],summary,select,label[for],[data-cursor="link"]'
const TEXTY = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),textarea,[contenteditable="true"]'

interface Mag {
  el: HTMLElement
  inner: HTMLElement | null
  x: number
  y: number
  tx: number
  ty: number
}

/** elements bigger than this are layout, not controls: they never lean toward the cursor */
const MAX_MAGNETIC = { w: 520, h: 150 }
/** nor do they tilt */
const MAX_TILT = { w: 560, h: 440 }
/** the furthest an element may shift, in px: a fraction of its own short side, held between 1.5 and 8 */
const reach = (r: DOMRect, k: number) => Math.min(8, Math.max(1.5, Math.min(r.width, r.height) * k * 0.6))
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function FxEngine() {
  const ringRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!fine) return // touch and pen: no cursor effects at all
    const ring = ringRef.current

    let mx = -100
    let my = -100
    let rx = -100
    let ry = -100
    let raf = 0
    let last = 0
    let ringVisible = false
    const mags = new Map<HTMLElement, Mag>()
    let curMag: HTMLElement | null = null
    let curTilt: HTMLElement | null = null

    const apply = (m: Mag) => {
      m.el.style.translate = `${m.x.toFixed(2)}px ${m.y.toFixed(2)}px`
      if (m.inner) m.inner.style.translate = `${(m.x * 0.7).toFixed(2)}px ${(m.y * 0.7).toFixed(2)}px`
    }

    const tick = (now: number) => {
      raf = 0
      const dt = Math.min(64, last ? now - last : 16)
      last = now
      const kMag = 1 - Math.exp(-dt / 70) // time-based smoothing: ~70 ms for controls
      const kRing = 1 - Math.exp(-dt / 52) // and a touch quicker for the ring
      let busy = false
      // magnetic easing
      mags.forEach((m, el) => {
        m.x += (m.tx - m.x) * kMag
        m.y += (m.ty - m.y) * kMag
        if (Math.abs(m.tx - m.x) < 0.05 && Math.abs(m.ty - m.y) < 0.05) {
          m.x = m.tx
          m.y = m.ty
          if (m.tx === 0 && m.ty === 0 && el !== curMag) {
            el.style.translate = ''
            if (m.inner) m.inner.style.translate = ''
            mags.delete(el)
            return
          }
        } else busy = true
        apply(m)
      })
      // the ring trails the cursor
      if (ring && fine) {
        rx += (mx - rx) * kRing
        ry += (my - ry) * kRing
        ring.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`
        if (Math.abs(mx - rx) > 0.3 || Math.abs(my - ry) > 0.3) busy = true
      }
      if (busy) raf = requestAnimationFrame(tick)
    }
    const kick = () => {
      if (!raf) {
        last = 0
        raf = requestAnimationFrame(tick)
      }
    }

    const release = (el: HTMLElement | null) => {
      if (!el) return
      const m = mags.get(el)
      if (m) {
        m.tx = 0
        m.ty = 0
      }
    }
    const resetTilt = (el: HTMLElement | null) => {
      if (!el) return
      el.style.setProperty('--rx', '0deg')
      el.style.setProperty('--ry', '0deg')
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      mx = e.clientX
      my = e.clientY
      const t = e.target instanceof Element ? e.target : null

      if (ring) {
        if (!ringVisible) {
          rx = mx
          ry = my
          ringVisible = true
          ring.dataset.on = '1'
        }
        const texty = !!t?.closest(TEXTY)
        const link = !texty && !!t?.closest(INTERACTIVE)
        const next = texty ? 'text' : link ? 'link' : 'idle'
        if (ring.dataset.state !== next && ring.dataset.state !== 'down') ring.dataset.state = next
      }

      // a soft light follows the cursor across cards and spotlight surfaces
      const sp = t?.closest<HTMLElement>('.card, .fx-spot')
      if (sp) {
        const r = sp.getBoundingClientRect()
        sp.style.setProperty('--mx', `${mx - r.left}px`)
        sp.style.setProperty('--my', `${my - r.top}px`)
      }

      // magnetic controls lean toward the cursor
      let mg = t?.closest<HTMLElement>('[data-magnetic]') ?? null
      if (mg) {
        const b = mg.getBoundingClientRect()
        if (b.width > MAX_MAGNETIC.w || b.height > MAX_MAGNETIC.h) mg = null // a panel, not a control
      }
      if (mg !== curMag) {
        release(curMag)
        curMag = mg && !(mg as HTMLButtonElement).disabled ? mg : null
        if (curMag && !mags.has(curMag)) {
          mags.set(curMag, { el: curMag, inner: curMag.querySelector<HTMLElement>('[data-mag-inner]'), x: 0, y: 0, tx: 0, ty: 0 })
        }
      }
      if (curMag) {
        const m = mags.get(curMag)
        if (m) {
          const r = curMag.getBoundingClientRect()
          const k = parseFloat(curMag.dataset.magnetic || '0.25') || 0.25
          // where the pointer is within the element, measured from its RESTING centre (its own shift taken back out)
          const nx = clamp((mx - (r.left + r.width / 2 - m.x)) / (r.width / 2), -1, 1)
          const ny = clamp((my - (r.top + r.height / 2 - m.y)) / (r.height / 2), -1, 1)
          const max = reach(r, k)
          m.tx = nx * max
          m.ty = ny * max
        }
      }

      // 3D tilt
      let tl = t?.closest<HTMLElement>('[data-tilt]') ?? null
      if (tl) {
        const b = tl.getBoundingClientRect()
        if (b.width > MAX_TILT.w || b.height > MAX_TILT.h) tl = null
      }
      if (tl !== curTilt) {
        resetTilt(curTilt)
        curTilt = tl
      }
      if (curTilt) {
        const r = curTilt.getBoundingClientRect()
        const max = parseFloat(curTilt.dataset.tilt || '6') || 6
        const px = clamp((mx - r.left) / r.width - 0.5, -0.5, 0.5)
        const py = clamp((my - r.top) / r.height - 0.5, -0.5, 0.5)
        curTilt.style.setProperty('--rx', `${(-py * max).toFixed(2)}deg`)
        curTilt.style.setProperty('--ry', `${(px * max).toFixed(2)}deg`)
      }
      kick()
    }

    const onLeaveWindow = () => {
      if (ring) {
        ring.dataset.on = '0'
        ringVisible = false
      }
      release(curMag)
      curMag = null
      resetTilt(curTilt)
      curTilt = null
      kick()
    }

    // scrolling moves things under a still pointer, and a cancelled pointer never reports leaving: settle everything
    const settle = () => {
      release(curMag)
      curMag = null
      resetTilt(curTilt)
      curTilt = null
      kick()
    }

    const onDown = (e: PointerEvent) => {
      if (ring && e.pointerType === 'mouse') ring.dataset.state = 'down'
      const t = e.target instanceof Element ? e.target : null
      const el = t?.closest<HTMLElement>('[data-ripple]')
      if (!el || (el as HTMLButtonElement).disabled) return
      const host = el.querySelector<HTMLElement>(':scope > [data-ripple-host]') ?? el
      const r = host.getBoundingClientRect()
      const size = Math.max(r.width, r.height) * 2.2
      const s = document.createElement('span')
      s.className = 'fx-ripple'
      s.style.width = s.style.height = `${size}px`
      s.style.left = `${e.clientX - r.left}px`
      s.style.top = `${e.clientY - r.top}px`
      s.addEventListener('animationend', () => s.remove(), { once: true })
      host.appendChild(s)
    }
    const onUp = () => {
      if (ring && ring.dataset.state === 'down') ring.dataset.state = 'idle'
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    window.addEventListener('pointercancel', settle, { passive: true })
    window.addEventListener('scroll', settle, { passive: true, capture: true })
    window.addEventListener('blur', settle)
    document.documentElement.addEventListener('mouseleave', onLeaveWindow)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', settle)
      window.removeEventListener('scroll', settle, { capture: true })
      window.removeEventListener('blur', settle)
      document.documentElement.removeEventListener('mouseleave', onLeaveWindow)
      if (raf) cancelAnimationFrame(raf)
      mags.forEach((m) => {
        m.el.style.translate = ''
        if (m.inner) m.inner.style.translate = ''
      })
    }
  }, [])

  return <div ref={ringRef} aria-hidden className="fx-cursor" data-on="0" data-state="idle" />
}
