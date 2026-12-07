import { useState, type CSSProperties, type HTMLAttributes, type ReactNode, type SyntheticEvent } from 'react'
import { cn } from '@/lib/utils'

/**
 * Detection boxes are stored as fractions of the ORIGINAL photo. If the photo is
 * shown cropped (object-cover) or letterboxed (object-contain) inside a box of a
 * different shape, those fractions land in the wrong place. Everything that draws
 * boxes on a photo must therefore sit inside a box that is exactly the photo's
 * own shape. This is that box.
 */

/** the photo's width / height, measured once it loads */
export function useImageRatio(src: string | null | undefined) {
  // the measurement is stored with the src it belongs to, so a new photo never inherits the old shape
  // and a photo that loads instantly (a data URL) is not wiped by a later reset
  const [measured, setMeasured] = useState<{ src: string | null | undefined; ratio: number } | null>(null)
  const ratio = measured && measured.src === src ? measured.ratio : null
  const onLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget
    if (w && h) setMeasured({ src, ratio: w / h })
  }
  return { ratio, onLoad }
}

/** Style that makes a box exactly the photo's shape, centred, never taller than `maxVh` of the screen. */
export function fittedStyle(ratio: number | null, fallback = 1.5, maxVh = 70): CSSProperties {
  const r = ratio ?? fallback
  return { aspectRatio: `${r}`, width: `min(100%, ${(maxVh * r).toFixed(1)}vh)`, marginInline: 'auto' }
}

/** Same idea, for a media area of a known fixed shape (e.g. a 16:9 player). The fitted box is centred inside it. */
export function fittedInParent(ratio: number | null, parentRatio: number, fallback = parentRatio): CSSProperties {
  const r = ratio ?? fallback
  return {
    position: 'absolute',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    aspectRatio: `${r}`,
    width: `${Math.min(100, (r / parentRatio) * 100)}%`,
  }
}

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  src: string
  alt: string
  /** set when this sits inside a fixed-shape media area (width / height of that area) */
  inParent?: number
  imgClassName?: string
  children?: ReactNode
}

/** A photo plus an overlay layer that lines up with the photo exactly. Children are positioned in % of the photo. */
export function FittedImage({ src, alt, inParent, imgClassName, className, style, children, ...rest }: Props) {
  const { ratio, onLoad } = useImageRatio(src)
  return (
    <div
      {...rest}
      className={cn(inParent ? '' : 'relative', className)}
      style={{ ...(inParent ? fittedInParent(ratio, inParent) : fittedStyle(ratio)), ...style }}
    >
      <img
        src={src}
        alt={alt}
        onLoad={onLoad}
        draggable={false}
        className={cn('absolute inset-0 h-full w-full', imgClassName)}
      />
      {children}
    </div>
  )
}
