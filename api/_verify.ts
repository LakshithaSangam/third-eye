/**
 * Second-opinion pass. After the first read of a photo, a strict reviewer looks
 * at the same photo again with every claim and box from the first pass, and
 * says which are really there. This is what stops a box landing on empty road
 * or a violation being reported that the photo does not show.
 */
import { geminiBox, runVision } from './_vision.js'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface Claim {
  /** plain words, e.g. "a pothole" or "a rider with no helmet" */
  claim: string
  /** extra detail the reviewer should hold the claim to */
  criteria?: string
  /** the box the first pass drew for it, if any */
  box?: Box | null
}

export interface Verdict {
  present: boolean
  /** the reviewer's own 0..100 confidence the claim is true */
  confidence: number
  /** a corrected tight box around the thing, or null when it could not be placed */
  box: Box | null
}

const SYSTEM = `You are a strict second reviewer. A first reader looked at a photo and made claims about it. Check each numbered claim against the photo yourself.

For each claim:
- present: true when a reasonable person looking at this photo would agree the claimed thing is visible, even if the view is not perfect. Set it to false when you cannot actually see it, when it is hidden, or when you would be guessing. Do not reject a claim just because the photo is small or imperfect if the thing is plainly there.
- If a box is given, check the box. A box that sits on empty road, sky, a wall, a shadow or a different object is wrong. If the claimed thing exists elsewhere in the photo, give the correct tight box. If it does not exist, present is false.
- box: a TIGHT box around the claimed thing itself, or no box if you cannot place it precisely.
- confidence: 0 to 100, how sure you are the claim is true. Low when the photo is dark, blurry or ambiguous.
- Do not read number plate characters or identify anyone.`

const SCHEMA = {
  type: 'object',
  properties: {
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          present: { type: 'boolean' },
          confidence: { type: 'number' },
          region: {
            type: 'object',
            properties: { x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } },
            required: ['x', 'y', 'w', 'h'],
            additionalProperties: false,
          },
        },
        required: ['id', 'present', 'confidence', 'region'],
        additionalProperties: false,
      },
    },
  },
  required: ['checks'],
  additionalProperties: false,
} as const

const HINT = `Reply with one JSON object and nothing else, in exactly this shape:
{"checks": [{"id": number, "present": boolean, "confidence": number, "box_2d": [ymin, xmin, ymax, xmax]}]}
Include one entry per claim, using its id. box_2d holds four integers from 0 to 1000, the edges as a share of the image height and width. Use [0, 0, 0, 0] when you cannot place the thing.`

const to1000 = (b: Box) =>
  `[${Math.round(b.y * 1000)}, ${Math.round(b.x * 1000)}, ${Math.round((b.y + b.h) * 1000)}, ${Math.round((b.x + b.w) * 1000)}]`

/** Returns one verdict per claim, in order, or null if the review could not run. */
export async function verifyClaims(
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp',
  base64: string,
  claims: Claim[],
): Promise<Verdict[] | null> {
  if (!claims.length) return []
  const list = claims
    .map((c, i) => {
      const box = c.box
        ? `\n   box_2d ${to1000(c.box)} (as fractions: x ${c.box.x.toFixed(3)}, y ${c.box.y.toFixed(3)}, w ${c.box.w.toFixed(3)}, h ${c.box.h.toFixed(3)})`
        : '\n   no box was given'
      return `${i}. Claim: ${c.claim}${c.criteria ? `\n   Hold it to: ${c.criteria}` : ''}${box}`
    })
    .join('\n')

  const out = await runVision({
    system: SYSTEM,
    userText: `Check these claims against the photo.\n\n${list}`,
    mediaType,
    base64,
    schema: SCHEMA as unknown as Record<string, unknown>,
    shapeHint: HINT,
    normalizeGemini: (parsed) => {
      for (const c of (parsed.checks ?? []) as Record<string, unknown>[]) {
        const b = geminiBox(c)
        c.region = b && b.w > 0.02 && b.h > 0.02 ? b : { x: 0, y: 0, w: 0, h: 0 }
        delete c.box_2d
      }
    },
  })
  if (out.status !== 200 || !Array.isArray(out.body.checks)) return null

  const byId = new Map<number, Record<string, unknown>>()
  for (const c of out.body.checks as Record<string, unknown>[]) {
    if (typeof c.id === 'number') byId.set(c.id, c)
  }
  return claims.map((_, i) => {
    const c = byId.get(i)
    // a claim the reviewer did not answer is not confirmed
    if (!c || typeof c.present !== 'boolean') return { present: false, confidence: 0, box: null }
    const r = (c.region ?? {}) as Partial<Box>
    const ok =
      typeof r.x === 'number' && typeof r.y === 'number' && typeof r.w === 'number' && typeof r.h === 'number' &&
      r.w > 0.02 && r.h > 0.02
    return {
      present: c.present,
      confidence: typeof c.confidence === 'number' ? Math.min(100, Math.max(0, Math.round(c.confidence))) : 0,
      box: ok ? { x: r.x as number, y: r.y as number, w: r.w as number, h: r.h as number } : null,
    }
  })
}
