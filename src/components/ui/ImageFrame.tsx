import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function ImageFrame({
  src,
  alt,
  children,
  className,
  ratio = 'aspect-[3/2]',
  caption,
}: {
  src: string
  alt: string
  children?: ReactNode
  className?: string
  ratio?: string
  caption?: ReactNode
}) {
  return (
    <figure className={cn('overflow-hidden rounded-xl border border-line bg-navy-900', className)}>
      <div className={cn('relative w-full', ratio)}>
        <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
        {children}
      </div>
      {caption && (
        <figcaption className="flex items-center justify-between gap-2 bg-paper px-3 py-2 text-[11.5px] font-semibold text-ink-soft">
          {caption}
        </figcaption>
      )}
    </figure>
  )
}
