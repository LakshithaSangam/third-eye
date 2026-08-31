import { type ClassValue, clsx } from 'clsx'
import { format, formatDistanceToNow } from 'date-fns'

export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs)
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export function shortId(len = 5): string {
  let out = ''
  for (let i = 0; i < len; i++) out += CROCKFORD[Math.floor(Math.random() * CROCKFORD.length)]
  return out
}

export function reportId(date = new Date()): string {
  return `TE-${date.getFullYear()}-${shortId(5)}`
}

export function trafficId(date = new Date()): string {
  return `TE-TRF-${date.getFullYear()}-${shortId(4)}`
}

export function fmtDate(iso: string): string {
  return format(new Date(iso), 'dd MMM yyyy')
}

export function fmtDateTime(iso: string): string {
  return format(new Date(iso), "dd MMM yyyy · HH:mm 'IST'")
}

export function fmtRelative(iso: string): string {
  return formatDistanceToNow(new Date(iso), { addSuffix: true })
}

export function fmtCoords(lat: number, lng: number): string {
  const ns = lat >= 0 ? 'N' : 'S'
  const ew = lng >= 0 ? 'E' : 'W'
  return `${Math.abs(lat).toFixed(5)}° ${ns}, ${Math.abs(lng).toFixed(5)}° ${ew}`
}

export function fmtSeconds(total: number): string {
  const m = Math.floor(total / 60)
  const s = Math.floor(total % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** deterministic pseudo-random in [0,1) from a string seed */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    const t = (h ^= h >>> 16) >>> 0
    return t / 4294967296
  }
}

export function pct(n: number): string {
  return `${Math.round(n)}%`
}
