import { useEffect, useMemo, useRef, useState } from 'react'
import { Crosshair, Minus, Plus } from 'lucide-react'
import { useTheme } from '@/context/ThemeContext'
import { seededRandom } from '@/lib/utils'
import { cn } from '@/lib/utils'

/** Backdrop palette — flips with the app theme so the procedural map reads on dark. */
interface MapTheme {
  canvas: string
  grid: string
  arterial: string
  clusterBg: string
  clusterText: string
  markerStroke: string
}

const MAP_THEME: Record<'light' | 'dark', MapTheme> = {
  light: {
    canvas: '#EEF1EC',
    grid: 'rgba(20,52,70,0.08)',
    arterial: 'rgba(20,52,70,0.16)',
    clusterBg: '#ffffff',
    clusterText: '#1A2A31',
    markerStroke: '#ffffff',
  },
  dark: {
    canvas: '#0F1418',
    grid: 'rgba(150,190,210,0.09)',
    arterial: 'rgba(150,190,210,0.18)',
    clusterBg: '#1B2733',
    clusterText: '#E3E9ED',
    markerStroke: '#0F1418',
  },
}

export type MapBucket = 'safety' | 'critical' | 'high' | 'medium' | 'resolved' | 'awaiting'

export interface MapPoint {
  id: string
  lat: number
  lng: number
  kind: 'report' | 'traffic'
  bucket: MapBucket
  /** report also has an open verification request */
  verifying?: boolean
  /** photoless citizen report not yet corroborated */
  unverified?: boolean
  title: string
  ward: string
  label: string
  to: string
}

export const BUCKET_META: Record<MapBucket, { fill: string; label: string }> = {
  safety: { fill: '#8A3FFC', label: 'Public safety' },
  critical: { fill: '#BC3D3D', label: 'Critical' },
  high: { fill: '#C9852B', label: 'High' },
  medium: { fill: '#D6B23A', label: 'Medium' },
  resolved: { fill: '#2F8659', label: 'Resolved' },
  awaiting: { fill: '#2E6FA0', label: 'Awaiting verification' },
}

const VW = 1200
const VH = 820
const PAD = 90

type View = { tx: number; ty: number; k: number }

function bbox(points: { lat: number; lng: number }[]) {
  if (points.length === 0) return { minLat: 12.9, maxLat: 13.0, minLng: 77.55, maxLng: 77.65 }
  let minLat = Infinity,
    maxLat = -Infinity,
    minLng = Infinity,
    maxLng = -Infinity
  for (const p of points) {
    minLat = Math.min(minLat, p.lat)
    maxLat = Math.max(maxLat, p.lat)
    minLng = Math.min(minLng, p.lng)
    maxLng = Math.max(maxLng, p.lng)
  }
  // enforce a minimum span so a single point isn't infinitely zoomed
  const spanLat = Math.max(maxLat - minLat, 0.012)
  const spanLng = Math.max(maxLng - minLng, 0.012)
  const cLat = (minLat + maxLat) / 2
  const cLng = (minLng + maxLng) / 2
  return {
    minLat: cLat - spanLat * 0.62,
    maxLat: cLat + spanLat * 0.62,
    minLng: cLng - spanLng * 0.62,
    maxLng: cLng + spanLng * 0.62,
  }
}

const ZONE_COLORS = ['#1E408C', '#2F8659', '#C9852B', '#3E6EA0', '#8A5AA8', '#4B5A61']

/** A quiet procedural ward map keyed to the data extent — a street grid, a couple
 *  of arterials, and one labelled ward area per ward. The ward areas are the only
 *  thing carrying meaning; everything else is low-contrast texture so pins read. */
