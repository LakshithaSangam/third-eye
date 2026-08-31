/**
 * On-device object detection for traffic frames.
 *
 * This is a REAL model: TensorFlow.js running COCO-SSD (SSDLite MobileNet v2) in
 * the browser. It genuinely finds people, bicycles, cars, motorcycles, buses and
 * trucks in an uploaded photo or a grabbed video frame and returns real boxes
 * with real confidences.
 *
 * What it does NOT do: it has no notion of "helmet", "seatbelt", "triple riding"
 * or signal state — those are not COCO classes. So the specific violation stays
 * citizen-tagged and officer-confirmed; the model's job is only to locate the
 * road users so the tag can be anchored to a real detected rider.
 *
 * The model weights (~5 MB) are fetched from Google's tfjs-models CDN on first
 * use and then cached by the browser.
 */
import type { BoundingBox } from '@/types'
import { shortId } from '@/lib/utils'

export type RoadUserClass = 'person' | 'bicycle' | 'car' | 'motorcycle' | 'bus' | 'truck'

export interface RoadUser {
  cls: RoadUserClass
  /** 0..1 detector confidence */
  score: number
  /** normalised 0..1, fractions of the frame */
  box: { x: number; y: number; w: number; h: number }
}

export interface DetectOutcome {
  users: RoadUser[]
  /** false when the model could not load or run (offline, WebGL blocked, …) */
  ok: boolean
  reason?: string
}

const KEEP: RoadUserClass[] = ['person', 'bicycle', 'car', 'motorcycle', 'bus', 'truck']
/** COCO classes that are motor vehicles for the compliance count */
export const MOTOR_CLASS: Partial<Record<RoadUserClass, 'car' | 'motorcycle' | 'bus' | 'truck'>> = {
  car: 'car',
  motorcycle: 'motorcycle',
  bus: 'bus',
  truck: 'truck',
}

type CocoModel = import('@tensorflow-models/coco-ssd').ObjectDetection

let modelPromise: Promise<CocoModel> | null = null

function loadModel(): Promise<CocoModel> {
  if (!modelPromise) {
    modelPromise = (async () => {
      const tf = await import('@tensorflow/tfjs')
      await tf.ready()
      const cocoSsd = await import('@tensorflow-models/coco-ssd')
      return cocoSsd.load({ base: 'lite_mobilenet_v2' })
    })().catch((e) => {
      modelPromise = null // let a later call retry
      throw e
    })
  }
  return modelPromise
}

/** Kick off the model download early (e.g. when the upload page mounts). */
export function warmUpDetector(): void {
  void loadModel().catch(() => {
    /* a real detect() call will surface the failure */
  })
}

function decode(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image decode failed'))
    img.src = src
  })
}

export async function detectRoadUsers(dataUrl: string, minScore = 0.34): Promise<DetectOutcome> {
  try {
    const [model, img] = await Promise.all([loadModel(), decode(dataUrl)])
    const w = img.naturalWidth || img.width || 1
    const h = img.naturalHeight || img.height || 1
    const preds = await model.detect(img, 30)
    const users = preds
      .filter((p) => (KEEP as string[]).includes(p.class) && p.score >= minScore)
      .map((p) => {
        const [px, py, pw, ph] = p.bbox
        return {
          cls: p.class as RoadUserClass,
          score: p.score,
          box: {
            x: Math.max(0, Math.min(1, px / w)),
            y: Math.max(0, Math.min(1, py / h)),
            w: Math.max(0, Math.min(1, pw / w)),
            h: Math.max(0, Math.min(1, ph / h)),
          },
        }
      })
      .sort((a, b) => b.score - a.score)
    return { users, ok: true }
  } catch (e) {
    return { users: [], ok: false, reason: e instanceof Error ? e.message : 'detector unavailable' }
  }
}

export function roadUserToBox(u: RoadUser, label: string, tone: BoundingBox['tone']): BoundingBox {
  return {
    id: shortId(6),
    x: u.box.x,
    y: u.box.y,
    w: u.box.w,
    h: u.box.h,
    label,
    confidence: Math.round(u.score * 100),
    tone,
  }
}

/** The detected road user the reporter's tap falls on, or the closest one within
 *  ~18% of the frame. null if the tap is nowhere near a detection. */
export function nearestUser(users: RoadUser[], pt: { x: number; y: number }): RoadUser | null {
  let best: RoadUser | null = null
  let bestD = Infinity
  for (const u of users) {
    const inside =
      pt.x >= u.box.x && pt.x <= u.box.x + u.box.w && pt.y >= u.box.y && pt.y <= u.box.y + u.box.h
    const cx = u.box.x + u.box.w / 2
    const cy = u.box.y + u.box.h / 2
    const d = inside ? -1 : Math.hypot(cx - pt.x, cy - pt.y)
    if (d < bestD) {
      bestD = d
      best = u
    }
  }
  return best && bestD < 0.18 ? best : null
}
