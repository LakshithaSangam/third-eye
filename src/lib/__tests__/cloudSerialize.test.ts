import { describe, expect, it } from 'vitest'
import {
  collectDataUrls,
  dataUrlBytes,
  dataUrlExt,
  diffById,
  isDataUrl,
  setAtPath,
  storageName,
  stripUndefined,
  toCloudReport,
} from '../cloudSerialize'

const JPG = 'data:image/jpeg;base64,AAAA'
const PNG = 'data:image/png;base64,BBBB'

describe('stripUndefined', () => {
  it('removes undefined values, which Firestore rejects', () => {
    expect(stripUndefined({ a: 1, b: undefined, c: { d: undefined, e: 2 } })).toEqual({ a: 1, c: { e: 2 } })
  })
})

describe('collectDataUrls / setAtPath', () => {
  const report = {
    id: 'r1',
    beforeImage: JPG,
    afterImage: 'https://cdn.example/after.jpg',
    confirmations: [{ id: 'c1' }, { id: 'c2', photo: PNG }],
    nested: { deep: [{ x: JPG }] },
  }

  it('finds every inline photo and ignores real URLs', () => {
    const refs = collectDataUrls(report)
    expect(refs.map((r) => r.path.join('.'))).toEqual(['beforeImage', 'confirmations.1.photo', 'nested.deep.0.x'])
  })

  it('replaces a photo without mutating the original', () => {
    const next = setAtPath(report, ['confirmations', 1, 'photo'], 'https://cdn.example/c2.png')
    expect(next.confirmations[1]).toEqual({ id: 'c2', photo: 'https://cdn.example/c2.png' })
    expect(report.confirmations[1]).toEqual({ id: 'c2', photo: PNG })
    expect(next.beforeImage).toBe(JPG)
  })

  it('handles a replace at the root and on an empty array slot', () => {
    expect(setAtPath('old', [], 'new')).toBe('new')
    expect(setAtPath({ list: [] as unknown[] }, ['list', 0], 'a')).toEqual({ list: ['a'] })
  })
})

describe('data URL helpers', () => {
  it('recognises only inline images', () => {
    expect(isDataUrl(JPG)).toBe(true)
    expect(isDataUrl('data:text/html;base64,AAAA')).toBe(false)
    expect(isDataUrl('https://x/y.jpg')).toBe(false)
    expect(isDataUrl(42)).toBe(false)
  })
  it('picks the file extension from the mime type', () => {
    expect(dataUrlExt(JPG)).toBe('jpg')
    expect(dataUrlExt(PNG)).toBe('png')
    expect(dataUrlExt('data:image/webp;base64,CCCC')).toBe('webp')
  })
  it('estimates decoded size', () => {
    expect(dataUrlBytes('data:image/jpeg;base64,AAAA')).toBe(3)
    expect(dataUrlBytes('data:image/jpeg;base64,AA==')).toBe(1)
  })
  it('builds safe storage names', () => {
    expect(storageName(['confirmations', 2, 'photo'])).toBe('confirmations-2-photo')
    expect(storageName(['../evil', 'a b'])).toBe('evil-ab')
  })
})

describe('diffById', () => {
  const a = { id: 'a', n: 1 }
  const b = { id: 'b', n: 1 }
  it('reports new, changed and removed items', () => {
    const synced = new Map([
      ['a', JSON.stringify(a)],
      ['gone', JSON.stringify({ id: 'gone' })],
    ])
    const d = diffById(synced, [a, { ...b }, { id: 'a', n: 2 }].filter((x, i) => i !== 2))
    expect(d.upserts.map((x) => x.id)).toEqual(['b'])
    expect(d.removedIds).toEqual(['gone'])
    const changed = diffById(synced, [{ id: 'a', n: 2 }])
    expect(changed.upserts).toEqual([{ id: 'a', n: 2 }])
  })
  it('skips items the caller excludes (samples never sync)', () => {
    const d = diffById(new Map(), [a, { id: 's', sample: true } as { id: string }], (x) => x.id !== 's')
    expect(d.upserts.map((x) => x.id)).toEqual(['a'])
  })
})

describe('toCloudReport', () => {
  it('drops the reporter e-mail but keeps the name', () => {
    const input = { id: 'r', reporter: { name: 'Asha', email: 'asha@example.com' } }
    const out = toCloudReport(input)
    expect(out.reporter).toEqual({ name: 'Asha', email: '' })
  })
  it('leaves records without a reporter alone', () => {
    const bare = { id: 'x' }
    expect(toCloudReport(bare)).toEqual({ id: 'x' })
  })
})
