/**
 * AI screening of the sign-up ID step. One request reads the ID photo, a second looks at the selfie
 * (`api/analyze-id.ts`). The model reports what is visible, this file turns that into plain checks.
 *
 * It is a screening step, not identity proof: no registry lookup, no face-to-face comparison, and a
 * language model can misread a number. The checks below never claim more than that, and the typed ID
 * number is compared here in the browser and never sent anywhere except as part of the photo itself.
 */
import type { IdType } from '@/types'
import { AiError, postImage } from './aiDetect'

export const ID_ENDPOINT = '/api/analyze-id'

export interface IdCheckLine {
  label: string
  state: 'pass' | 'warn' | 'fail'
  detail: string
}

/** ai: read by the vision model. sample: the built-in placeholder pictures. unconfigured: no AI key on the server. */
export type IdCheckMode = 'ai' | 'sample' | 'unconfigured'

export interface IdScreening {
  ok: boolean
  mode: IdCheckMode
  model?: string
  checks: IdCheckLine[]
  /** a plain sentence for the person when ok is false */
  problem?: string
}

type DocType = IdType | 'other_id' | 'not_an_id'

interface DocReading {
  model: string
  isIdDocument: boolean
  documentType: DocType
  idNumber: string
  hasPortraitPhoto: boolean
  capture: 'original_document' | 'photo_of_screen' | 'photocopy_or_print' | 'unclear'
  legible: boolean
  notes: string[]
}

interface SelfieReading {
  model: string
  faceCount: number
  faceClear: boolean
  liveness: 'live_person' | 'photo_of_a_photo_or_screen' | 'not_a_person' | 'unclear'
  notes: string[]
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 160)).slice(0, 3) : []

function parseDoc(raw: unknown): DocReading | null {
  if (!isObj(raw) || typeof raw.isIdDocument !== 'boolean') return null
  return {
    model: typeof raw.model === 'string' ? raw.model.slice(0, 80) : 'Vision model',
    isIdDocument: raw.isIdDocument,
    documentType: (typeof raw.documentType === 'string' ? raw.documentType : 'not_an_id') as DocType,
    idNumber: typeof raw.idNumber === 'string' ? raw.idNumber : '',
    hasPortraitPhoto: raw.hasPortraitPhoto === true,
    capture: (typeof raw.capture === 'string' ? raw.capture : 'unclear') as DocReading['capture'],
    legible: raw.legible === true,
    notes: strs(raw.notes),
  }
}

function parseSelfie(raw: unknown): SelfieReading | null {
  if (!isObj(raw) || typeof raw.faceCount !== 'number') return null
  return {
    model: typeof raw.model === 'string' ? raw.model.slice(0, 80) : 'Vision model',
    faceCount: raw.faceCount,
    faceClear: raw.faceClear === true,
    liveness: (typeof raw.liveness === 'string' ? raw.liveness : 'unclear') as SelfieReading['liveness'],
    notes: strs(raw.notes),
  }
}

const isSample = (dataUrl: string) => dataUrl.startsWith('data:image/svg+xml')

const TYPE_LABEL: Record<DocType, string> = {
  aadhaar: 'an Aadhaar card',
  voter_id: 'a Voter ID',
  driving_licence: 'a driving licence',
  passport: 'a passport',
  other_id: 'another kind of ID',
  not_an_id: 'not an ID',
}

const alnum = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase()

/** Compare only the last four characters, because Aadhaar cards are often masked and the model can slip on the rest. */
function compareNumber(typed: string, read: string): 'match' | 'mismatch' | 'unreadable' {
  const t = alnum(typed)
  const r = alnum(read)
  const visible = r.replace(/X+/g, '')
  if (r.length < 4 || visible.length < 4 || t.length < 4) return 'unreadable'
  return t.slice(-4) === r.slice(-4) ? 'match' : 'mismatch'
}

export function sampleScreening(): IdScreening {
  const sim = 'Sample pictures, not read by AI.'
  return {
    ok: true,
    mode: 'sample',
    checks: [
      { label: 'Document and selfie', state: 'warn', detail: `${sim} The built-in sample images were used for this demo.` },
      { label: 'Registry and face match', state: 'warn', detail: 'Not performed in this prototype.' },
    ],
  }
}

