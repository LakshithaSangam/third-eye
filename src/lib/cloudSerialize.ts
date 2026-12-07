/**
 * Pure helpers for the Firestore / Storage sync (see data/cloudSync.ts). No Firebase imports here, so they can be tested alone.
 *
 * Firestore rules of thumb these helpers enforce:
 *  - a document may not contain `undefined` anywhere (the write throws), and is capped at 1 MB;
 *  - photos therefore never go inside a document: every `data:image/...` string is lifted out, uploaded to Storage, and
 *    replaced by its download URL.
 */

export type Path = (string | number)[]

export interface DataUrlRef {
  path: Path
  dataUrl: string
}

export function isDataUrl(v: unknown): v is string {
  return typeof v === 'string' && /^data:image\/(?:jpeg|png|webp);base64,/.test(v)
}

/** Deep clone that drops `undefined` (Firestore rejects it) and anything that is not plain JSON. */
export function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** Every inline photo inside a record, with the path to it. */
export function collectDataUrls(value: unknown, base: Path = []): DataUrlRef[] {
  if (isDataUrl(value)) return [{ path: base, dataUrl: value }]
  const out: DataUrlRef[] = []
  if (Array.isArray(value)) {
    value.forEach((v, i) => out.push(...collectDataUrls(v, [...base, i])))
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out.push(...collectDataUrls(v, [...base, k]))
  }
  return out
}

/** Immutable set: returns a copy of `value` with `next` written at `path`. */
export function setAtPath<T>(value: T, path: Path, next: unknown): T {
  if (path.length === 0) return next as T
  const [head, ...rest] = path
  if (Array.isArray(value)) {
    const copy = value.slice()
    copy[head as number] = setAtPath(copy[head as number], rest, next)
    return copy as unknown as T
  }
  const obj = { ...(value as Record<string, unknown>) }
  obj[head as string] = setAtPath(obj[head as string], rest, next)
  return obj as T
}

/** A stable, filesystem-safe name for the photo at `path`, e.g. ['confirmations', 2, 'photo'] -> 'confirmations-2-photo'. */
export function storageName(path: Path): string {
  return path.map((p) => String(p).replace(/[^A-Za-z0-9_-]/g, '')).join('-')
}

export function dataUrlMime(dataUrl: string): string {
  const m = /^data:(image\/[a-z]+);base64,/.exec(dataUrl)
  return m ? m[1] : 'image/jpeg'
}

export function dataUrlExt(dataUrl: string): string {
  const mime = dataUrlMime(dataUrl)
  return mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'
}

/** Approximate decoded size in bytes of a base64 data URL. */
export function dataUrlBytes(dataUrl: string): number {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
  return Math.floor((b64.length * 3) / 4) - pad
}

export interface Diff<T> {
  /** new or changed records, to be written */
  upserts: T[]
  /** ids that were synced before and are gone now */
  removedIds: string[]
}

/** Compare the previously synced snapshot (id -> JSON) with the current list. */
export function diffById<T extends { id: string }>(synced: Map<string, string>, current: T[], include: (item: T) => boolean = () => true): Diff<T> {
  const upserts: T[] = []
  const seen = new Set<string>()
  for (const item of current) {
    if (!include(item)) continue
    seen.add(item.id)
    if (synced.get(item.id) !== JSON.stringify(item)) upserts.push(item)
  }
  const removedIds: string[] = []
  for (const id of synced.keys()) if (!seen.has(id)) removedIds.push(id)
  return { upserts, removedIds }
}

/**
 * What goes to the shared database. Private contact details never do: the community feed is readable by every signed-in
 * citizen, so the reporter's e-mail address stays on their own device. The display name is kept (it is shown on the feed).
 */
export function toCloudReport<T extends object>(r: T): T {
  const reporter = (r as { reporter?: { name: string; email: string } }).reporter
  if (!reporter) return r
  return { ...r, reporter: { name: reporter.name, email: '' } }
}