function Backdrop({
  wards,
  seed,
  t,
}: {
  wards: { name: string; x: number; y: number; r: number; n: number }[]
  seed: string
  t: MapTheme
}) {
  const rng = seededRandom(`civicmap:${seed}`)
  const vLines = Array.from({ length: 13 }, (_, i) => PAD + (i / 12) * (VW - 2 * PAD) + (rng() - 0.5) * 26)
  const hLines = Array.from({ length: 9 }, (_, i) => PAD + (i / 8) * (VH - 2 * PAD) + (rng() - 0.5) * 22)
  const arterials = [3, 7, 10].map((i) => vLines[i]).concat([2, 6].map((i) => hLines[i]))
  const diag = `M ${-20} ${VH * (0.1 + rng() * 0.8)} L ${VW + 20} ${VH * (0.1 + rng() * 0.8)}`

  return (
    <g aria-hidden>
      <rect x={-VW} y={-VH} width={VW * 3} height={VH * 3} fill={t.canvas} />

      {/* street grid */}
      {vLines.map((x, i) => (
        <line key={`v${i}`} x1={x} y1={-40} x2={x} y2={VH + 40} stroke={t.grid} strokeWidth={1} />
      ))}
      {hLines.map((y, i) => (
        <line key={`h${i}`} x1={-40} y1={y} x2={VW + 40} y2={y} stroke={t.grid} strokeWidth={1} />
      ))}
      {arterials.map((v, i) =>
        i < 3 ? (
          <line key={`a${i}`} x1={v} y1={-40} x2={v} y2={VH + 40} stroke={t.arterial} strokeWidth={2} />
        ) : (
          <line key={`a${i}`} x1={-40} y1={v} x2={VW + 40} y2={v} stroke={t.arterial} strokeWidth={2} />
        ),
      )}
      <path d={diag} fill="none" stroke={t.arterial} strokeWidth={2} />

      {/* ward areas — soft fill + dashed boundary so each reads as a defined zone */}
      {wards.map((w, i) => {
        const color = ZONE_COLORS[i % ZONE_COLORS.length]
        return (
          <g key={`z${w.name}`}>
            <circle cx={w.x} cy={w.y} r={w.r} fill={color} opacity={0.09} />
            <circle
              cx={w.x}
              cy={w.y}
              r={w.r}
              fill="none"
              stroke={color}
              strokeWidth={1.5}
              strokeDasharray="7 6"
              opacity={0.55}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )
      })}

      {/* ward tags — pinned to the top of each area, always legible */}
      {wards.map((w, i) => {
        const color = ZONE_COLORS[i % ZONE_COLORS.length]
        const text = `${w.name} · ${w.n}`
        const tagW = text.length * 9.4 + 26
        const tagY = w.y - w.r - 30
        return (
          <g key={`tag${w.name}`}>
            <rect
              x={w.x - tagW / 2}
              y={tagY}
              width={tagW}
              height={24}
              rx={12}
              fill={color}
            />
            <text
              x={w.x}
              y={tagY + 16}
              textAnchor="middle"
              className="font-mono"
              fontSize={12.5}
              fontWeight={700}
              letterSpacing={1.4}
              fill="#ffffff"
              style={{ textTransform: 'uppercase' }}
            >
              {text}
            </text>
          </g>
        )
      })}
    </g>
  )
}

