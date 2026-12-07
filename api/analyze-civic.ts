/**
 * Server-side civic photo analysis. Runs as a Vercel function in production and
 * behind the Vite dev server locally (see vite.config.ts), so the AI provider's
 * API key stays on the server and never reaches the browser.
 *
 *   GET  /api/analyze-civic  ->  { enabled: boolean }
 *   POST /api/analyze-civic  { image: "data:image/jpeg;base64,..." }
 *                            ->  { model, issues[], title, description, sceneSummary }
 *
 * Provider selection and keys: see _vision.ts.
 */
import { SYSTEM_PROMPT, JSON_SHAPE_HINT } from './_prompt.js'
import { verifyClaims, type Claim } from './_verify.js'
import {
  aiEnabled,
  geminiBox,
  limited,
  parseImage,
  respond,
  runVision,
  type VercelLikeReq,
  type VercelLikeRes,
  type VisionResult,
} from './_vision.js'

const CATEGORIES = [
  'pothole',
  'damaged_road',
  'garbage',
  'waterlogging',
  'broken_streetlight',
  'public_safety',
  'other',
] as const

const SAFETY_KINDS = [
  'fire',
  'gas_leak',
  'flooding',
  'fallen_tree',
  'road_obstruction',
  'road_closure',
  'unsafe_construction',
  'accident',
  'accident_zone',
  'crowd',
  'public_disturbance',
] as const

/** Anthropic structured outputs. Numeric ranges are enforced when the reply is parsed. */
const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    sceneSummary: { type: 'string' },
    title: { type: 'string' },
    description: { type: 'string' },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: [...CATEGORIES] },
          safetyKind: { type: 'string', enum: [...SAFETY_KINDS, 'none'] },
          confidence: { type: 'number' },
          sizeVsLane: { type: 'string', enum: ['tiny', 'small', 'medium', 'large'] },
          blocksTraffic: { type: 'string', enum: ['no', 'partly', 'fully'] },
          immediateDanger: { type: 'boolean' },
          evidence: { type: 'string' },
          regions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
                w: { type: 'number' },
                h: { type: 'number' },
                label: { type: 'string' },
              },
              required: ['x', 'y', 'w', 'h', 'label'],
              additionalProperties: false,
            },
          },
        },
        required: [
          'type',
          'safetyKind',
          'confidence',
          'sizeVsLane',
          'blocksTraffic',
          'immediateDanger',
          'evidence',
          'regions',
        ],
        additionalProperties: false,
      },
    },
  },
  required: ['sceneSummary', 'title', 'description', 'issues'],
  additionalProperties: false,
} as const

export type AnalyzeResult = VisionResult
export { aiEnabled }

type Size = 'tiny' | 'small' | 'medium' | 'large'
type Blocks = 'no' | 'partly' | 'fully'

const SIZE_PTS: Record<Size, number> = { tiny: 0, small: 1, medium: 2, large: 3 }
const BLOCK_PTS: Record<Blocks, number> = { no: 0, partly: 1, fully: 2 }
const SIZE_WORD: Record<Size, string> = {
  tiny: 'A tiny',
  small: 'A small',
  medium: 'A medium-sized',
  large: 'A large',
}
const BLOCK_WORD: Record<Blocks, string> = {
  no: 'not blocking traffic',
  partly: 'partly blocking traffic',
  fully: 'blocking a lane',
}

/** Severity comes from facts about the issue, never from how alarming the model sounds. */
export function gradeSeverity(i: {
  type: string
  sizeVsLane: Size
  blocksTraffic: Blocks
  immediateDanger: boolean
}): { severity: 'low' | 'medium' | 'high'; reason: string } {
  if (i.immediateDanger) return { severity: 'high', reason: 'People appear to be in immediate danger.' }
  let score = SIZE_PTS[i.sizeVsLane] + BLOCK_PTS[i.blocksTraffic]
  if (i.type === 'waterlogging') score += 1
  if (i.type === 'garbage') score = Math.max(0, score - 1)
  // a lamp has no meaningful size, so it grades as a standing medium
  if (i.type === 'broken_streetlight') score = 2
  const severity = score >= 4 ? 'high' : score >= 2 ? 'medium' : 'low'
  const reason =
    i.type === 'broken_streetlight'
      ? 'A dark streetlight reduces safety at night.'
      : `${SIZE_WORD[i.sizeVsLane]} issue, ${BLOCK_WORD[i.blocksTraffic]}, with no immediate danger to people.`
  return { severity, reason }
}

const isSize = (v: unknown): v is Size => v === 'tiny' || v === 'small' || v === 'medium' || v === 'large'
const isBlocks = (v: unknown): v is Blocks => v === 'no' || v === 'partly' || v === 'fully'

