import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
import { Aperture } from './Logo'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  block?: boolean
}

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-civic text-white shadow-sm ring-1 ring-inset ring-white/10 hover:bg-civic-600 active:bg-civic-600 disabled:bg-civic/50',
  secondary:
    'bg-paper text-navy border border-line shadow-sm hover:border-civic hover:text-civic active:bg-canvas',
  ghost: 'text-ink-soft hover:bg-navy-50 hover:text-navy',
  danger: 'bg-danger text-white shadow-sm hover:brightness-95 active:brightness-90',
  subtle: 'bg-navy-50 text-navy hover:bg-navy-100',
}

const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-[12.5px] rounded-[7px] gap-1.5',
  md: 'h-10 px-4 text-[13.5px] rounded-lg gap-2',
  lg: 'h-12 px-5 text-[15px] rounded-lg gap-2',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, block, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center font-semibold transition-all duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-70',
        'active:scale-[0.98]',
        VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading && <Aperture className="h-4 w-4" />}
      {children}
    </button>
  )
})
