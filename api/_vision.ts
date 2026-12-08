/**
 * Shared vision-model caller for every AI endpoint (civic photos, traffic photos).
 * Picks the provider from the environment and returns plain JSON. Files starting
 * with _ are not deployed as Vercel functions.
 *
 *   GEMINI_API_KEY     free tier, used first when present (GEMINI_MODEL overrides the model)
 *   ANTHROPIC_API_KEY  paid, used when there is no Gemini key (CIVIC_AI_MODEL overrides the model)
 *   AI_PROVIDER=anthropic|gemini forces one when both keys are set.
 *
 * Note: on Google's free tier, content sent may be used to improve Google's
 * products. Fine for demo and test photos, not for real citizens' photos.
 */
import Anthropic from '@anthropic-ai/sdk'

export interface VisionResult {
  status: number
  body: Record<string, unknown>
}

export interface VisionRequest {
  system: string
  userText: string
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp'
  base64: string
  /** JSON Schema used with Anthropic structured outputs (boxes as x, y, w, h fractions) */
  schema: Record<string, unknown>
  /** plain-words description of the JSON shape, for providers without strict schemas (boxes as box_2d) */
  shapeHint: string
  /** turn Gemini's reply into the shape the client expects (e.g. box_2d into x, y, w, h) */
  normalizeGemini?: (parsed: Record<string, unknown>) => void
}

const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5'
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
/** Tried in order when the main model is overloaded or out of quota. The free tier counts each model
 *  separately, so a second model is often available when the first says "high demand". */
const GEMINI_FALLBACKS = ['gemini-flash-lite-latest', 'gemini-3.6-flash', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite']
/** one stuck request must not hold up the others, and the whole chain has to end while the user is still waiting */
const GEMINI_TRY_MS = 20_000
const GEMINI_TOTAL_MS = 45_000

export function provider(): 'gemini' | 'anthropic' | null {
  const hasG = !!process.env.GEMINI_API_KEY
  const hasA = !!process.env.ANTHROPIC_API_KEY
  const pick = process.env.AI_PROVIDER
  if (pick === 'anthropic' && hasA) return 'anthropic'
  if (pick === 'gemini' && hasG) return 'gemini'
  return hasG ? 'gemini' : hasA ? 'anthropic' : null
}

export function aiEnabled(): boolean {
  return provider() !== null
}

/** Gemini boxes are [ymin, xmin, ymax, xmax] on 0..1000. The app wants x, y, w, h as 0..1. */
export function geminiBox(r: Record<string, unknown>): { x: number; y: number; w: number; h: number } | null {
  const b = r.box_2d
  if (!Array.isArray(b) || b.length !== 4 || b.some((n) => typeof n !== 'number')) return null
  const [y0, x0, y1, x1] = (b as number[]).map((n) => Math.min(1, Math.max(0, n / 1000)))
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }
}

/** Worth trying again, or on another model: overloaded, out of quota, empty or cut-off replies. */
const retryable = (r: VisionResult) =>
  r.status === 429 || (r.status === 502 && ['empty', 'bad_json', 'upstream'].includes(String(r.body.error)))

export async function runVision(req: VisionRequest): Promise<VisionResult> {
  if (provider() !== 'gemini') return viaAnthropic(req)
  const main = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL
  // the main model gets a second go at the end, which covers a short network drop
  const chain = [main, ...GEMINI_FALLBACKS.filter((m) => m !== main), main]
  const started = Date.now()
  let last: VisionResult = { status: 502, body: { error: 'upstream' } }
  for (let i = 0; i < chain.length; i++) {
    if (i > 0 && Date.now() - started > GEMINI_TOTAL_MS) break
    // a short pause before the retry on the same model, none when switching model
    if (i === chain.length - 1) await new Promise((r) => setTimeout(r, 1500))
    last = await viaGemini(req, chain[i])
    if (!retryable(last)) return last
    console.error(`vision: ${chain[i]} unavailable (${last.status} ${String(last.body.error)}), trying the next option`)
  }
  return last
}

