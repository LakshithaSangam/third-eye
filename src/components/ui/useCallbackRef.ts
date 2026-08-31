import { useCallback, useRef } from 'react'

/** Returns a stable function identity that always calls the latest `fn`. */
export function useCallbackRef<Args extends unknown[], R>(
  fn: (...args: Args) => R,
): (...args: Args) => R {
  const ref = useRef(fn)
  ref.current = fn
  return useCallback((...args: Args) => ref.current(...args), [])
}
