import { cn } from '@/lib/utils'

/**
 * Third Eye's logo: an eye holding a city street at sunrise. The artwork has a dark
 * ink, so on the dark theme it sits on a paper-coloured tile.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <img
      src="/logo-eye.png"
      alt="Third Eye"
      draggable={false}
      className={cn('h-8 w-auto select-none', className)}
    />
  )
}

/** A spinning aperture — the app's loading state. */
export function Aperture({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('h-5 w-5', className)} aria-hidden>
      <circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.25" />
      <circle cx="16" cy="16" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.35" />
      <path
        d="M16 4 A12 12 0 0 1 28 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="origin-center animate-aperture"
      />
      <circle cx="16" cy="16" r="2" fill="currentColor" />
    </svg>
  )
}

export function Wordmark({
  className,
  subtitle = true,
  onDark = false,
}: {
  className?: string
  subtitle?: boolean
  /** sitting on a dark panel: paper tile behind the logo, light text */
  onDark?: boolean
}) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <span
        className={cn(
          'grid shrink-0 place-items-center rounded-lg px-1.5 py-1 dark:bg-[#F2EEEB]',
          onDark && 'bg-[#F2EEEB]',
        )}
      >
        <LogoMark className="h-7" />
      </span>
      <div className="leading-none">
        <div className={cn('text-[15px] font-extrabold tracking-tight', onDark ? 'text-white' : 'text-navy')}>
          Third Eye
        </div>
        {subtitle && (
          <div
            className={cn(
              'mt-1 whitespace-nowrap font-mono text-[8.5px] font-semibold uppercase tracking-[0.12em]',
              onDark ? 'text-white/60' : 'text-ink-faint',
            )}
          >
            See · Verify · Improve
          </div>
        )}
      </div>
    </div>
  )
}

/** The full logo (eye plus the THIRD EYE wordmark), for large brand spots. */
export function LogoFull({ className }: { className?: string }) {
  return (
    <img
      src="/logo-full.png"
      alt="Third Eye"
      draggable={false}
      className={cn('h-auto w-56 select-none', className)}
    />
  )
}
