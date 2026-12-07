/**
 * Server-side traffic violation reading. One photo in, a list of possible
 * violations out, each tied to a rule in the India traffic knowledge base
 * (src/data/trafficRules.ts). The model may only report rules from that list,
 * and only when the photo clearly shows them. An officer always confirms.
 *
 *   GET  /api/analyze-traffic  ->  { enabled: boolean }
 *   POST /api/analyze-traffic  { image: "data:image/jpeg;base64,..." }
 *                              ->  { model, sceneSummary, signalState, findings[] }
 */
import { PHOTO_DETECTABLE_RULES } from '../src/data/trafficRules.js'
import { verifyClaims, type Claim } from './_verify.js'
import { ruleById } from '../src/data/trafficRules.js'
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

const RULE_IDS = PHOTO_DETECTABLE_RULES.map((r) => r.id)
const VEHICLES = ['motorcycle', 'car', 'auto_rickshaw', 'bus', 'truck', 'other'] as const
const SIGNALS = ['red', 'amber', 'green', 'none_visible', 'unclear'] as const
const PLATES = ['visible', 'missing_or_covered', 'not_in_view'] as const

const RULE_LIST = PHOTO_DETECTABLE_RULES.map(
  (r) =>
    `- ${r.id}: ${r.name}.\n  Report ONLY IF: ${r.visualCriteria}\n  A single photo cannot prove: ${r.stillImageLimit}`,
).join('\n')

const SYSTEM_PROMPT = `You review one photo from a citizen reporting a possible traffic violation in India. Your job is to say which listed violations, if any, the photo clearly shows. A traffic officer reviews everything you report, so accuracy matters far more than catching everything.

You may report ONLY these violations, using their exact ids:
${RULE_LIST}

Rules:
- Report a violation only when the "Report ONLY IF" condition is clearly met in the visible pixels. If it is doubtful, partly hidden, too dark or too small to judge, do not report it.
- Citizens send these photos because they saw something wrong, so look carefully for each listed violation, and report the ones that are really there. A bare-headed rider, three people on a bike, a car on a footpath or a vehicle past the stop line are exactly what you are looking for. But never report something you cannot actually see: normal traffic, a busy road, a legally parked car and a helmeted rider are not violations.
- Never report a violation that is not in the list above, even if you see one.
- Traffic in India drives on the left.
- Report each distinct vehicle and violation as its own finding, at most six findings.
- Boxes: give each finding a TIGHT box around the vehicle, or around the specific thing that is wrong. Never draw a box over empty road, sky, a wall or a shadow. If you cannot locate it precisely, leave the finding out.
- confidence is your honest 0 to 100 estimate that this specific violation is really present in the photo. Use a low number when unsure, and prefer leaving the finding out.
- evidence is one plain sentence about what is visible that supports it.
- plate: say whether the vehicle's number plate is visible, missing or covered, or not in view. NEVER read, guess or write out any plate characters. Do not include any plate text anywhere in your reply.
- signalState: the state of a traffic light that applies to the main road user in view, or "none_visible" if no light is in the frame, or "unclear".
- Never identify people, comment on faces or appearance, or guess at anyone's age, religion or background.
- sceneSummary is one sentence about the scene.
- In every piece of text, do not use em dashes, en dashes or semicolons. Use commas and full stops.`

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    sceneSummary: { type: 'string' },
    signalState: { type: 'string', enum: [...SIGNALS] },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ruleId: { type: 'string', enum: RULE_IDS },
          vehicle: { type: 'string', enum: [...VEHICLES] },
          confidence: { type: 'number' },
          evidence: { type: 'string' },
          plate: { type: 'string', enum: [...PLATES] },
          region: {
            type: 'object',
            properties: { x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } },
            required: ['x', 'y', 'w', 'h'],
            additionalProperties: false,
          },
        },
        required: ['ruleId', 'vehicle', 'confidence', 'evidence', 'plate', 'region'],
        additionalProperties: false,
      },
    },
  },
  required: ['sceneSummary', 'signalState', 'findings'],
  additionalProperties: false,
} as const

