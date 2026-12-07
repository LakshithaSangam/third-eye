import type { MapStylePref } from '@/lib/mapStyle'

/**
 * A tiny drawing of each map style, for the picker in Settings. They are illustrations of the colours,
 * not pictures of a real place.
 */
export function MapStyleSwatch({ look }: { look: MapStylePref }) {
  if (look === 'auto') {
    return (
      <svg viewBox="0 0 120 72" className="h-full w-full" aria-hidden>
        <defs>
          <clipPath id="swatch-auto-l">
            <polygon points="0,0 120,0 0,72" />
          </clipPath>
          <clipPath id="swatch-auto-d">
            <polygon points="120,0 120,72 0,72" />
          </clipPath>
        </defs>
        <g clipPath="url(#swatch-auto-l)">
          <Day />
        </g>
        <g clipPath="url(#swatch-auto-d)">
          <Night />
        </g>
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 120 72" className="h-full w-full" aria-hidden>
      {look === 'day' && <Day />}
      {look === 'night' && <Night />}
      {look === 'satellite' && <Satellite />}
      {look === 'topo' && <Topo />}
    </svg>
  )
}

const BLOCKS = [
  [8, 8], [26, 8], [64, 6], [82, 10], [98, 6], [8, 46], [64, 36], [84, 38], [100, 42], [22, 26], [72, 20],
]

function Day() {
  return (
    <g>
      <rect width="120" height="72" fill="#f3f1ec" />
      <rect x="0" y="54" width="120" height="18" fill="#a9d1f0" />
      <rect x="84" y="0" width="36" height="22" rx="3" fill="#d3e9c8" />
      <path d="M-5 38 L125 28" stroke="#dc8c2a" strokeWidth="8.2" />
      <path d="M-5 38 L125 28" stroke="#f8b657" strokeWidth="6" />
      <path d="M40 -5 L52 80" stroke="#d6d0c3" strokeWidth="5.4" />
      <path d="M40 -5 L52 80" stroke="#ffffff" strokeWidth="3.6" />
      <path d="M-5 58 L125 52" stroke="#d6d0c3" strokeWidth="4" />
      <path d="M-5 58 L125 52" stroke="#ffffff" strokeWidth="2.4" />
      {BLOCKS.map(([x, y], i) => (
        <rect key={i} x={x} y={y} width="12" height="9" rx="1" fill="#ebe7de" stroke="#d2cbbb" strokeWidth="0.6" />
      ))}
    </g>
  )
}

function Night() {
  return (
    <g>
      <rect width="120" height="72" fill="#141821" />
      <rect x="0" y="54" width="120" height="18" fill="#112a40" />
      <rect x="84" y="0" width="36" height="22" rx="3" fill="#1a2a25" />
      <path d="M-5 38 L125 28" stroke="#10131a" strokeWidth="8.2" />
      <path d="M-5 38 L125 28" stroke="#d4a45a" strokeWidth="6" />
      <path d="M40 -5 L52 80" stroke="#10131a" strokeWidth="5.4" />
      <path d="M40 -5 L52 80" stroke="#687490" strokeWidth="3.6" />
      <path d="M-5 58 L125 52" stroke="#10131a" strokeWidth="4" />
      <path d="M-5 58 L125 52" stroke="#566078" strokeWidth="2.4" />
      {BLOCKS.map(([x, y], i) => (
        <rect key={i} x={x} y={y} width="12" height="9" rx="1" fill="#212838" stroke="#2d364a" strokeWidth="0.6" />
      ))}
    </g>
  )
}

function Satellite() {
  return (
    <g>
      <rect width="120" height="72" fill="#5a6a43" />
      <path d="M0 0 L50 0 L36 30 L0 40 Z" fill="#3f5b36" />
      <path d="M70 72 L120 40 L120 72 Z" fill="#6f7a52" />
      <path d="M-5 56 L125 30" stroke="#b9b7ab" strokeWidth="4" />
      <path d="M30 -5 L48 80" stroke="#a7a496" strokeWidth="3" />
      {[
        [66, 8], [80, 14], [94, 6], [8, 44], [20, 52], [62, 44], [80, 50], [100, 52],
      ].map(([x, y], i) => (
        <g key={i}>
          <rect x={x} y={y} width="11" height="9" fill="#c9c2b4" />
          <rect x={x + 11} y={y} width="3" height="9" fill="#8f897c" />
        </g>
      ))}
      <rect x="96" y="22" width="20" height="10" fill="#4d7a96" />
    </g>
  )
}

function Topo() {
  return (
    <g>
      <rect width="120" height="72" fill="#f1ecd3" />
      <path d="M0 50 C25 40 45 52 70 36 S105 30 120 22 L120 72 L0 72 Z" fill="#cfe3b3" />
      <path d="M-5 58 L125 40" stroke="#e8a35c" strokeWidth="2.2" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path
          key={i}
          d={`M${-10 + i * 6} ${36 - i * 4} C${20 + i * 6} ${14 - i * 2} ${50 + i * 5} ${30 - i * 3} ${130} ${6 + i * 3}`}
          fill="none"
          stroke="#b08a5c"
          strokeWidth="0.9"
          opacity="0.8"
        />
      ))}
      <path d="M0 66 C30 60 60 70 120 60" stroke="#8fc0dc" strokeWidth="3" fill="none" />
    </g>
  )
}
