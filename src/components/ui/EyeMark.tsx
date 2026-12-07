import { memo } from 'react'
import { IRIS, LIDS, type Shape } from './intro/artwork'
import sceneMarkup from './intro/scene.svg?raw'

/**
 * The Third Eye mark as live vector artwork (the same drawing the opening animation uses), so it is crisp at any size
 * and takes its ink from the current theme instead of needing a light tile behind it. Static: no animation, no image file.
 * The ids inside the scene are renamed so this can sit on a page at the same time as the intro without clashing.
 */
const SCENE = sceneMarkup.replace(/te-/g, 'em-')

function toPath(shape: Shape): string {
  let d = ''
  let i = 0
  for (const c of shape.c) {
    if (c === 'Z') d += 'Z'
    else {
      const n = c === 'C' ? 3 : 1
      d += c
      for (let k = 0; k < n; k++, i += 2) d += `${shape.p[i]} ${shape.p[i + 1]}${k < n - 1 ? ' ' : ''}`
    }
  }
  return d
}
const PATHS = {
  upperLeft: toPath(LIDS.upperLeft),
  upperRight: toPath(LIDS.upperRight),
  lowerLeft: toPath(LIDS.lowerLeft),
  lowerRight: toPath(LIDS.lowerRight),
}

export const EyeMark = memo(function EyeMark({ className, label = 'Third Eye' }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 600 306"
      role="img"
      aria-label={label}
      className={className}
      style={{ color: 'rgb(var(--c-ink))', display: 'block' }}
      shapeRendering="geometricPrecision"
    >
      <defs>
        <linearGradient id="em-fadeL" gradientUnits="userSpaceOnUse" x1="70" y1="190" x2="250" y2="300">
          <stop offset="0" stopColor="currentColor" />
          <stop offset="0.45" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id="em-fadeR" gradientUnits="userSpaceOnUse" x1="530" y1="190" x2="345" y2="300">
          <stop offset="0" stopColor="currentColor" />
          <stop offset="0.45" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.4" />
        </linearGradient>
        <clipPath id="em-round">
          <circle cx="303" cy="169" r="124.6" />
        </clipPath>
      </defs>
      <g clipPath="url(#em-round)" dangerouslySetInnerHTML={{ __html: SCENE }} />
      <path d={IRIS.ring} fill="currentColor" fillRule="evenodd" />
      <path d={IRIS.arc} fill="currentColor" fillRule="evenodd" />
      <path d={PATHS.upperLeft} fill="currentColor" fillRule="evenodd" />
      <path d={PATHS.upperRight} fill="currentColor" fillRule="evenodd" />
      <path d={PATHS.lowerLeft} fill="url(#em-fadeL)" fillRule="evenodd" />
      <path d={PATHS.lowerRight} fill="url(#em-fadeR)" fillRule="evenodd" />
    </svg>
  )
})
