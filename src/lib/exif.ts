/**
 * Reads the camera data (EXIF) embedded in a JPEG: phone make and model, the
 * time the photo was taken, the software that last saved it, and the GPS fix.
 *
 * Why it matters: a photo straight from a phone camera usually carries this data.
 * A screenshot, a web download, or a picture forwarded through a chat app usually
 * does not, because those strip it. Reading it for real lets genuine phone photos
 * pass the authenticity check instead of being treated as suspect for having no
 * data the app never looked for.
 *
 * Honest limits: EXIF is easy to add, edit or remove, so it supports a photo's
 * story but never proves it. Only JPEG is read. A format that cannot be read is
 * reported as such, not as "no metadata".
 */

export interface ExifInfo {
  format: 'jpeg' | 'png' | 'webp' | 'heic' | 'other'
  /** the file has camera data we could read */
  present: boolean
  make?: string
  model?: string
  software?: string
  /** when the shutter was pressed, from the camera's own clock (local time, no zone stored) */
  takenAt?: Date
  gps?: { lat: number; lng: number }
}

const sig = (b: Uint8Array) => {
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg' as const
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png' as const
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46) return 'webp' as const
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return 'heic' as const
  return 'other' as const
}

async function bytesOf(src: string): Promise<Uint8Array | null> {
  try {
    // data: and blob: URLs both resolve through fetch, so the original file bytes are what we read
    const res = await fetch(src)
    return new Uint8Array(await res.arrayBuffer())
  } catch {
    return null
  }
}

/** Parse EXIF out of a JPEG's APP1 segment. Pure, so it can be tested on its own. */
export function parseExif(bytes: Uint8Array): ExifInfo {
  const format = sig(bytes)
  const out: ExifInfo = { format, present: false }
  if (format !== 'jpeg') return out

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // walk the JPEG segments to the Exif APP1
  let p = 2
  let tiff = -1
  while (p + 4 < dv.byteLength) {
    if (dv.getUint8(p) !== 0xff) break
    const marker = dv.getUint8(p + 1)
    if (marker === 0xda || marker === 0xd9) break // start of scan or end of image
    const len = dv.getUint16(p + 2)
    if (
      marker === 0xe1 &&
      dv.getUint32(p + 4) === 0x45786966 && // "Exif"
      dv.getUint16(p + 8) === 0
    ) {
      tiff = p + 10
      break
    }
    p += 2 + len
  }
  if (tiff < 0) return out

  const little = dv.getUint16(tiff) === 0x4949
  const u16 = (o: number) => dv.getUint16(tiff + o, little)
  const u32 = (o: number) => dv.getUint32(tiff + o, little)
  if (u16(2) !== 0x002a) return out

  const typeSize: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 }
  const ascii = (o: number, n: number) => {
    let s = ''
    for (let i = 0; i < n; i++) {
      const c = dv.getUint8(tiff + o + i)
      if (c === 0) break
      s += String.fromCharCode(c)
    }
    return s.trim()
  }

  /** read every entry of an IFD into a tag to decoded-value map */
  const readIfd = (offset: number): Map<number, unknown> => {
    const m = new Map<number, unknown>()
    if (offset <= 0 || tiff + offset + 2 > dv.byteLength) return m
    const n = u16(offset)
    for (let i = 0; i < n && i < 200; i++) {
      const e = offset + 2 + i * 12
      if (tiff + e + 12 > dv.byteLength) break
      const tag = u16(e)
      const type = u16(e + 2)
      const count = u32(e + 4)
      const size = (typeSize[type] ?? 1) * count
      const valOff = size <= 4 ? e + 8 : u32(e + 8)
      if (tiff + valOff + size > dv.byteLength) continue
      if (type === 2) m.set(tag, ascii(valOff, count))
      else if (type === 3) m.set(tag, count === 1 ? u16(valOff) : null)
      else if (type === 4) m.set(tag, count === 1 ? u32(valOff) : null)
      else if (type === 5) {
        const r: number[] = []
        for (let k = 0; k < count && k < 6; k++) {
          const num = u32(valOff + k * 8)
          const den = u32(valOff + k * 8 + 4)
          r.push(den ? num / den : 0)
        }
        m.set(tag, r)
      }
    }
    return m
  }

  const ifd0 = readIfd(u32(4))
  const exifPtr = ifd0.get(0x8769)
  const gpsPtr = ifd0.get(0x8825)
  const exifIfd = typeof exifPtr === 'number' ? readIfd(exifPtr) : new Map<number, unknown>()
  const gpsIfd = typeof gpsPtr === 'number' ? readIfd(gpsPtr) : new Map<number, unknown>()

  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
  out.make = str(ifd0.get(0x010f))
  out.model = str(ifd0.get(0x0110))
  out.software = str(ifd0.get(0x0131))

  const when = str(exifIfd.get(0x9003)) ?? str(exifIfd.get(0x9004)) ?? str(ifd0.get(0x0132))
  const t = when && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(when)
  if (t) {
    const d = new Date(+t[1], +t[2] - 1, +t[3], +t[4], +t[5], +t[6])
    // a zeroed or nonsense date is not a capture time
    if (!isNaN(d.getTime()) && +t[1] > 1990) out.takenAt = d
  }

  const dms = (v: unknown) =>
    Array.isArray(v) && v.length >= 3 ? (v[0] as number) + (v[1] as number) / 60 + (v[2] as number) / 3600 : null
  const lat = dms(gpsIfd.get(2))
  const lng = dms(gpsIfd.get(4))
  if (lat !== null && lng !== null && (lat !== 0 || lng !== 0)) {
    out.gps = {
      lat: gpsIfd.get(1) === 'S' ? -lat : lat,
      lng: gpsIfd.get(3) === 'W' ? -lng : lng,
    }
  }

  out.present = !!(out.make || out.model || out.takenAt || out.gps || out.software)
  return out
}

/** Read the camera data of an image given as a data: or blob: URL. Never throws. */
export async function readExif(src: string): Promise<ExifInfo | null> {
  const bytes = await bytesOf(src)
  if (!bytes || bytes.length < 12) return null
  try {
    return parseExif(bytes)
  } catch {
    return { format: sig(bytes), present: false }
  }
}
