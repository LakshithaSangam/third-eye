import { useCallbackRef } from './useCallbackRef'
import { useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { Columns2, RectangleHorizontal, Sparkles, ZoomIn, ZoomOut } from 'lucide-react'
import type { BoundingBox } from '@/types'
import { clamp, cn } from '@/lib/utils'
import { BoundingBoxes } from './BoundingBoxes'
import { Button } from './Button'

interface Props {
  before: string
  after: string
  changedRegions?: BoundingBox[]
}

const MIN_ZOOM = 1
const MAX_ZOOM = 4

export function BeforeAfter({ before, after, changedRegions = [] }: Props) {
  const [mode, setMode] = useState<'slider' | 'split'>('slider')
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [slider, setSlider] = useState(50)
  const [showChanges, setShowChanges] = useState(true)

  const dragState = useRef<{ mode: 'pan' | 'slider' | null; startX: number; startY: number; ox: number; oy: number }>(
    { mode: null, startX: 0, startY: 0, ox: 0, oy: 0 },
  )
  const containerRef = useRef<HTMLDivElement>(null)

  const clampOffset = useCallbackRef((next: { x: number; y: number }, z: number) => {
    const el = containerRef.current
    if (!el) return next
    const maxX = ((z - 1) * el.clientWidth) / 2
    const maxY = ((z - 1) * el.clientHeight) / 2
    return { x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) }
  })

  const applyZoom = (delta: number, cx?: number, cy?: number) => {
    setZoom((z) => {
      const nz = clamp(+(z * (delta > 0 ? 0.86 : 1.16)).toFixed(3), MIN_ZOOM, MAX_ZOOM)
      if (nz === MIN_ZOOM) {
        setOffset({ x: 0, y: 0 })
      } else if (cx != null && cy != null && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()
        const px = cx - rect.left - rect.width / 2
        const py = cy - rect.top - rect.height / 2
        setOffset((o) => clampOffset({ x: o.x - (px * (nz - z)) / z, y: o.y - (py * (nz - z)) / z }, nz))
      }
      return nz
    })
  }

  const onWheel = (e: ReactWheelEvent) => {
    e.preventDefault()
    applyZoom(e.deltaY, e.clientX, e.clientY)
  }

  const onPointerDown = (e: ReactPointerEvent, kind: 'pan' | 'slider') => {
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    dragState.current = { mode: kind, startX: e.clientX, startY: e.clientY, ox: offset.x, oy: offset.y }
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    const st = dragState.current
    if (!st.mode) return
    if (st.mode === 'pan') {
      if (zoom === 1) return
      setOffset(clampOffset({ x: st.ox + (e.clientX - st.startX), y: st.oy + (e.clientY - st.startY) }, zoom))
    } else if (st.mode === 'slider' && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      setSlider(clamp(((e.clientX - rect.left) / rect.width) * 100, 4, 96))
    }
  }

  const endDrag = () => {
    dragState.current.mode = null
  }

  const transform = `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`

  const Layer = ({ src, label, withBoxes }: { src: string; label: string; withBoxes?: boolean }) => (
    <div className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 origin-center will-change-transform" style={{ transform }}>
        <img src={src} alt={label} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
        {withBoxes && showChanges && changedRegions.length > 0 && (
          <BoundingBoxes boxes={changedRegions} reveal={false} />
        )}
      </div>
      <span className="absolute left-3 top-3 rounded-md bg-navy-900/70 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
        {label}
      </span>
    </div>
  )

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-line bg-paper p-0.5">
          <button
            onClick={() => setMode('slider')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-semibold transition',
              mode === 'slider' ? 'bg-civic text-civic-on' : 'text-ink-soft hover:text-navy',
            )}
          >
            <RectangleHorizontal className="h-3.5 w-3.5" /> Wipe
          </button>
          <button
            onClick={() => setMode('split')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-semibold transition',
              mode === 'split' ? 'bg-civic text-civic-on' : 'text-ink-soft hover:text-navy',
            )}
          >
            <Columns2 className="h-3.5 w-3.5" /> Side by side
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {changedRegions.length > 0 && (
            <Button
              size="sm"
              variant={showChanges ? 'subtle' : 'secondary'}
              onClick={() => setShowChanges((v) => !v)}
            >
              <Sparkles className="h-3.5 w-3.5" /> Changes
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => applyZoom(1)} aria-label="Zoom out">
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="w-10 text-center text-[12px] font-semibold tabular-nums text-ink-soft">
            {zoom.toFixed(1)}×
          </span>
          <Button size="sm" variant="secondary" onClick={() => applyZoom(-1)} aria-label="Zoom in">
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {mode === 'slider' ? (
        <div
          ref={containerRef}
          onWheel={onWheel}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerLeave={endDrag}
          className="relative aspect-[3/2] w-full cursor-grab touch-none select-none overflow-hidden rounded-xl border border-line bg-navy-900 active:cursor-grabbing"
          onPointerDown={(e) => onPointerDown(e, 'pan')}
        >
          <Layer src={before} label="Before" />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${slider}%)` }}>
            <Layer src={after} label="After" withBoxes />
          </div>
          {/* divider */}
          <div
            className="absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-white/90 shadow-[0_0_0_1px_rgba(21,59,80,0.25)]"
            style={{ left: `${slider}%` }}
          >
            <button
              onPointerDown={(e) => {
                e.stopPropagation()
                onPointerDown(e, 'slider')
              }}
              className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border border-line bg-paper text-navy shadow-float"
              aria-label="Drag to compare"
            >
              <Columns2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={containerRef}
          onWheel={onWheel}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerLeave={endDrag}
          onPointerDown={(e) => onPointerDown(e, 'pan')}
          className="grid grid-cols-2 gap-2"
        >
          <div className="relative aspect-[3/2] w-full cursor-grab touch-none select-none overflow-hidden rounded-xl border border-line bg-navy-900 active:cursor-grabbing">
            <Layer src={before} label="Before" />
          </div>
          <div className="relative aspect-[3/2] w-full cursor-grab touch-none select-none overflow-hidden rounded-xl border border-line bg-navy-900 active:cursor-grabbing">
            <Layer src={after} label="After" withBoxes />
          </div>
        </div>
      )}

      <p className="mt-2 text-[11.5px] text-ink-faint">
        Scroll to zoom · drag to pan · both frames stay locked to the same viewport.
      </p>
    </div>
  )
}