/** Read the ID photo and the selfie with the vision model and turn the readings into plain checks. */
export async function screenId(input: {
  type: IdType
  number: string
  docImage: string
  selfie: string
}): Promise<IdScreening> {
  if (isSample(input.docImage) || isSample(input.selfie)) return sampleScreening()

  let doc: DocReading | null
  let selfie: SelfieReading | null
  try {
    const [d, s] = await Promise.all([
      postImage(ID_ENDPOINT, input.docImage, undefined, { role: 'document' }),
      postImage(ID_ENDPOINT, input.selfie, undefined, { role: 'selfie' }),
    ])
    doc = parseDoc(d)
    selfie = parseSelfie(s)
  } catch (e) {
    if (e instanceof AiError && e.kind === 'unavailable') {
      return {
        ok: true,
        mode: 'unconfigured',
        checks: [
          {
            label: 'AI document check',
            state: 'warn',
            detail: 'The AI service is not switched on for this deployment, so the photos were not read.',
          },
        ],
      }
    }
    const code = e instanceof AiError ? (e.code ?? e.kind) : 'network'
    return {
      ok: false,
      mode: 'ai',
      checks: [],
      problem:
        e instanceof AiError && e.kind === 'rate_limited'
          ? 'Too many checks in a short time. Wait a minute and try again.'
          : `The AI check could not finish (reason: ${code}). Check your connection and try again.`,
    }
  }
  if (!doc || !selfie) {
    return { ok: false, mode: 'ai', checks: [], problem: 'The AI reply was not understood (reason: bad_reply). Try again.' }
  }

  const checks: IdCheckLine[] = []
  const expected = input.type

  // 1. is it an ID at all
  checks.push(
    doc.isIdDocument
      ? { label: 'ID document found', state: 'pass', detail: doc.notes[0] ?? `The photo shows ${TYPE_LABEL[doc.documentType]}.` }
      : {
          label: 'ID document found',
          state: 'fail',
          detail: doc.notes[0] ?? 'The photo does not look like a government ID. Photograph the front of the card in good light.',
        },
  )

  // 2. does it match the type the person picked
  if (doc.isIdDocument) {
    const same = doc.documentType === expected
    checks.push(
      same
        ? { label: 'ID type matches', state: 'pass', detail: `Reads as ${TYPE_LABEL[doc.documentType]}, as selected.` }
        : doc.documentType === 'other_id'
          ? { label: 'ID type matches', state: 'warn', detail: `You selected ${TYPE_LABEL[expected]}, but this looks like another kind of ID.` }
          : { label: 'ID type matches', state: 'fail', detail: `You selected ${TYPE_LABEL[expected]}, but the photo looks like ${TYPE_LABEL[doc.documentType]}.` },
    )

    // 3. does the typed number agree with the printed one
    const cmp = compareNumber(input.number, doc.idNumber)
    checks.push(
      cmp === 'match'
        ? { label: 'ID number matches', state: 'pass', detail: 'The last four characters on the card match the number you typed.' }
        : cmp === 'mismatch'
          ? { label: 'ID number matches', state: 'fail', detail: 'The number printed on the card does not match the one you typed. Check both.' }
          : { label: 'ID number matches', state: 'warn', detail: 'The number was masked or too blurry to read, so it could not be compared.' },
    )

    // 4. portrait and capture quality
    checks.push(
      doc.hasPortraitPhoto
        ? { label: 'Photo on the ID', state: 'pass', detail: 'A portrait photo is visible on the document.' }
        : { label: 'Photo on the ID', state: 'warn', detail: 'No portrait photo was seen. Show the side that carries your photo.' },
    )
    checks.push(
      doc.capture === 'original_document' && doc.legible
        ? { label: 'Photo quality', state: 'pass', detail: 'It looks like a direct, readable photo of the card.' }
        : doc.capture === 'photo_of_screen' || doc.capture === 'photocopy_or_print'
          ? {
              label: 'Photo quality',
              state: 'warn',
              detail:
                doc.capture === 'photo_of_screen'
                  ? 'This looks like a picture of a screen. A photo of the physical card is better.'
                  : 'This looks like a photocopy or print. A photo of the original card is better.',
            }
          : { label: 'Photo quality', state: 'warn', detail: doc.legible ? 'The capture type is unclear.' : 'The text is hard to read. Retake it closer and in better light.' },
    )
  }

  // 5. selfie
  const oneFace = selfie.faceCount === 1 && selfie.faceClear
  checks.push(
    oneFace && selfie.liveness === 'live_person'
      ? { label: 'Selfie', state: 'pass', detail: selfie.notes[0] ?? 'One clear face was found.' }
      : selfie.faceCount === 0 || selfie.liveness === 'not_a_person'
        ? { label: 'Selfie', state: 'fail', detail: 'No face was found. Face the camera in good light.' }
        : selfie.faceCount > 1
          ? { label: 'Selfie', state: 'fail', detail: 'More than one face was found. Only you should be in the selfie.' }
          : selfie.liveness === 'photo_of_a_photo_or_screen'
            ? { label: 'Selfie', state: 'fail', detail: 'This looks like a picture of a photo or a screen. Take a live selfie.' }
            : { label: 'Selfie', state: 'warn', detail: selfie.notes[0] ?? 'The face was not clear enough. A brighter, closer selfie is better.' },
  )

  // what this prototype does not do, said plainly
  checks.push({
    label: 'Registry and face match',
    state: 'warn',
    detail: 'Not performed in this prototype. A real launch would use DigiLocker or eKYC.',
  })

  const failed = checks.find((c) => c.state === 'fail')
  return {
    ok: !failed,
    mode: 'ai',
    model: doc.model,
    checks,
    problem: failed ? `${failed.label}: ${failed.detail}` : undefined,
  }
}
