import { useMemo } from 'react'
import { useTheme } from '@/context/ThemeContext'
import { cn, seededRandom } from '@/lib/utils'

/**
 * A restrained, map-inspired backdrop: an irregular street grid with a couple of
 * arterials, a river, a park and one highlighted navigation route with pins.
 * Deterministic per `seed`. Kept low-contrast so it reads as texture, not decoration.
 */

type Tone = 'light' | 'navy'

const PALETTES: Record<
  Tone,
  {
    block: string
    local: string
    arterial: string
    water: string
    waterLine: string
    park: string
    parkLine: string
    routeCasing: string
    route: string
    pinRing: string
    pinCore: string
  }
> = {
  light: {
    block: 'rgba(20,52,70,0.05)',
    local: 'rgba(20,52,70,0.09)',
    arterial: 'rgba(20,52,70,0.15)',
    water: 'rgba(14,124,134,0.14)',
    waterLine: 'rgba(14,124,134,0.28)',
    park: 'rgba(47,134,89,0.13)',
    parkLine: 'rgba(47,134,89,0.26)',
    routeCasing: 'rgba(20,52,70,0.10)',
    route: 'rgba(14,124,134,0.6)',
    pinRing: '#143446',
    pinCore: '#0E7C86',
  },
  navy: {
    block: 'rgba(255,255,255,0.04)',
    local: 'rgba(255,255,255,0.10)',
    arterial: 'rgba(255,255,255,0.20)',
    water: 'rgba(150,196,216,0.16)',
    waterLine: 'rgba(196,224,238,0.32)',
    park: 'rgba(150,210,165,0.14)',
    parkLine: 'rgba(180,224,190,0.30)',
    routeCasing: 'rgba(255,255,255,0.16)',
    route: '#F4B942',
    pinRing: '#FFFFFF',
    pinCore: '#F4B942',
  },
}

const W = 400
const H = 300

function useScene(seed: number) {
  return useMemo(() => {
    const r = seededRandom(`mapbackdrop:v2:${seed}`)

    const xs: number[] = []
    for (let x = -14; x < W + 14; x += 20 + r() * 28) xs.push(+x.toFixed(1))
    const ys: number[] = []
    for (let y = -14; y < H + 14; y += 18 + r() * 26) ys.push(+y.toFixed(1))

    const vLines = xs.map((x) => ({ x, arterial: r() < 0.24 }))
    const hLines = ys.map((y) => ({ y, arterial: r() < 0.24 }))

    // park occupies a 2x2ish block region
    const pi = 1 + Math.floor(r() * Math.max(1, xs.length - 4))
    const pj = 1 + Math.floor(r() * Math.max(1, ys.length - 4))
    const park = {
      x: xs[pi],
      y: ys[pj],
      w: xs[Math.min(pi + 2, xs.length - 1)] - xs[pi],
      h: ys[Math.min(pj + 2, ys.length - 1)] - ys[pj],
    }

    // faint parcels / buildings in some cells (skip the park footprint)
    const blocks: { x: number; y: number; w: number; h: number }[] = []
    for (let i = 0; i < xs.length - 1; i++) {
      for (let j = 0; j < ys.length - 1; j++) {
        if (i >= pi && i < pi + 2 && j >= pj && j < pj + 2) continue
        if (r() > 0.34) continue
        const pad = 1.4 + r() * 1.8
        blocks.push({
          x: xs[i] + pad,
          y: ys[j] + pad,
          w: xs[i + 1] - xs[i] - pad * 2,
          h: ys[j + 1] - ys[j] - pad * 2,
        })
      }
    }

    // river — a wide meandering band
    const ry0 = 30 + r() * 70
    const ry1 = H - (24 + r() * 80)
    const river = `M -24 ${ry0.toFixed(0)} C ${(W * 0.32).toFixed(0)} ${(ry0 - 50 + r() * 100).toFixed(0)}, ${(W * 0.62).toFixed(0)} ${(ry1 - 50 + r() * 100).toFixed(0)}, ${W + 24} ${ry1.toFixed(0)}`

    // a diagonal arterial cutting the grid
    const diag = `M -12 ${(16 + r() * 90).toFixed(0)} L ${W + 12} ${(H - (16 + r() * 110)).toFixed(0)}`

    // highlighted route, snapped to the grid with two turns
    const a = 1 + Math.floor(r() * Math.max(1, xs.length * 0.32))
    const b = xs.length - 2 - Math.floor(r() * Math.max(1, xs.length * 0.3))
    const c = 1 + Math.floor(r() * Math.max(1, ys.length * 0.32))
    const d = ys.length - 2 - Math.floor(r() * Math.max(1, ys.length * 0.3))
    const mid = Math.max(a + 1, Math.min(b - 1, Math.round((a + b) / 2)))
    const sx = xs[a]
    const sy = ys[c]
    const ex = xs[b]
    const ey = ys[d]
    const mx = xs[mid]
    const route = `M ${sx} ${sy} L ${mx} ${sy} L ${mx} ${ey} L ${ex} ${ey}`

    return {
      vLines,
      hLines,
      blocks,
      park,
      river,
      diag,
      route,
      start: [sx, sy] as const,
      end: [ex, ey] as const,
    }
  }, [seed])
}

