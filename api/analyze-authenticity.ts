/**
 * Photo authenticity reading: how likely the photo is AI generated, and how
 * likely it was copied from somewhere else (the web, a screenshot, a news or
 * stock image) instead of taken at the scene.
 *
 * This is deliberately a SEPARATE request from the civic and traffic readers, with
 * its own prompt. It never sees or changes what they decide, and if it fails the
 * app simply falls back to its on-device checks.
 *
 *   GET  /api/analyze-authenticity  ->  { enabled: boolean }
 *   POST /api/analyze-authenticity  { image: "data:image/jpeg;base64,..." }
 *                                   ->  { model, aiGeneratedPct, aiCues[], webSourcedPct, webCues[], photoKind }
 *
 * Honest limits: the model cannot search the web. It judges from what is visible
 * (watermarks, screenshot interface, stock look, generator artefacts). Treat both
 * numbers as estimates, never proof.
 */
import {
  aiEnabled,
  limited,
  parseImage,
  respond,
  runVision,
  type VercelLikeReq,
  type VercelLikeRes,
  type VisionResult,
} from './_vision.js'

const KINDS = ['camera_photo', 'screenshot', 'photo_of_a_screen', 'stock_or_professional', 'illustration_or_render', 'unclear'] as const

const SYSTEM_PROMPT = `You are an image forensics assistant for a civic reporting app. Citizens upload photos of road and street problems. Look at one photo and estimate two SEPARATE things.

1. aiGeneratedPct: how likely the image was created or heavily altered by an AI image generator.
   Cues for it: unnatural smooth or waxy textures, garbled or meaningless text on signs and number plates, melted or inconsistent objects, impossible geometry or perspective, shadows and lighting that disagree, too-perfect symmetry, repeated patterns, odd hands or faces.

2. webSourcedPct: how likely the image was NOT taken by the reporter at the scene, and was instead copied from the web, a news site, social media, a stock library or another source.
   You cannot search the web. Judge only from what is visible. Cues for it: watermarks or logos, stock photo or news agency look, captions or text overlays burned in, screenshot interface elements such as a status bar, buttons, app borders or comment text, a photo taken of a screen (screen glare, moire, a bezel), unusually polished professional composition, a crop that looks lifted from a bigger image.

Rules:
- An ordinary, slightly imperfect phone photo of a road or street is the most common input. It should get LOW numbers on both. Do not raise a number just because the photo is dark, blurry, small, or heavily compressed. Phone cameras and messaging apps do that to real photos.
- Be calibrated. Never answer 0 or 100. Use 5 to 15 for a clearly ordinary photo, and 70 or more only when you can point to specific visible evidence.
- For each number give up to three short, plain reasons that cite what you actually see. When a number is low, say what is absent, for example "No watermark or screen interface is visible".
- photoKind is your best read of what kind of image this is.
- Never identify people or comment on anyone's appearance.
- In every piece of text, do not use em dashes, en dashes or semicolons. Use commas and full stops.`

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    aiGeneratedPct: { type: 'number' },
    aiCues: { type: 'array', items: { type: 'string' } },
    webSourcedPct: { type: 'number' },
    webCues: { type: 'array', items: { type: 'string' } },
    photoKind: { type: 'string', enum: [...KINDS] },
  },
  required: ['aiGeneratedPct', 'aiCues', 'webSourcedPct', 'webCues', 'photoKind'],
  additionalProperties: false,
} as const

const SHAPE_HINT = `Reply with one JSON object and nothing else, in exactly this shape:
{"aiGeneratedPct": number, "aiCues": [string], "webSourcedPct": number, "webCues": [string], "photoKind": ${KINDS.map((k) => `"${k}"`).join('|')}}
Both percentages are numbers from 0 to 100. Each cues array has at most three short strings.`

const clean = (s: unknown) =>
  typeof s === 'string'
    ? s
        .replace(/\s*[—–]\s*/g, ', ')
        .replace(/\s*;\s*/g, '. ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160)
    : ''

/** No model gets to claim certainty either way. */
const pct = (v: unknown) => Math.min(95, Math.max(2, Math.round(Number(v) || 0)))

export async function analyzeAuthenticity(method: string, ip: string, body: unknown): Promise<VisionResult> {
  if (method === 'GET') return { status: 200, body: { enabled: aiEnabled() } }
  if (method !== 'POST') return { status: 405, body: { error: 'method_not_allowed' } }
  if (!aiEnabled()) return { status: 503, body: { error: 'not_configured' } }
  if (limited(`auth:${ip}`)) return { status: 429, body: { error: 'rate_limited' } }

  const img = parseImage(body)
  if (!img.ok) return { status: img.status, body: { error: img.error } }

  const out = await runVision({
    system: SYSTEM_PROMPT,
    userText: 'Estimate how likely this photo is AI-generated, and how likely it was copied from somewhere else.',
    mediaType: img.mediaType,
    base64: img.base64,
    schema: OUTPUT_SCHEMA as unknown as Record<string, unknown>,
    shapeHint: SHAPE_HINT,
  })
  if (out.status !== 200) return out

  const b = out.body
  const cues = (v: unknown) =>
    (Array.isArray(v) ? v : [])
      .map(clean)
      .filter(Boolean)
      .slice(0, 3)
  out.body = {
    model: b.model,
    aiGeneratedPct: pct(b.aiGeneratedPct),
    aiCues: cues(b.aiCues),
    webSourcedPct: pct(b.webSourcedPct),
    webCues: cues(b.webCues),
    photoKind: KINDS.includes(b.photoKind as (typeof KINDS)[number]) ? b.photoKind : 'unclear',
  }
  return out
}

export default async function handler(req: VercelLikeReq, res: VercelLikeRes) {
  await respond(req, res, analyzeAuthenticity)
}
