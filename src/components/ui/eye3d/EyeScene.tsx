import { useEffect, useRef } from 'react'
import { createEyeEngine, type AuthMode, type EyeEngine } from './engine'

/**
 * Mounts the WebGL sculpture into a div and keeps it alive for exactly as long as the component is. The heavy parts
 * (three.js and the scene) live behind a dynamic import in the caller, so the rest of the app never pays for them.
 */
export default function EyeScene({
  mode,
  animate,
  lift,
  onReady,
  onFail,
  className,
}: {
  mode: AuthMode
  animate: boolean
  lift: number
  onReady?: () => void
  onFail?: () => void
  className?: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const engine = useRef<EyeEngine | null>(null)
  const modeRef = useRef(mode)
  const cb = useRef({ onReady, onFail })
  cb.current = { onReady, onFail }

  useEffect(() => {
    const el = host.current
    if (!el) return
    // creating the WebGL context is itself a noticeable chunk of work, so wait for an idle moment to do it
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (n: number) => void })
    let e: EyeEngine | null = null
    const go = () => {
      e = createEyeEngine(el, { animate, lift, onReady: () => cb.current.onReady?.(), onFail: () => cb.current.onFail?.() })
      engine.current = e
      e.setMode(modeRef.current)
    }
    const id = ric.requestIdleCallback ? ric.requestIdleCallback(go, { timeout: 120 }) : window.setTimeout(go, 0)
    return () => {
      if (ric.requestIdleCallback) ric.cancelIdleCallback?.(id)
      else window.clearTimeout(id)
      e?.dispose()
      engine.current = null
    }
  }, [animate, lift])

  useEffect(() => {
    modeRef.current = mode
    engine.current?.setMode(mode)
  }, [mode])

  return <div ref={host} className={className} aria-hidden />
}