const quoted = (xs: readonly string[]) => xs.map((s) => `"${s}"`).join('|')

const SHAPE_HINT = `Reply with one JSON object and nothing else, in exactly this shape:
{"sceneSummary": string, "signalState": ${quoted(SIGNALS)}, "findings": [{"ruleId": ${quoted(RULE_IDS)}, "vehicle": ${quoted(VEHICLES)}, "confidence": number, "evidence": string, "plate": ${quoted(PLATES)}, "box_2d": [ymin, xmin, ymax, xmax]}]}
box_2d holds four integers from 0 to 1000, the box edges as a share of the image height and width, where [0, 0, 1000, 1000] is the whole image. Use an empty findings array when the photo clearly shows none of the listed violations.`

export async function analyzeTraffic(method: string, ip: string, body: unknown): Promise<VisionResult> {
  if (method === 'GET') return { status: 200, body: { enabled: aiEnabled(), rules: RULE_IDS.length } }
  if (method !== 'POST') return { status: 405, body: { error: 'method_not_allowed' } }
  if (!aiEnabled()) return { status: 503, body: { error: 'not_configured' } }
  if (limited(ip)) return { status: 429, body: { error: 'rate_limited' } }

  const img = parseImage(body)
  if (!img.ok) return { status: img.status, body: { error: img.error } }

  const out = await runVision({
    system: SYSTEM_PROMPT,
    userText: 'Which of the listed violations, if any, does this photo clearly show?',
    mediaType: img.mediaType,
    base64: img.base64,
    schema: OUTPUT_SCHEMA as unknown as Record<string, unknown>,
    shapeHint: SHAPE_HINT,
    normalizeGemini: (parsed) => {
      for (const f of (parsed.findings ?? []) as Record<string, unknown>[]) {
        const b = geminiBox(f)
        if (b) f.region = b
        delete f.box_2d
      }
    },
  })
  if (out.status !== 200) return out

  // the server is the last line of defence: only known rules, capped, no stray fields
  const first = (Array.isArray(out.body.findings) ? (out.body.findings as Record<string, unknown>[]) : [])
    .filter((f) => typeof f.ruleId === 'string' && RULE_IDS.includes(f.ruleId))
    .slice(0, 6)

  // A second reviewer looks at the same photo and checks every finding. A violation it
  // cannot confirm is dropped, and a box it finds misplaced is corrected or removed.
  const claims: Claim[] = first.map((f) => {
    const rule = ruleById(String(f.ruleId))
    const r = (f.region ?? {}) as Record<string, number>
    return {
      claim: `${rule?.name ?? String(f.ruleId)}: ${String(f.evidence ?? '')}`,
      criteria: rule?.visualCriteria ?? undefined,
      box: { x: Number(r.x), y: Number(r.y), w: Number(r.w), h: Number(r.h) },
    }
  })
  const verdicts = claims.length ? await verifyClaims(img.mediaType, img.base64, claims) : []
  const verified = verdicts !== null

  const findings: Record<string, unknown>[] = []
  first.forEach((f, i) => {
    const stated = Math.min(95, Math.max(0, Number(f.confidence) || 0))
    const evidence = typeof f.evidence === 'string' ? f.evidence.slice(0, 240) : ''
    if (verdicts) {
      const v = verdicts[i]
      if (!v.present) return // not confirmed, so not reported
      findings.push({
        ...f,
        evidence,
        confidence: Math.min(stated, v.confidence || stated),
        region: v.box ?? f.region,
      })
    } else {
      // the review could not run. Report it, but under the bar that auto-fills a violation.
      findings.push({ ...f, evidence, confidence: Math.min(stated, 55) })
    }
  })
  out.body.findings = findings
  out.body.verified = verified
  return out
}

export default async function handler(req: VercelLikeReq, res: VercelLikeRes) {
  await respond(req, res, analyzeTraffic)
}
