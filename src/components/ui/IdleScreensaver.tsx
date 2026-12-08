import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Intro, introIsOver } from './SplashScreen'

/**
 * After IDLE_MS with no input, the opening eye comes back and blinks. The first move, tap or key press plays the
 * opening sequence's travel through the iris, back to the page exactly as it was (it stays mounted underneath).
 *
 * `localStorage['thirdeye:idle'] = 'off'` switches the screensaver off on that device.
 */
const IDLE_MS = 15_000
/** the app's own signs that it is working: spinners, the loading aperture, the AI scan line */
const WORKING = '.animate-spin, .animate-aperture, .animate-scan-y, [aria-busy="true"]'
const NOT_TYPING = ['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'file', 'image', 'color']

const EVENTS = [
  'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel',
  'keydown', 'keypress', 'keyup', 'touchstart', 'touchmove', 'touchend', 'scroll', 'input', 'focusin',
]
const WAKES = new Set(['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart', 'touchmove'])
const PASSES = new Set(['scroll', 'input', 'focusin']) // these can be caused by the app itself

/** true while covering the page would get in the way */
function appInUse(): boolean {
  // another window has focus: a file picker, the camera app or the Google sign-in pop-up
  if (document.visibilityState !== 'visible' || !document.hasFocus()) return true
  const el = document.activeElement as HTMLElement | null
  if (el) {
    if (el.isContentEditable || ['TEXTAREA', 'SELECT', 'IFRAME'].includes(el.tagName)) return true
    if (el.tagName === 'INPUT' && !NOT_TYPING.includes((el as HTMLInputElement).type)) return true
  }
  if (Array.from(document.querySelectorAll(WORKING)).some((e) => e.getClientRects().length > 0)) return true
  return Array.from(document.querySelectorAll('video')).some((v) => !v.paused && !v.ended)
}

type Phase = 'off' | 'idle' | 'waking'

export function IdleScreensaver() {
  const [phase, setPhase] = useState<Phase>('off')
  const phaseRef = useRef<Phase>('off')
  const rearm = useRef<() => void>(() => undefined)

  const go = useCallback((p: Phase) => {
    phaseRef.current = p
    setPhase(p)
  }, [])

  useEffect(() => {
    try {
      if (localStorage.getItem('thirdeye:idle') === 'off') return
    } catch {
      /* storage blocked: keep the screensaver */
    }
    let timer = 0
    let mark: { x: number; y: number } | null = null // last place the pointer really moved to

    const arm = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!introIsOver() || appInUse()) arm()
        else go('idle')
      }, IDLE_MS)
    }
    rearm.current = arm

    const on = (e: Event) => {
      let real = true
      if (e.type === 'pointermove') {
        // browsers also fire this when something appears under a still mouse, so it must actually move
        const { clientX: x, clientY: y } = e as PointerEvent
        real = !!mark && Math.hypot(x - mark.x, y - mark.y) > 4
        if (!mark || real) mark = { x, y }
      }
      if (phaseRef.current === 'off') {
        if (real) arm()
        return
      }
      if (PASSES.has(e.type)) return
      // the touch or key that wakes the eye must not also press something on the page underneath
      e.stopPropagation()
      const key = e as KeyboardEvent
      const browserShortcut = e.type.startsWith('key') && (key.ctrlKey || key.metaKey || /^F\d+$/.test(key.key))
      if (e.cancelable && !browserShortcut) e.preventDefault()
      if (phaseRef.current === 'idle' && real && WAKES.has(e.type)) go('waking')
    }
    const back = () => {
      if (phaseRef.current === 'off') arm()
    }

    const opts = { capture: true, passive: false } as const
    EVENTS.forEach((n) => window.addEventListener(n, on, opts))
    window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', back)
    arm()
    return () => {
      window.clearTimeout(timer)
      EVENTS.forEach((n) => window.removeEventListener(n, on, opts))
      window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [go])

  const done = useCallback(() => {
    go('off')
    rearm.current()
  }, [go])

  if (phase === 'off') return null
  return createPortal(
    <motion.div
      className="fixed inset-0 z-[300] cursor-pointer"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.7 }}
      data-idle={phase}
    >
      <Intro mode={null} idle={{ waking: phase === 'waking' }} onDone={done} />
    </motion.div>,
    document.body,
  )
}
