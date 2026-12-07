/**
 * AI scene analysis for "Report a civic issue".
 *
 * A vision model looks at the photo and says what kind of civic issue (if any)
 * it shows, how severe it looks, roughly where it is, and drafts a short title
 * and description. The reporter can accept, edit or ignore all of it, and
 * tapping the photo to mark the issue by hand always stays available.
 *
 * Honesty rules, same as the rest of the app:
 *  - The model runs on the server (`api/analyze-civic.ts`) because the API key
 *    must never ship to the browser. When that endpoint is not configured the
 *    result is "unavailable" and the app says so. It never invents a
 *    classification for a real photo.
 *  - Boxes from a vision model are approximate. They are always labelled as an
 *    AI estimate, never as an exact outline.
 *  - The bundled sample scenes have known content, so they get a "known
 *    content" result that is labelled as such and is not a detection.
 */
import type { IssueCategory, SafetyKind, Severity } from '@/types'
import { SAFETY_KIND_ORDER } from './catalog'
import { clamp } from './utils'

export const AI_ENDPOINT = '/api/analyze-civic'

export type AiProvider = 'remote' | 'sample'

export interface AiRegion {
  /** fractions of the image, 0..1 */
  x: number
  y: number
  w: number
  h: number
  label: string
}

export interface AiIssue {
  type: IssueCategory
  /** only for `public_safety` (accident, fight, fire ...) */
  safetyKind?: SafetyKind
  /** 0..100, the model's own stated confidence (not a calibrated probability) */
  confidence: number
  severity: Severity
  /** why it got that severity, worked out from size and whether it blocks traffic */
  severityReason?: string
  /** what in the photo led to this call, one sentence */
  evidence: string
  regions: AiRegion[]
}

export interface AiScene {
  provider: AiProvider
  model: string
  /** most important first. Empty means the model saw no civic issue. */
  issues: AiIssue[]
  /** drafted report text, empty when nothing was found */
  title: string
  description: string
  /** one line on what the photo shows overall */
  sceneSummary: string
  /** true when a second reviewer pass confirmed the boxes and the finding. False when that pass could not run. */
  verified: boolean
}

export type AiFailure = 'unavailable' | 'too_large' | 'rate_limited' | 'refused' | 'failed'

export class AiError extends Error {
  constructor(
    public kind: AiFailure,
    message: string,
    /** short machine reason from the server or the browser, shown so a failure can be diagnosed */
    public code?: string,
  ) {
    super(message)
  }
}

export const AI_FAILURE_COPY: Record<AiFailure, string> = {
  unavailable:
    'AI auto-detect is not switched on for this app yet, so nothing was detected. Pick the category yourself and tap the issue on the photo.',
  too_large: 'This photo is too large for AI auto-detect. Try a smaller photo, or pick the category yourself.',
  rate_limited: 'AI auto-detect is busy right now. Try again in a minute, or pick the category yourself.',
  refused: 'The AI declined to look at this photo. Pick the category yourself and tap the issue.',
  failed: 'AI auto-detect could not read this photo. Pick the category yourself and tap the issue.',
}

/** The AI is asked not to use em dashes, en dashes or semicolons. Enforce it
 *  here too so model output always matches the rest of the app's copy. */
export function cleanText(s: string): string {
  return s
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s*;\s*(\S)/g, (_m, c: string) => `. ${c.toUpperCase()}`)
    .replace(/\s*;\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const CATEGORIES: IssueCategory[] = [
  'pothole',
  'damaged_road',
  'garbage',
  'waterlogging',
  'broken_streetlight',
  'public_safety',
  'other',
]
const SEVERITIES: Severity[] = ['low', 'medium', 'high']

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown, max: number): string => (typeof v === 'string' ? cleanText(v).slice(0, max) : '')

function parseRegion(v: unknown): AiRegion | null {
  if (!isObj(v)) return null
  const x = num(v.x)
  const y = num(v.y)
  const w = num(v.w)
  const h = num(v.h)
  if (x === null || y === null || w === null || h === null) return null
  const cw = clamp(w, 0.03, 1)
  const ch = clamp(h, 0.03, 1)
  return {
    x: clamp(x, 0, 1 - cw),
    y: clamp(y, 0, 1 - ch),
    w: cw,
    h: ch,
    label: str(v.label, 40) || 'Issue',
  }
}

function parseIssue(v: unknown): AiIssue | null {
  if (!isObj(v)) return null
  const type = v.type as IssueCategory
  if (!CATEGORIES.includes(type)) return null
  const conf = num(v.confidence)
  if (conf === null) return null
  const severity = SEVERITIES.includes(v.severity as Severity) ? (v.severity as Severity) : 'medium'
  const sk = v.safetyKind as SafetyKind
  const regions = Array.isArray(v.regions)
    ? v.regions.map(parseRegion).filter((r): r is AiRegion => r !== null).slice(0, 4)
    : []
  return {
    type,
    safetyKind: type === 'public_safety' && SAFETY_KIND_ORDER.includes(sk) ? sk : undefined,
    confidence: Math.round(clamp(conf, 0, 100)),
    severity,
    severityReason: str(v.severityReason, 200) || undefined,
    evidence: str(v.evidence, 220),
    regions: tidyRegions(regions, type),
  }
}

