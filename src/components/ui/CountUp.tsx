import { useEffect, useRef, useState } from 'react'

/** A number that counts up the first time it scrolls into view (and eases to new values after). Shows the final value at once for reduced motion. */
export function CountUp({
  value,
  duration = 900,
  className,
}: {
  value: number
  duration?: number
  className?: string
}) {
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [display, setDisplay] = useState(reduce ? value : 0)
  const [seen, setSeen] = useState(reduce)
  const from = useRef(reduce ? value : 0)
  const ref = useRef<HTMLSpanElement>(null)

  // wait until the number is actually on screen, so a figure further down the page counts when you reach it
  useEffect(() => {
    if (seen) return
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true)
          io.disconnect()
        }
      },
      { threshold: 0.4 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [seen])

  useEffect(() => {
    if (!seen) return
    if (reduce) {
      setDisplay(value)
      return
    }
    const start = performance.now()
    const initial = from.current
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 4)
      setDisplay(Math.round(initial + (value - initial) * eased))
      if (t < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration, seen, reduce])

  return (
    <span ref={ref} className={className}>
      {display.toLocaleString()}
    </span>
  )
}