async function viaGemini(req: VisionRequest, model: string): Promise<VisionResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(GEMINI_TRY_MS),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `${req.system}\n\n${req.shapeHint}` }] },
        contents: [
          {
            role: 'user',
            parts: [{ inline_data: { mime_type: req.mediaType, data: req.base64 } }, { text: req.userText }],
          },
        ],
        // generous, because a busy photo gives a long reply and a cut-off reply is invalid JSON
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 8192 },
      }),
    })
  } catch (e) {
    console.error('gemini network error', e instanceof Error ? e.message : e)
    return { status: 502, body: { error: 'upstream' } }
  }

  if (res.status === 429) return { status: 429, body: { error: 'rate_limited' } }
  if (!res.ok) {
    console.error('gemini API error', res.status, (await res.text()).slice(0, 400))
    return { status: 502, body: { error: 'upstream' } }
  }

  let data: {
    promptFeedback?: { blockReason?: string }
    candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[]
  }
  try {
    data = (await res.json()) as typeof data
  } catch (e) {
    console.error('gemini reply cut short', e instanceof Error ? e.message : e)
    return { status: 502, body: { error: 'upstream' } }
  }
  const cand = data.candidates?.[0]
  if (data.promptFeedback?.blockReason || cand?.finishReason === 'SAFETY' || cand?.finishReason === 'PROHIBITED_CONTENT')
    return { status: 422, body: { error: 'refused' } }
  const text = cand?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  if (!text) {
    console.error('gemini empty reply, finishReason', cand?.finishReason)
    return { status: 502, body: { error: 'empty', detail: cand?.finishReason ?? null } }
  }
  try {
    // some models still wrap JSON in a code fence
    const clean = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    const parsed = JSON.parse(clean) as Record<string, unknown>
    req.normalizeGemini?.(parsed)
    return { status: 200, body: { ...parsed, model: `Gemini · ${model}` } }
  } catch {
    console.error('gemini reply was not valid JSON, finishReason', cand?.finishReason, 'start:', text.slice(0, 120))
    return { status: 502, body: { error: 'bad_json', detail: cand?.finishReason ?? null } }
  }
}

async function viaAnthropic(req: VisionRequest): Promise<VisionResult> {
  const client = new Anthropic() // reads ANTHROPIC_API_KEY
  const model = process.env.CIVIC_AI_MODEL || DEFAULT_ANTHROPIC_MODEL
  try {
    const response = await client.beta.messages.create({
      model,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      // if the model declines on a safety policy, the API retries on a fallback inside the same call
      fallbacks: 'default',
      system: req.system,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: req.schema } },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: req.mediaType, data: req.base64 } },
            { type: 'text', text: req.userText },
          ],
        },
      ],
    })
    if (response.stop_reason === 'refusal') return { status: 422, body: { error: 'refused' } }
    if (response.stop_reason === 'max_tokens') return { status: 502, body: { error: 'truncated' } }
    const text = response.content.find((b) => b.type === 'text')
    if (!text || text.type !== 'text') return { status: 502, body: { error: 'empty' } }
    return { status: 200, body: { ...(JSON.parse(text.text) as Record<string, unknown>), model: response.model } }
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { status: 429, body: { error: 'rate_limited' } }
    if (e instanceof Anthropic.APIError) {
      console.error('anthropic API error', e.status, e.message)
      return { status: 502, body: { error: 'upstream' } }
    }
    console.error('vision error', e instanceof Error ? e.message : e)
    return { status: 502, body: { error: 'failed' } }
  }
}

/* ---- request guards shared by the endpoints ---- */

/** Best-effort per-IP limit. A serverless instance only remembers its own
 *  requests, so this slows casual abuse but is not a hard guarantee. For a real
 *  launch put Vercel's WAF rate limiting or an authenticated check in front. */
const hits = new Map<string, number[]>()
export function limited(ip: string, perMinute = 10): boolean {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000)
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5000) hits.clear()
  return recent.length > perMinute
}

/** base64 characters. The client downsizes to ~1280px, far below this. */
const MAX_IMAGE_CHARS = 4_000_000

export function parseImage(
  body: unknown,
): { ok: true; mediaType: VisionRequest['mediaType']; base64: string } | { ok: false; status: number; error: string } {
  const image = typeof body === 'object' && body !== null ? (body as { image?: unknown }).image : undefined
  const m = typeof image === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image) : null
  if (!m) return { ok: false, status: 400, error: 'bad_image' }
  if (m[2].length > MAX_IMAGE_CHARS) return { ok: false, status: 413, error: 'too_large' }
  return { ok: true, mediaType: m[1] as VisionRequest['mediaType'], base64: m[2] }
}

export interface VercelLikeReq {
  method?: string
  body?: unknown
  headers: Record<string, string | string[] | undefined>
  socket?: { remoteAddress?: string }
}
export interface VercelLikeRes {
  status(code: number): VercelLikeRes
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

export async function respond(
  req: VercelLikeReq,
  res: VercelLikeRes,
  run: (method: string, ip: string, body: unknown) => Promise<VisionResult>,
) {
  const fwd = req.headers['x-forwarded-for']
  const ip = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0].trim() || req.socket?.remoteAddress || 'unknown'
  const out = await run(req.method ?? 'GET', ip, req.body)
  res.setHeader('Cache-Control', 'no-store')
  res.status(out.status).json(out.body)
}