export function CivicMap({
  items,
  heatmap = false,
  focusWard,
  activeId,
  onOpen,
}: {
  items: MapPoint[]
  heatmap?: boolean
  focusWard?: string
  activeId?: string
  onOpen: (to: string) => void
}) {
  const { resolved } = useTheme()
  const t = MAP_THEME[resolved]
  const box = useMemo(() => bbox(items), [items])
  const seed = useMemo(
    () => `${box.minLat.toFixed(3)}:${box.minLng.toFixed(3)}`,
    [box.minLat, box.minLng],
  )

  const project = useMemo(() => {
    const w = box.maxLng - box.minLng
    const h = box.maxLat - box.minLat
    return (lat: number, lng: number) => ({
      x: PAD + ((lng - box.minLng) / w) * (VW - 2 * PAD),
      y: PAD + ((box.maxLat - lat) / h) * (VH - 2 * PAD),
    })
  }, [box])

  const placed = useMemo(
    () => items.map((p) => ({ ...p, ...project(p.lat, p.lng) })),
    [items, project],
  )

  const wards = useMemo(() => {
    const byWard = new Map<string, { x: number; y: number; n: number; pts: { x: number; y: number }[] }>()
    for (const p of placed) {
      const cur = byWard.get(p.ward) ?? { x: 0, y: 0, n: 0, pts: [] }
      cur.x += p.x
      cur.y += p.y
      cur.n += 1
      cur.pts.push({ x: p.x, y: p.y })
      byWard.set(p.ward, cur)
    }
    return [...byWard.entries()]
      .map(([name, v]) => {
        const x = v.x / v.n
        const y = v.y / v.n
        // radius follows how spread out the ward's reports actually are
        const spread = Math.max(0, ...v.pts.map((q) => Math.hypot(q.x - x, q.y - y)))
        const r = Math.min(340, Math.max(150, spread + 90))
        return { name: name.split(',')[0], x, y, r, n: v.n }
      })
      // draw the biggest zones first so smaller ones (and their tags) stay on top
      .sort((a, b) => b.r - a.r)
      .slice(0, 6)
  }, [placed])

  const [view, setView] = useState<View>({ tx: 0, ty: 0, k: 1 })
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)

  const clampK = (k: number) => Math.max(0.6, Math.min(6, k))

  const reset = () => setView({ tx: 0, ty: 0, k: 1 })

  const zoomBy = (factor: number) => {
    setView((v) => {
      const k = clampK(v.k * factor)
      const cx = VW / 2
      const cy = VH / 2
      return {
        k,
        tx: cx - ((cx - v.tx) / v.k) * k,
        ty: cy - ((cy - v.ty) / v.k) * k,
      }
    })
  }

  // fit to a searched ward
  useEffect(() => {
    if (!focusWard) return
    const pts = placed.filter((p) => p.ward.toLowerCase().includes(focusWard.toLowerCase()))
    if (pts.length === 0) return
    const xs = pts.map((p) => p.x)
    const ys = pts.map((p) => p.y)
    const minX = Math.min(...xs) - 60
    const maxX = Math.max(...xs) + 60
    const minY = Math.min(...ys) - 60
    const maxY = Math.max(...ys) + 60
    const k = clampK(Math.min(VW / (maxX - minX), VH / (maxY - minY), 4))
    setView({
      k,
      tx: VW / 2 - ((minX + maxX) / 2) * k,
      ty: VH / 2 - ((minY + maxY) / 2) * k,
    })
  }, [focusWard, placed])

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const rect = svgRef.current!.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * VW
    const py = ((e.clientY - rect.top) / rect.height) * VH
    setView((v) => {
      const k = clampK(v.k * (e.deltaY < 0 ? 1.12 : 0.89))
      return {
        k,
        tx: px - ((px - v.tx) / v.k) * k,
        ty: py - ((py - v.ty) / v.k) * k,
      }
    })
  }

  // screen-space clustering
  const CELL = 46
  const clusters = useMemo(() => {
    const cells = new Map<string, (typeof placed)[number][]>()
    for (const p of placed) {
      const sx = view.tx + p.x * view.k
      const sy = view.ty + p.y * view.k
      const key = `${Math.round(sx / CELL)}:${Math.round(sy / CELL)}`
      const arr = cells.get(key) ?? []
      arr.push(p)
      cells.set(key, arr)
    }
    return [...cells.values()].map((group) => {
      const cx = group.reduce((s, p) => s + p.x, 0) / group.length
      const cy = group.reduce((s, p) => s + p.y, 0) / group.length
      return { group, cx, cy }
    })
  }, [placed, view])

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-panel border border-line"
      style={{ background: t.canvas }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VW} ${VH}`}
        className="h-full w-full touch-none select-none"
        style={{ cursor: drag.current ? 'grabbing' : 'grab' }}
        onWheel={onWheel}
        onPointerDown={(e) => {
          ;(e.target as Element).setPointerCapture?.(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty }
        }}
        onPointerMove={(e) => {
          if (!drag.current || !svgRef.current) return
          const rect = svgRef.current.getBoundingClientRect()
          const sx = ((e.clientX - drag.current.x) / rect.width) * VW
          const sy = ((e.clientY - drag.current.y) / rect.height) * VH
          setView((v) => ({ ...v, tx: drag.current!.tx + sx, ty: drag.current!.ty + sy }))
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerLeave={() => (drag.current = null)}
      >
        <defs>
          <radialGradient id="heat" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#BC3D3D" stopOpacity="0.5" />
            <stop offset="1" stopColor="#BC3D3D" stopOpacity="0" />
          </radialGradient>
        </defs>

        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.k})`}>
          <Backdrop wards={wards} seed={seed} t={t} />

          {heatmap &&
            placed
              .filter((p) => p.bucket !== 'resolved')
              .map((p) => (
                <circle key={`heat-${p.id}`} cx={p.x} cy={p.y} r={110} fill="url(#heat)" />
              ))}
        </g>

        {/* markers + clusters in screen space (constant size regardless of zoom) */}
        {clusters.map(({ group, cx, cy }, i) => {
          const sx = view.tx + cx * view.k
          const sy = view.ty + cy * view.k
          if (sx < -40 || sx > VW + 40 || sy < -40 || sy > VH + 40) return null

          if (group.length > 1) {
            const worst = group.some((p) => p.bucket === 'safety')
              ? 'safety'
              : group.some((p) => p.bucket === 'critical')
                ? 'critical'
                : group.some((p) => p.bucket === 'high')
                  ? 'high'
                  : group.some((p) => p.bucket === 'awaiting')
                    ? 'awaiting'
                    : group.some((p) => p.bucket === 'medium')
                      ? 'medium'
                      : 'resolved'
            return (
              <g
                key={`c${i}`}
                transform={`translate(${sx} ${sy})`}
                className="cursor-pointer"
                onClick={() => zoomBy(1.9)}
              >
                <circle r={17} fill={t.clusterBg} stroke={BUCKET_META[worst as MapBucket].fill} strokeWidth={3} />
                <text
                  textAnchor="middle"
                  dy={4.5}
                  fontSize={13}
                  fontWeight={800}
                  className="font-mono"
                  fill={t.clusterText}
                >
                  {group.length}
                </text>
              </g>
            )
          }

          const p = group[0]
          const meta = BUCKET_META[p.bucket]
          const isActive = p.id === activeId
          if (p.kind === 'traffic') {
            return (
              <g
                key={p.id}
                transform={`translate(${sx} ${sy}) rotate(45)`}
                className="cursor-pointer"
                onClick={() => onOpen(p.to)}
              >
                <rect x={-7} y={-7} width={14} height={14} rx={2} fill="#BC3D3D" stroke={t.markerStroke} strokeWidth={2} />
              </g>
            )
          }
          return (
            <g key={p.id} transform={`translate(${sx} ${sy})`} className="cursor-pointer" onClick={() => onOpen(p.to)}>
              {isActive && <circle r={16} fill="none" stroke={meta.fill} strokeWidth={2} opacity={0.5} />}
              {p.verifying && <circle r={11} fill="none" stroke="#2E6FA0" strokeWidth={2} strokeDasharray="3 2" />}
              {p.unverified ? (
                <circle
                  r={7}
                  fill={t.markerStroke}
                  stroke={meta.fill}
                  strokeWidth={2.4}
                  strokeDasharray="3 2"
                />
              ) : (
                <circle r={7} fill={meta.fill} stroke={t.markerStroke} strokeWidth={2.4} />
              )}
            </g>
          )
        })}
      </svg>

      {/* controls */}
      <div className="absolute right-3 top-3 flex flex-col gap-1.5">
        {[
          { icon: <Plus className="h-4 w-4" />, fn: () => zoomBy(1.35), lbl: 'Zoom in' },
          { icon: <Minus className="h-4 w-4" />, fn: () => zoomBy(1 / 1.35), lbl: 'Zoom out' },
          { icon: <Crosshair className="h-4 w-4" />, fn: reset, lbl: 'Reset view' },
        ].map((b) => (
          <button
            key={b.lbl}
            onClick={b.fn}
            aria-label={b.lbl}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-paper text-ink-soft shadow-card hover:border-civic hover:text-civic"
          >
            {b.icon}
          </button>
        ))}
      </div>

      {/* legend */}
      <div className="absolute bottom-3 left-3 rounded-lg border border-line bg-paper/95 px-3 py-2 shadow-card backdrop-blur">
        <p className="eyebrow mb-1">Map key</p>
        <div className="grid grid-cols-1 gap-1">
          {(Object.keys(BUCKET_META) as MapBucket[]).map((b) => (
            <span key={b} className="flex items-center gap-1.5 text-[10.5px] text-ink-soft">
              <span
                className="h-2.5 w-2.5 rounded-full border border-white"
                style={{ background: BUCKET_META[b].fill }}
              />
              {BUCKET_META[b].label}
            </span>
          ))}
          <span className="flex items-center gap-1.5 text-[10.5px] text-ink-soft">
            <span className="h-2.5 w-2.5 rotate-45 rounded-[2px] border border-white bg-danger" />
            Traffic violation
          </span>
          <span className="flex items-center gap-1.5 text-[10.5px] text-ink-soft">
            <span className="h-2.5 w-2.5 rounded-full border border-dashed border-ink-faint bg-paper" />
            Unverified citizen report
          </span>
          <span className="mt-1 flex items-center gap-1.5 border-t border-line pt-1.5 text-[10.5px] text-ink-soft">
            <span className="h-2.5 w-2.5 rounded-full border border-dashed border-civic" />
            Shaded circle = ward area
          </span>
        </div>
      </div>
    </div>
  )
}

/** Little inline dot for use in lists / filter chips. */
export function BucketDot({ bucket, className }: { bucket: MapBucket; className?: string }) {
  return (
    <span
      className={cn('inline-block h-2.5 w-2.5 rounded-full', className)}
      style={{ background: BUCKET_META[bucket].fill }}
    />
  )
}
