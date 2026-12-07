/**
 * Optional AI reading of a photo's authenticity cues: how likely it is AI
 * generated, and how likely it was copied from the web or another source.
 *
 * This is independent of the civic and traffic readers. It is a separate request
 * with its own prompt, it is started in the background at upload time so it adds
 * no waiting, and any failure just returns null so the on-device checks carry on
 * alone. It can never change what the issue detector decided.
 */
import { postImage } from './aiDetect'

export const FORENSIC_ENDPOINT = '/api/analyze-authenticity'

export type PhotoKind =
  | 'camera_photo'
  | 'screenshot'
  | 'photo_of_a_screen'
  | 'stock_or_professional'
  | 'illustration_or_render'
  | 'unclear'

export interface ForensicCues {
  model: string
  /** 0..100 the model's estimate that the image is AI generated */
  aiGeneratedPct: number
  aiCues: string[]
  /** 0..100 the model's estimate that the image was not taken at the scene (web, screenshot, stock) */
  webSourcedPct: number
  webCues: string[]
  photoKind: PhotoKind
}

export const PHOTO_KIND_LABEL: Record<PhotoKind, string> = {
  camera_photo: 'Looks like an ordinary camera photo',
  screenshot: 'Looks like a screenshot',
  photo_of_a_screen: 'Looks like a photo of a screen',
  stock_or_professional: 'Looks like a stock or professional image',
  illustration_or_render: 'Looks like an illustration or render',
  unclear: 'Source type unclear',
}

const KINDS = Object.keys(PHOTO_KIND_LABEL) as PhotoKind[]
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const pct = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : null
const cues = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 160)).slice(0, 3) : []

function parse(raw: unknown): ForensicCues | null {
  if (!isObj(raw)) return null
  const ai = pct(raw.aiGeneratedPct)
  const web = pct(raw.webSourcedPct)
  if (ai === null || web === null) return null
  return {
    model: typeof raw.model === 'string' ? raw.model.slice(0, 80) : 'Vision model',
    aiGeneratedPct: ai,
    aiCues: cues(raw.aiCues),
    webSourcedPct: web,
    webCues: cues(raw.webCues),
    photoKind: KINDS.includes(raw.photoKind as PhotoKind) ? (raw.photoKind as PhotoKind) : 'unclear',
  }
}

// one request per photo, however many places ask for it
const inflight = new Map<string, Promise<ForensicCues | null>>()

/** Start reading a photo now, in the background. Safe to call more than once for the same photo. */
export function prefetchForensicCues(dataUrl: string): Promise<ForensicCues | null> {
  const hit = inflight.get(dataUrl)
  if (hit) return hit
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 20000)
  const p = postImage(FORENSIC_ENDPOINT, dataUrl, ctl.signal)
    .then(parse)
    .catch(() => null)
    .finally(() => clearTimeout(timer))
  if (inflight.size >= 8) inflight.delete(inflight.keys().next().value as string)
  inflight.set(dataUrl, p)
  return p
}

/** The reading for a photo, or null when it is unavailable. Never throws. */
export function readForensicCues(dataUrl: string): Promise<ForensicCues | null> {
  return prefetchForensicCues(dataUrl)
}
