import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Aperture } from './Logo'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  block?: boolean
  /** adds an arrow that slides out and back in on hover, for the main "go" actions */
  arrow?: boolean
}

/**
 * Each kind of button has its own feel (see FxEngine for the pointer behaviour):
 *  primary / danger  magnetic: leans toward the cursor, label rolls, a light sweeps across, soft glow swells
 *  secondary         a spotlight follows the cursor across the glass
 *  subtle / ghost    quiet: colour wash only, still a tactile press
 */
const VARIANTS: Record<Variant, string> = {
  primary:
    'btn-shine bg-gradient-to-b from-civic-bright to-civic text-civic-on shadow-[0_1px_0_rgb(255_255_255/0.18)_inset,0_8px_20px_-8px_rgb(var(--c-civic)/0.7)] hover:shadow-[0_1px_0_rgb(255_255_255/0.2)_inset,0_16px_36px_-8px_rgb(var(--c-civic)/0.95)] hover:-translate-y-px disabled:opacity-50 disabled:shadow-none',
  secondary:
    'fx-spot bg-ink/[0.04] text-ink border border-line shadow-sm backdrop-blur hover:border-civic/50 hover:bg-civic/10 hover:text-civic-600 active:bg-civic/15',
  ghost: 'text-ink-soft hover:bg-navy-50 hover:text-navy',
  danger: 'btn-shine bg-danger text-white shadow-sm hover:shadow-[0_14px_30px_-10px_rgb(var(--c-danger)/0.9)] hover:-translate-y-px active:brightness-90',
  subtle: 'bg-civic/10 text-civic-600 hover:bg-civic/20',
}

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-[13px] rounded-xl gap-1.5',
  md: 'h-11 px-5 text-[14px] rounded-xl gap-2',
  lg: 'h-12 px-6 text-[15px] rounded-2xl gap-2',
}

const MAGNETIC: Partial<Record<Variant, string>> = { primary: '0.22', danger: '0.18', secondary: '0.12', subtle: '0.12' }

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, block, arrow, className, children, disabled, ...rest },
  ref,
) {
  // plain text labels roll up to reveal a twin on hover; labels that carry icons or markup are left exactly as they are
  const label =
    typeof children === 'string' && (variant === 'primary' || variant === 'danger') ? (
      <span className="btn-roll">
        <span>{children}</span>
        <span aria-hidden>{children}</span>
      </span>
    ) : (
      children
    )
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      data-magnetic={MAGNETIC[variant]}
      data-ripple
      className={cn(
        'relative inline-flex select-none items-center justify-center overflow-hidden font-semibold transition-[background-color,border-color,color,box-shadow,transform,filter,opacity] duration-200 ease-out',
        'focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-70',
        VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      <span data-mag-inner className="relative z-[1] inline-flex items-center justify-center gap-[inherit]">
        {loading && <Aperture className="h-4 w-4" />}
        {label}
        {arrow && !loading && (
          <span className="btn-arrow" aria-hidden>
            <ArrowRight />
            <ArrowRight />
          </span>
        )}
      </span>
    </button>
  )
})
