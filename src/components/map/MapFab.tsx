import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/**
 * The floating controls on the map: zoom, locate, full screen, "Feed and alerts", "Back to my location".
 * One look for all of them, so they read as one family: round or pill shaped, a soft shadow, 44 px to tap,
 * and a gentle 8% grow on hover.
 */
const BASE =
  'inline-flex select-none items-center justify-center overflow-hidden border border-line/80 bg-paper/95 text-ink-soft shadow-fab backdrop-blur ' +
  'transition duration-200 ease-out hover:scale-[1.08] hover:text-civic hover:shadow-fab-hover active:scale-95 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transform-none disabled:pointer-events-none disabled:opacity-40'

/** `relative` only when the caller has not placed the control itself: `relative` and `absolute` both set means `relative` wins and the control drifts off-screen */
const pos = (className?: string) => (className && /(^|\s)(absolute|fixed|sticky)(\s|$)/.test(className) ? '' : 'relative')

/** a round icon button */
export const MapFab = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }>(function MapFab(
  { className, active, type = 'button', ...rest },
  ref,
) {
  return <button ref={ref} type={type} data-map-control data-ripple data-magnetic="0.16" className={cn(BASE, pos(className), 'h-11 w-11 rounded-full', active && 'bg-civic/10 text-civic shadow-[0_0_0_1px_rgb(var(--c-civic)/0.4),0_8px_22px_-6px_rgb(var(--c-civic)/0.55)]', className)} {...rest} />
})

/** a pill with a label, for the controls that say something */
export const MapPill = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(function MapPill(
  { className, type = 'button', ...rest },
  ref,
) {
  return <button ref={ref} type={type} data-map-control data-ripple data-magnetic="0.1" className={cn(BASE, pos(className), 'h-11 gap-2 rounded-full px-4 text-[13px] font-semibold text-ink', className)} {...rest} />
})

/** two or more icon buttons stacked in one capsule, like the zoom controls */
export function MapFabStack({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-map-control
      className={cn(
        'flex w-11 flex-col items-center overflow-hidden rounded-full border border-line/80 bg-paper/95 text-ink-soft shadow-fab backdrop-blur',
        'transition duration-200 ease-out hover:scale-[1.08] hover:shadow-fab-hover motion-reduce:transform-none',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  )
}

/** one button inside a MapFabStack */
export const MapFabStackButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(function MapFabStackButton(
  { className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'flex h-11 w-11 items-center justify-center transition-colors hover:bg-civic/10 hover:text-civic active:bg-civic/20 [&>svg]:transition-transform [&>svg]:duration-200 active:[&>svg]:scale-75 hover:[&>svg]:scale-110',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
      {...rest}
    />
  )
})
