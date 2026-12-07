import { useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * Scroll-driven reveal for a whole page. Wrap a page's content in this and its cards and `[data-reveal]` blocks
 * fade and rise into place as they enter the viewport (GSAP ScrollTrigger, loaded lazily).
 *
 * It never takes over scrolling: the page scrolls natively and these are plain triggers. Things already on screen
 * reveal straight away with a short stagger. Fail-safes: anything still hidden after 3 s is shown, nothing is
 * hidden for people who prefer reduced motion, and `data-no-reveal` opts an element (or a subtree) out, which is
 * used for elements another animation already controls.
 */
const SELECTOR = '.card, [data-reveal]'

export function RevealRoot({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const root = ref.current
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const items = Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter(
      (el) => !el.closest('[data-no-reveal],[role="dialog"],.maplibregl-map'),
    )
    if (!items.length) return

    // hide before the first paint, so nothing flashes
    items.forEach((el) => {
      el.removeAttribute('data-fx-done')
      el.setAttribute('data-fx-item', '')
    })
    const done = (el: HTMLElement) => {
      el.setAttribute('data-fx-done', '')
      el.style.removeProperty('opacity')
      el.style.removeProperty('transform')
      el.style.removeProperty('will-change')
    }

    let cancelled = false
    let kill: (() => void) | null = null
    const safety = window.setTimeout(() => items.forEach(done), 3000)

    ;(async () => {
      try {
        const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')])
        if (cancelled) return
        gsap.registerPlugin(ScrollTrigger)
        const triggers = ScrollTrigger.batch(items, {
          start: 'top 94%',
          once: true,
          onEnter: (batch) => {
            gsap.fromTo(
              batch,
              { opacity: 0, y: 24 },
              {
                opacity: 1,
                y: 0,
                duration: 0.75,
                ease: 'power3.out',
                stagger: 0.07,
                overwrite: true,
                onComplete: () => batch.forEach((el) => done(el as HTMLElement)),
              },
            )
          },
        })
        kill = () => triggers.forEach((t) => t.kill())
      } catch {
        items.forEach(done)
      }
    })()

    return () => {
      cancelled = true
      window.clearTimeout(safety)
      kill?.()
      items.forEach(done)
    }
  }, [])

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