type RawIssue = Record<string, unknown> & { regions?: Record<string, unknown>[] }

export async function analyzeCivic(method: string, ip: string, body: unknown): Promise<AnalyzeResult> {
  if (method === 'GET') return { status: 200, body: { enabled: aiEnabled() } }
  if (method !== 'POST') return { status: 405, body: { error: 'method_not_allowed' } }
  if (!aiEnabled()) return { status: 503, body: { error: 'not_configured' } }
  if (limited(ip)) return { status: 429, body: { error: 'rate_limited' } }

  const img = parseImage(body)
  if (!img.ok) return { status: img.status, body: { error: img.error } }

  const out = await runVision({
    system: SYSTEM_PROMPT,
    userText: 'Analyse this photo for the civic issue report.',
    mediaType: img.mediaType,
    base64: img.base64,
    schema: OUTPUT_SCHEMA as unknown as Record<string, unknown>,
    shapeHint: JSON_SHAPE_HINT,
    normalizeGemini: (parsed) => {
      for (const issue of (parsed.issues ?? []) as RawIssue[]) {
        issue.regions = (issue.regions ?? []).flatMap((r) => {
          const box = geminiBox(r)
          return box ? [{ ...box, label: r.label }] : []
        })
      }
    },
  })
  if (out.status !== 200) return out

  const issues = (Array.isArray(out.body.issues) ? (out.body.issues as RawIssue[]) : []).slice(0, 3)

  // 1. second opinion on every box, and on the issue itself when it has none
  const claims: Claim[] = []
  const owners: { issue: number; region: number | null }[] = []
  issues.forEach((iss, n) => {
    const regions = iss.regions ?? []
    const what = `${String(iss.type)}${iss.safetyKind && iss.safetyKind !== 'none' ? ` (${String(iss.safetyKind)})` : ''}: ${String(iss.evidence ?? '')}`
    if (!regions.length) {
      claims.push({ claim: what })
      owners.push({ issue: n, region: null })
    }
    regions.forEach((r, j) => {
      claims.push({
        claim: what,
        box: { x: Number(r.x), y: Number(r.y), w: Number(r.w), h: Number(r.h) },
      })
      owners.push({ issue: n, region: j })
    })
  })
  const verdicts = claims.length ? await verifyClaims(img.mediaType, img.base64, claims) : []
  const verified = verdicts !== null

  if (verdicts) {
    const keep: Record<number, Record<string, unknown>[]> = {}
    const typeConf: Record<number, number> = {}
    const anyPresent: Record<number, boolean> = {}
    owners.forEach((o, k) => {
      const v = verdicts[k]
      if (v.present) {
        typeConf[o.issue] = Math.max(typeConf[o.issue] ?? 0, v.confidence)
        anyPresent[o.issue] = true
      }
      if (o.region === null) return
      const r = issues[o.issue].regions?.[o.region]
      // a box the reviewer rejects is dropped. One it corrects is replaced by the tighter box.
      if (!v.present || !r) return
      ;(keep[o.issue] ??= []).push(v.box ? { ...v.box, label: r.label } : r)
    })
    issues.forEach((iss, n) => {
      iss.regions = keep[n] ?? []
      const first = typeof iss.confidence === 'number' ? iss.confidence : 0
      // the stated confidence can never exceed what the reviewer could confirm
      iss.confidence = anyPresent[n] ? Math.min(first, typeConf[n] || first) : Math.min(first, 40)
    })
  } else {
    // the review could not run. Keep the first read but do not let it look certain.
    for (const iss of issues) {
      iss.confidence = Math.min(typeof iss.confidence === 'number' ? iss.confidence : 0, 80)
    }
  }

  // 2. severity from facts, not from the model's sense of drama
  for (const iss of issues) {
    const size: Size = isSize(iss.sizeVsLane) ? iss.sizeVsLane : 'medium'
    const blocks: Blocks = isBlocks(iss.blocksTraffic) ? iss.blocksTraffic : 'partly'
    const g = gradeSeverity({
      type: String(iss.type),
      sizeVsLane: size,
      blocksTraffic: blocks,
      immediateDanger: iss.immediateDanger === true,
    })
    iss.severity = g.severity
    iss.severityReason = g.reason
    // no model gets to claim certainty
    iss.confidence = Math.min(95, Number(iss.confidence) || 0)
    iss.sizeVsLane = size
    iss.blocksTraffic = blocks
  }

  out.body.issues = issues
  out.body.verified = verified
  return out
}

export default async function handler(req: VercelLikeReq, res: VercelLikeRes) {
  await respond(req, res, analyzeCivic)
}
