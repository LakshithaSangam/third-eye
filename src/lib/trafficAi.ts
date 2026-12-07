/**
 * AI reading of a traffic photo for "Report a traffic violation".
 *
 * The server asks a vision model whether the photo clearly shows any violation
 * from the India traffic knowledge base (src/data/trafficRules.ts) and returns
 * the rule ids it found. Nothing here is a ruling: every finding is labelled
 * "possible" and an officer confirms it. Findings come back only for rules the
 * knowledge base marks as photo-detectable, and the model is told never to read
 * number plate characters.
 */
import type { ViolationType } from '@/types'
import { PHOTO_DETECTABLE_RULES, ruleCitation, ruleById, type TrafficRule } from '@/data/trafficRules'
import { AiError, cleanText, postImage } from './aiDetect'

export const TRAFFIC_AI_ENDPOINT = '/api/analyze-traffic'

/** Below this the model is guessing. A finding under the bar is shown as "not added". */
export const TRAFFIC_AI_MIN_CONFIDENCE = 60

export interface AiTrafficFinding {
  rule: TrafficRule
  /** the model's own stated confidence, 0..100, not a calibrated probability */
  confidence: number
  vehicle: string
  evidence: string
  plate: 'visible' | 'missing_or_covered' | 'not_in_view'
  /** fractions of the image, 0..1 */
  region: { x: number; y: number; w: number; h: number }
  /** the app violation type this maps to, when the app has one */
  appType: ViolationType | null
}

export interface AiTrafficScene {
  model: string
  sceneSummary: string
  signalState: 'red' | 'amber' | 'green' | 'none_visible' | 'unclear'
  /** highest confidence first */
  findings: AiTrafficFinding[]
  /** true when a second reviewer pass confirmed each finding. False when that pass could not run. */
  verified: boolean
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const SIGNALS = ['red', 'amber', 'green', 'none_visible', 'unclear'] as const
const PLATES = ['visible', 'missing_or_covered', 'not_in_view'] as const
const OK_IDS = new Set(PHOTO_DETECTABLE_RULES.map((r) => r.id))

function parseFinding(v: unknown): AiTrafficFinding | null {
  if (!isObj(v) || typeof v.ruleId !== 'string' || !OK_IDS.has(v.ruleId)) return null
  const rule = ruleById(v.ruleId)
  const conf = num(v.confidence)
  const r = isObj(v.region) ? v.region : null
  const x = r ? num(r.x) : null
  const y = r ? num(r.y) : null
  const w = r ? num(r.w) : null
  const h = r ? num(r.h) : null
  if (!rule || conf === null || x === null || y === null || w === null || h === null) return null
  const cw = clamp(w, 0.03, 1)
  const ch = clamp(h, 0.03, 1)
  return {
    rule,
    confidence: Math.round(clamp(conf, 0, 100)),
    vehicle: typeof v.vehicle === 'string' ? v.vehicle : 'other',
    evidence: typeof v.evidence === 'string' ? cleanText(v.evidence).slice(0, 240) : '',
    plate: PLATES.includes(v.plate as (typeof PLATES)[number]) ? (v.plate as AiTrafficFinding['plate']) : 'not_in_view',
    region: { x: clamp(x, 0, 1 - cw), y: clamp(y, 0, 1 - ch), w: cw, h: ch },
    appType: rule.app,
  }
}

/** Never trust the network. Anything off-shape or off-list is dropped. */
export function parseTrafficScene(raw: unknown): AiTrafficScene {
  if (!isObj(raw) || !Array.isArray(raw.findings)) throw new AiError('failed', 'Unexpected AI response', 'bad_shape')
  const findings = raw.findings
    .map(parseFinding)
    .filter((f): f is AiTrafficFinding => f !== null)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 6)
  return {
    model: typeof raw.model === 'string' ? cleanText(raw.model).slice(0, 80) : 'Vision model',
    sceneSummary: typeof raw.sceneSummary === 'string' ? cleanText(raw.sceneSummary).slice(0, 220) : '',
    signalState: SIGNALS.includes(raw.signalState as (typeof SIGNALS)[number])
      ? (raw.signalState as AiTrafficScene['signalState'])
      : 'unclear',
    findings,
    verified: raw.verified !== false,
  }
}

export async function detectTrafficViolations(dataUrl: string, signal?: AbortSignal): Promise<AiTrafficScene> {
  return parseTrafficScene(await postImage(TRAFFIC_AI_ENDPOINT, dataUrl, signal))
}

/** The line shown on a finding: what the rule says and where it comes from. */
export function findingRuleText(f: AiTrafficFinding): string {
  const cite = ruleCitation(f.rule)
  return `${f.rule.name}${cite ? ` (${cite})` : ''}. Read from the photo by AI, pending officer confirmation.`
}
