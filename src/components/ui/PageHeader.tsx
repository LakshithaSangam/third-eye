import type { ReactNode } from 'react'
import { motion, useScroll, useTransform } from 'framer-motion'

const EASE = [0.22, 1, 0.36, 1] as const

export function PageHeader({
  title,
  description,
  kicker,
  actions,
}: {
  title: string
  description?: string
  /** short label above the title; defaults to a generic section tag */
  kicker?: string
  actions?: ReactNode
}) {
  // a soft glow behind the header drifts slower than the page as you scroll (parallax; the page itself scrolls natively)
  const { scrollY } = useScroll()
  const glowY = useTransform(scrollY, [0, 500], [0, -70])
  const words = title.split(' ')
  return (
    <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <motion.div
        aria-hidden
        style={{ y: glowY }}
        className="pointer-events-none absolute -left-10 -top-16 -z-10 h-56 w-[28rem] rounded-full bg-civic/15 blur-3xl"
      />
      <div className="min-w-0">
        <motion.p
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, ease: EASE }}
          className="mb-2 inline-flex items-center gap-2 text-[12px] font-medium text-civic-600"
        >
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-civic-bright shadow-[0_0_10px_2px_rgb(var(--c-civic)/0.6)]" />
          {kicker ?? 'Third Eye'}
        </motion.p>
        <h1 className="text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[34px]">
          {words.map((w, i) => (
            <span key={i}>
              <span className="inline-block overflow-hidden pb-[0.12em] align-bottom">
                <motion.span
                  className="inline-block"
                  initial={{ y: '110%' }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.65, delay: 0.05 + i * 0.05, ease: EASE }}
                >
                  {w}
                </motion.span>
              </span>
              {i < words.length - 1 ? ' ' : ''}
            </span>
          ))}
        </h1>
        {description && (
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.25, ease: EASE }}
            className="mt-2.5 max-w-2xl text-[14.5px] leading-relaxed text-ink-soft"
          >
            {description}
          </motion.p>
        )}
      </div>
      {actions && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.3, ease: EASE }}
          className="flex shrink-0 items-center gap-2"
        >
          {actions}
        </motion.div>
      )}
    </div>
  )
}
