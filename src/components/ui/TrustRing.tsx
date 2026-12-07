import { useEffect, useId, useMemo, useState } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { CountUp } from './CountUp'

const TICKS = 60

/**
 * The civic trust score as an instrument rather than a circle with a number in it:
 *  - an outer dial of 60 ticks that light up one after another to the score
 *  - a gradient arc that sweeps in, with a glowing head that travels to the score
 *  - move the cursor round the dial and the ticks swell toward it while the centre reads that point's value
 *  - the whole dial tilts in 3D toward the cursor
 * Purely presentational: it shows the same number it is given.
 */
export function TrustRing({
  value,
  from = '#86F0C0',
  to = '#34BE6C',
  size = 220,
  caption = 'out of 100',
}: {
  value: number
  from?: string
  to?: string
  size?: number
  caption?: string
}) {
  const id = useId()
  const stroke = 12
  const inset = 22 // room for the tick dial
  const r = (size - stroke) / 2 - inset
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, value))
  const [hover, setHover] = useState<number | null>(null) // 0..1 around the dial

  const lit = Math.round((pct / 100) * TICKS)
  const ticks = useMemo(() => Array.from({ length: TICKS }, (_, i) => i), [])
  const hoverIdx = hover === null ? null : hover * TICKS

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    const dx = e.clientX - (b.left + b.width / 2)
    const dy = e.clientY - (b.top + b.height / 2)
    // angle clockwise from 12 o'clock, 0..1
    const a = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1
    setHover(a)
  }

  const cx = size / 2
  // the glowing head rides the arc: a motion value from 0 to the score, mapped to a point on the circle
  const prog = useMotionValue(0)
  const headX = useTransform(prog, (p) => cx + r * Math.cos(2 * Math.PI * p))
  const headY = useTransform(prog, (p) => cx + r * Math.sin(2 * Math.PI * p))
  useEffect(() => {
    const controls = animate(prog, pct / 100, { duration: 1.4, ease: [0.22, 1, 0.36, 1] })
    return () => controls.stop()
  }, [pct, prog])

  return (
    <div
      data-tilt="9"
      className="relative"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Civic Trust score ${Math.round(pct)} out of 100`}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
    >
      <div aria-hidden className="absolute inset-6 rounded-full opacity-60 blur-2xl" style={{ background: `radial-gradient(circle, ${to}55, transparent 70%)` }} />
      <svg width={size} height={size} className="relative">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        </defs>

        {/* the dial */}
        {ticks.map((i) => {
          const a = (i / TICKS) * 2 * Math.PI - Math.PI / 2
          const on = i < lit
          // how close the cursor is to this tick (wrapping round the dial)
          let near = 0
          if (hoverIdx !== null) {
            const d = Math.min(Math.abs(i - hoverIdx), TICKS - Math.abs(i - hoverIdx))
            near = Math.max(0, 1 - d / 5)
          }
          const r1 = size / 2 - 9 - near * 5
          const r2 = size / 2 - 3
          return (
            <motion.line
              key={i}
              x1={cx + Math.cos(a) * r1}
              y1={cx + Math.sin(a) * r1}
              x2={cx + Math.cos(a) * r2}
              y2={cx + Math.sin(a) * r2}
              stroke={on ? `url(#${id})` : 'currentColor'}
              className={on ? undefined : 'text-ink/15'}
              strokeWidth={i % 5 === 0 ? 2.4 : 1.6}
              strokeLinecap="round"
              initial={{ opacity: 0 }}
              animate={{ opacity: on ? 0.55 + near * 0.45 : 0.5 + near * 0.5 }}
              transition={{ delay: on ? 0.25 + (i / Math.max(1, lit)) * 0.9 : 0, duration: 0.25 }}
            />
          )
        })}

        <g transform={`rotate(-90 ${cx} ${cx})`}>
          <circle cx={cx} cy={cx} r={r} fill="none" className="stroke-ink/10" strokeWidth={stroke} />
          <motion.circle
            cx={cx}
            cy={cx}
            r={r}
            fill="none"
            stroke={`url(#${id})`}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c - (c * pct) / 100 }}
            transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          />
          {/* the glowing head that rides the arc to the score */}
          <motion.circle cx={headX} cy={headY} r={stroke / 2 + 3} fill={to} opacity={0.28} />
          <motion.circle cx={headX} cy={headY} r={stroke / 2 - 1.5} fill="#fff" />
        </g>
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        {hover === null ? (
          <>
            <CountUp value={Math.round(pct)} duration={1300} className="stat text-[56px] leading-none" />
            <span className="mt-1 text-[12px] font-medium text-ink-faint">{caption}</span>
          </>
        ) : (
          <>
            <span className="stat text-[56px] leading-none tabular-nums">{Math.round(hover * 100)}</span>
            <span className="mt-1 text-[12px] font-medium text-ink-faint">{hover * 100 <= pct ? 'you have reached this' : `${Math.round(hover * 100 - pct)} to go`}</span>
          </>
        )}
      </div>
    </div>
  )
}
