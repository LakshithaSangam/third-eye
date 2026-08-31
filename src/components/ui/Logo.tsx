import { cn } from '@/lib/utils'

/**
 * Third Eye's signature mark — an aperture / radar iris inside a civic shield.
 * Concentric rings + a scanning tick echo through the app (loaders, markers).
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('h-8 w-8', className)} aria-hidden>
      <path
        d="M32 4 10 13v17c0 14.5 9 23.5 22 29 13-5.5 22-14.5 22-29V13L32 4Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
      />
      <circle cx="32" cy="31" r="12.5" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.5" />
      <circle cx="32" cy="31" r="7.5" fill="none" stroke="#0E7C86" strokeWidth="2.5" />
      <circle cx="32" cy="31" r="2.6" fill="#0E7C86" />
      {/* scanning tick */}
      <path d="M32 31 L32 16" stroke="#0E7C86" strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />
    </svg>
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

export function Wordmark({ className, subtitle = true }: { className?: string; subtitle?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <LogoMark className="h-8 w-8 text-navy" />
      <div className="leading-none">
        <div className="text-[15px] font-extrabold tracking-tight text-navy">Third Eye</div>
        {subtitle && (
          <div className="mt-1 font-mono text-[9.5px] font-semibold uppercase tracking-eyebrow text-ink-faint">
            Civic Intelligence
          </div>
        )}
        <div className="mt-0.5 font-mono text-[8.5px] font-medium uppercase tracking-eyebrow text-ink-faint/70">
          by CityEyes
        </div>
      </div>
    </div>
  )
}
