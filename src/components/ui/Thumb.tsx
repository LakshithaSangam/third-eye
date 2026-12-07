import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * A small report or clip thumbnail. The picture wipes in when it loads and zooms gently under the cursor.
 * When there is no picture (a safety alert filed without a photo) or it fails to load, a quiet "no photo" tile is
 * shown, never a broken-image icon.
 */
export function Thumb({ src, className }: { src?: string; className?: string }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) {
    return (
      <span
        aria-label="No photo"
        className={cn('grid shrink-0 place-items-center rounded-xl border border-line bg-gradient-to-br from-civic/10 to-accent/5 text-ink-faint', className)}
      >
        <ImageOff className="h-4 w-4" />
      </span>
    )
  }
  return (
    <span className={cn('group/thumb relative block shrink-0 overflow-hidden rounded-xl border border-line', className)}>
      <img
        src={src}
        alt=""
        onError={() => setBroken(true)}
        className="fx-img-reveal h-full w-full object-cover transition-transform duration-500 ease-out group-hover/thumb:scale-[1.1]"
      />
    </span>
  )
}