export function MapBackdrop({
  className,
  seed = 1,
  tone,
}: {
  className?: string
  seed?: number
  /** omit to follow the active app theme */
  tone?: Tone
}) {
  const { resolved } = useTheme()
  const activeTone: Tone = tone ?? (resolved === 'dark' ? 'navy' : 'light')
  const c = PALETTES[activeTone]
  const s = useScene(seed)

  return (
    <svg
      className={cn('pointer-events-none absolute inset-0 h-full w-full', className)}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      {/* parcels */}
      {s.blocks.map((b, i) => (
        <rect key={`b${i}`} x={b.x} y={b.y} width={Math.max(0, b.w)} height={Math.max(0, b.h)} rx={1.5} fill={c.block} />
      ))}

      {/* park */}
      <g>
        <rect x={s.park.x} y={s.park.y} width={s.park.w} height={s.park.h} rx={4} fill={c.park} />
        <path
          d={`M ${s.park.x} ${s.park.y + s.park.h * 0.6} Q ${s.park.x + s.park.w * 0.5} ${s.park.y + s.park.h * 0.2}, ${s.park.x + s.park.w} ${s.park.y + s.park.h * 0.5}`}
          fill="none"
          stroke={c.parkLine}
          strokeWidth={0.8}
        />
      </g>

      {/* local streets */}
      {s.vLines
        .filter((l) => !l.arterial)
        .map((l, i) => (
          <line key={`vl${i}`} x1={l.x} y1={-14} x2={l.x} y2={H + 14} stroke={c.local} strokeWidth={1} />
        ))}
      {s.hLines
        .filter((l) => !l.arterial)
        .map((l, i) => (
          <line key={`hl${i}`} x1={-14} y1={l.y} x2={W + 14} y2={l.y} stroke={c.local} strokeWidth={1} />
        ))}

      {/* arterials */}
      {s.vLines
        .filter((l) => l.arterial)
        .map((l, i) => (
          <line key={`va${i}`} x1={l.x} y1={-14} x2={l.x} y2={H + 14} stroke={c.arterial} strokeWidth={2.4} />
        ))}
      {s.hLines
        .filter((l) => l.arterial)
        .map((l, i) => (
          <line key={`ha${i}`} x1={-14} y1={l.y} x2={W + 14} y2={l.y} stroke={c.arterial} strokeWidth={2.4} />
        ))}
      <path d={s.diag} fill="none" stroke={c.arterial} strokeWidth={2.4} />

      {/* river over the grid */}
      <path d={s.river} fill="none" stroke={c.water} strokeWidth={24} strokeLinecap="round" />
      <path d={s.river} fill="none" stroke={c.waterLine} strokeWidth={1} />

      {/* navigation route */}
      <path
        d={s.route}
        fill="none"
        stroke={c.routeCasing}
        strokeWidth={7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={s.route}
        fill="none"
        stroke={c.route}
        strokeWidth={3.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={activeTone === 'navy' ? 0.55 : 1}
      />

      {/* start pin + accuracy halo */}
      <circle cx={s.start[0]} cy={s.start[1]} r={13} fill={c.route} opacity={activeTone === 'navy' ? 0.12 : 0.1} />
      <circle cx={s.start[0]} cy={s.start[1]} r={3.6} fill="none" stroke={c.pinRing} strokeWidth={2} />
      <circle cx={s.start[0]} cy={s.start[1]} r={1.4} fill={c.pinCore} />

      {/* end pin */}
      <circle cx={s.end[0]} cy={s.end[1]} r={4.2} fill={c.pinCore} stroke={c.pinRing} strokeWidth={1.6} />
      <circle cx={s.end[0]} cy={s.end[1]} r={1.5} fill={c.pinRing} />
    </svg>
  )
}
