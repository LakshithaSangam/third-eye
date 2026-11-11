import { useMemo } from 'react'
import { motion } from 'framer-motion'
import type { GeoPoint } from '@/types'
import { useTheme } from '@/context/ThemeContext'
import { localOffsetMeters } from '@/lib/geo'
import { cn } from '@/lib/utils'

/** Backdrop palette — flips with the app theme. Marker colours (HEX) stay vivid. */
const NM_THEME = {
  light: {
    canvas: '#EEF2EF',
    grid: 'rgba(21,59,80,0.08)',
    arterialA: 'rgba(46,125,154,0.16)',
    arterialB: 'rgba(21,59,80,0.10)',
    ring: 'rgba(21,59,80,0.18)',
    ringText: 'rgba(21,59,80,0.45)',
    stroke: '#ffffff',
  },
  dark: {
    canvas: '#111820',
    grid: 'rgba(150,190,210,0.09)',
    arterialA: 'rgba(92,199,207,0.20)',
    arterialB: 'rgba(150,190,210,0.12)',
    ring: 'rgba(150,190,210,0.22)',
    ringText: 'rgba(180,200,210,0.55)',
    stroke: '#111820',
  },
} as const

export type MapTone = 'danger' | 'amber' | 'emerald' | 'civic'

export interface MapItem {
  id: string
  lat: number
  lng: number
  tone: MapTone
  label: string
}

const HEX: Record<MapTone, string> = {
  danger: '#D64545',
  amber: '#F4B942',
  emerald: '#3BA55D',
  civic: '#3B6FE0',
}

const SIZE = 400
const C = SIZE / 2
const R_PX = 168

export function NearbyMap({
  center,
  items,
  radiusKm,
  activeId,
  onSelect,
}: {
  center: GeoPoint
  items: MapItem[]
  radiusKm: number
  activeId?: string
  onSelect?: (id: string) => void
}) {
  const { resolved } = useTheme()
  const t = NM_THEME[resolved]
  const mPerPx = (radiusKm * 1000) / R_PX

  const placed = useMemo(
    () =>
      items.map((it) => {
        const { east, north } = localOffsetMeters(center, it)
        let x = C + east / mPerPx
        let y = C - north / mPerPx
        const d = Math.hypot(x - C, y - C)
        const off = d > R_PX
        if (off && d > 0) {
          const k = R_PX / d
          x = C + (x - C) * k
          y = C + (y - C) * k
        }
        return { ...it, x, y, off }
      }),
    [items, center, mPerPx],
  )

  const rings = [0.33, 0.66, 1].map((f) => ({
    r: R_PX * f,
    label: fmtKm(radiusKm * f),
  }))

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="h-full w-full"
      role="img"
      aria-label="Map of nearby civic issues"
    >
      <defs>
        <pattern id="nm-grid" width="26" height="26" patternUnits="userSpaceOnUse">
          <path d="M26 0H0V26" fill="none" stroke={t.grid} strokeWidth="1" />
        </pattern>
        <radialGradient id="nm-fade" cx="50%" cy="50%" r="50%">
          <stop offset="70%" stopColor={t.canvas} stopOpacity="0" />
          <stop offset="100%" stopColor={t.canvas} stopOpacity="0.9" />
        </radialGradient>
      </defs>

      <rect width={SIZE} height={SIZE} fill={t.canvas} />
      <rect width={SIZE} height={SIZE} fill="url(#nm-grid)" />
      {/* a couple of faint arterials for a map feel */}
      <path
        d={`M-10 ${C - 46} C 120 ${C - 70}, 240 ${C + 40}, ${SIZE + 10} ${C - 10}`}
        fill="none"
        stroke={t.arterialA}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d={`M${C + 30} -10 C ${C + 10} 120, ${C + 60} 240, ${C - 10} ${SIZE + 10}`}
        fill="none"
        stroke={t.arterialB}
        strokeWidth="4"
        strokeLinecap="round"
      />

      {/* distance rings */}
      {rings.map((ring, i) => (
        <g key={i}>
          <circle
            cx={C}
            cy={C}
            r={ring.r}
            fill="none"
            stroke={t.ring}
            strokeWidth="1"
            strokeDasharray="3 4"
          />
          <text
            x={C + 3}
            y={C - ring.r + 12}
            fontSize="9"
            fontFamily="Inter, sans-serif"
            fill={t.ringText}
            fontWeight="600"
          >
            {ring.label}
          </text>
        </g>
      ))}

      <circle cx={C} cy={C} r={R_PX} fill="url(#nm-fade)" />

      {/* you are here */}
      <circle cx={C} cy={C} r="22" fill="#3B6FE0" opacity="0.12" />
      <motion.circle
        cx={C}
        cy={C}
        r="9"
        fill="none"
        stroke="#3B6FE0"
        strokeWidth="2"
        initial={{ r: 9, opacity: 0.7 }}
        animate={{ r: 24, opacity: 0 }}
        transition={{ duration: 2, repeat: Infinity, ease: 'easeOut' }}
      />
      <circle cx={C} cy={C} r="5.5" fill="#3B6FE0" stroke={t.stroke} strokeWidth="2" />

      {/* items */}
      {placed.map((p, i) => {
        const active = activeId === p.id
        return (
          <motion.g
            key={p.id}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: Math.min(i * 0.03, 0.4) }}
            className={cn(onSelect && 'cursor-pointer')}
            onClick={onSelect ? () => onSelect(p.id) : undefined}
          >
            {active && <circle cx={p.x} cy={p.y} r="13" fill={HEX[p.tone]} opacity="0.2" />}
            {p.off ? (
              <circle
                cx={p.x}
                cy={p.y}
                r="4"
                fill="none"
                stroke={HEX[p.tone]}
                strokeWidth="2"
                opacity="0.8"
              />
            ) : (
              <>
                <circle cx={p.x} cy={p.y} r="6.5" fill={HEX[p.tone]} stroke={t.stroke} strokeWidth="2" />
                <circle cx={p.x} cy={p.y} r="2" fill={t.stroke} />
              </>
            )}
          </motion.g>
        )
      })}
    </svg>
  )
}

function fmtKm(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`
}