const area = (r: AiRegion) => r.w * r.h
function iou(a: AiRegion, b: AiRegion): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  if (w <= 0 || h <= 0) return 0
  return (w * h) / (area(a) + area(b) - w * h)
}

/** A box that covers most of the photo, or that doubles another one, is not a useful outline. */
function tidyRegions(regions: AiRegion[], type: IssueCategory): AiRegion[] {
  // standing water and a failing road surface can fill much of a frame
  const maxArea = type === 'waterlogging' || type === 'damaged_road' ? 0.8 : 0.55
  const kept: AiRegion[] = []
  for (const r of [...regions].sort((a, b) => area(a) - area(b))) {
    if (area(r) > maxArea) continue
    if (kept.some((k) => iou(k, r) > 0.5)) continue
    kept.push(r)
  }
  return kept.slice(0, 3)
}

/** Never trust the network. Anything that does not match the shape is rejected. */
export function parseAiScene(raw: unknown): AiScene {
  if (!isObj(raw) || !Array.isArray(raw.issues)) throw new AiError('failed', 'Unexpected AI response', 'bad_shape')
  const issues = raw.issues
    .map(parseIssue)
    .filter((i): i is AiIssue => i !== null)
    .slice(0, 3)
  return {
    provider: 'remote',
    model: str(raw.model, 80) || 'Vision model',
    issues,
    title: issues.length ? str(raw.title, 80) : '',
    description: issues.length ? str(raw.description, 320) : '',
    sceneSummary: str(raw.sceneSummary, 200),
    verified: raw.verified !== false,
  }
}

let availability: Promise<boolean> | null = null

/** Does this deployment have the AI endpoint switched on? Asked once per page load. */
export function aiAvailable(): Promise<boolean> {
  if (!availability) {
    availability = fetch(AI_ENDPOINT, { method: 'GET', headers: { accept: 'application/json' } })
      .then(async (res) => {
        // a static host answers unknown paths with index.html, which is not JSON
        if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return false
        const body: unknown = await res.json()
        return isObj(body) && body.enabled === true
      })
      .catch(() => false)
  }
  return availability
}

/** Shrink the photo before upload: faster, cheaper, and the model does not need more. */
export function downscaleForAi(dataUrl: string, maxEdge = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight))
      const w = Math.max(1, Math.round(img.naturalWidth * scale))
      const h = Math.max(1, Math.round(img.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new AiError('failed', 'Canvas unavailable'))
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => reject(new AiError('failed', 'Could not read the photo'))
    img.src = dataUrl
  })
}

/** Send one photo to a server-side AI endpoint and return its raw JSON reply.
 *  Shared by civic and traffic reading. Errors are mapped to AiError kinds. */
export async function postImage(
  endpoint: string,
  dataUrl: string,
  signal?: AbortSignal,
  extra?: Record<string, string>,
): Promise<unknown> {
  if (!(await aiAvailable())) throw new AiError('unavailable', 'AI endpoint not configured')
  const image = await downscaleForAi(dataUrl)
  let res: Response
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...extra, image }),
      signal,
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new AiError('failed', 'Network error', 'network')
  }
  if (res.status === 413) throw new AiError('too_large', 'Photo too large')
  if (res.status === 429) throw new AiError('rate_limited', 'Rate limited')
  if (res.status === 503) throw new AiError('unavailable', 'AI endpoint not configured')
  if (!res.ok) {
    let kind: AiFailure = 'failed'
    let code = `http_${res.status}`
    try {
      const b: unknown = await res.json()
      if (isObj(b) && typeof b.error === 'string') code = b.error
      if (isObj(b) && b.error === 'refused') kind = 'refused'
    } catch {
      /* ignore */
    }
    throw new AiError(kind, `AI endpoint returned ${res.status}`, code)
  }
  try {
    return await res.json()
  } catch {
    throw new AiError('failed', 'AI reply was not JSON', 'bad_reply')
  }
}

/** The failure line shown to the reporter, with the short reason in brackets. */
export function failureText(copy: string, e: unknown): string {
  const code = e instanceof AiError ? e.code : e instanceof Error ? 'client_error' : undefined
  return code ? `${copy} (reason: ${code})` : copy
}

/** Ask the server-side vision model to analyse one civic photo. */
export async function detectIssues(dataUrl: string, signal?: AbortSignal): Promise<AiScene> {
  return parseAiScene(await postImage(AI_ENDPOINT, dataUrl, signal))
}

/** Result for a bundled sample scene. The content is known because the app drew
 *  it, so this is labelled as such and is not presented as a detection. */
export function sampleScene(opts: {
  category: IssueCategory
  safetyKind?: SafetyKind
  title: string
  description: string
  regions: AiRegion[]
}): AiScene {
  return {
    provider: 'sample',
    model: 'Sample scene · known content',
    issues: [
      {
        type: opts.category,
        safetyKind: opts.category === 'public_safety' ? opts.safetyKind : undefined,
        confidence: 100,
        severity: opts.category === 'public_safety' ? 'high' : 'medium',
        evidence: 'This is a bundled sample scene drawn by the app, so its content is known rather than detected.',
        regions: opts.regions,
      },
    ],
    title: opts.title,
    description: opts.description,
    sceneSummary: 'Bundled sample scene',
    verified: true,
  }
}
