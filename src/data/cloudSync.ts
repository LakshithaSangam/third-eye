import { useEffect, useRef, useState } from 'react'
import { app, cloudDataEnabled, db } from '@/lib/firebase'
import { isDemoId } from '@/lib/demoData'
import {
  collectDataUrls,
  dataUrlBytes,
  dataUrlExt,
  diffById,
  setAtPath,
  storageName,
  stripUndefined,
  toCloudReport,
} from '@/lib/cloudSerialize'
import type { EvidenceRecord, Report, TrafficAnalysis } from '@/types'

/**
 * Shared database for signed-in (non-demo) accounts. Switched on with VITE_USE_FIRESTORE=true.
 *
 * The store still owns the in-memory state and every page still calls the same store functions. This hook sits beside it:
 *   - it listens to Firestore and replaces the store's records with what the database holds;
 *   - it watches the store for changes (adds, edits, deletes) and writes them through, uploading photos to Storage first.
 * With the switch off, or for the one-tap demo account, none of this runs and the app behaves exactly as before.
 *
 * Collections (rules in /firestore.rules):
 *   reports/{id}   readable by any signed-in citizen (it is the community feed); written by its owner, plus confirmations
 *   traffic/{id}   private to its owner and officers
 *   evidence/{id}  private to its owner and officers
 */

interface Data {
  reports: Report[]
  traffic: TrafficAnalysis[]
  evidence: EvidenceRecord[]
}

type Col = 'reports' | 'traffic' | 'evidence'
type Doc = { id: string; ownerUid?: string; isSample?: boolean }

const MAX_PHOTO_BYTES = 5 * 1024 * 1024
const REPORT_LIMIT = 500

const syncable = (x: Doc) => !x.isSample && !isDemoId(x.id)

async function uploadPhotos<T>(uid: string, col: Col, id: string, item: T): Promise<T> {
  const refs = collectDataUrls(item)
  if (refs.length === 0) return item
  const { getStorage, ref, uploadString, getDownloadURL } = await import('firebase/storage')
  const storage = getStorage(app!)
  let out = item
  for (const r of refs) {
    if (dataUrlBytes(r.dataUrl) > MAX_PHOTO_BYTES) throw new Error('A photo is larger than 5 MB.')
    const sref = ref(storage, `users/${uid}/${col}/${id}/${storageName(r.path)}.${dataUrlExt(r.dataUrl)}`)
    await uploadString(sref, r.dataUrl, 'data_url')
    out = setAtPath(out, r.path, await getDownloadURL(sref))
  }
  return out
}

export interface CloudSync {
  /** the shared database is in use for this account */
  active: boolean
  /** the first load from the database has finished (or failed) */
  loaded: boolean
}

export function useCloudSync(args: {
  /** Firebase uid of a real account, or null for demo / signed out */
  uid: string | null
  state: Data
  setState: (fn: (s: Data) => Data) => void
  onError?: (title: string, message?: string) => void
}): CloudSync {
  const { uid, state, setState, onError } = args
  const active = cloudDataEnabled && !!uid && !!db
  const [loaded, setLoaded] = useState(false)

  const stateRef = useRef(state)
  stateRef.current = state
  const errRef = useRef(onError)
  errRef.current = onError

  const synced = useRef<Record<Col, Map<string, string>>>({ reports: new Map(), traffic: new Map(), evidence: new Map() })
  const owners = useRef<Record<Col, Map<string, string | undefined>>>({ reports: new Map(), traffic: new Map(), evidence: new Map() })
  const inFlight = useRef<Set<string>>(new Set())
  const running = useRef(false)
  const dirty = useRef(false)
  const warned = useRef(false)

  const fail = (title: string, e: unknown) => {
    const code = (e as { code?: string })?.code ?? ''
    console.error('[cloud]', title, e)
    if (warned.current) return
    warned.current = true
    const hint = code === 'permission-denied' ? 'The database rules have not been deployed for this project yet.' : (e as Error)?.message
    errRef.current?.(title, hint)
  }

  // ---- listen: database -> store ---------------------------------------
  useEffect(() => {
    if (!active) {
      setLoaded(false)
      return
    }
    let off: (() => void)[] = []
    let cancelled = false
    warned.current = false
    for (const c of ['reports', 'traffic', 'evidence'] as Col[]) {
      synced.current[c].clear()
      owners.current[c].clear()
    }
    // never mix another account's (or the demo's) records into this one
    setState(() => ({ reports: [], traffic: [], evidence: [] }))
    setLoaded(false)

    void (async () => {
      const fs = await import('firebase/firestore')
      if (cancelled) return
      const firstDone = new Set<Col>()
      const markLoaded = (c: Col) => {
        firstDone.add(c)
        if (firstDone.size === 3) setLoaded(true)
      }

      const listen = <T extends Doc>(col: Col, q: ReturnType<typeof fs.query>, apply: (items: T[]) => void) =>
        fs.onSnapshot(
          q,
          (snap) => {
            const items = snap.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as T)
            synced.current[col].clear()
            owners.current[col].clear()
            for (const it of items) {
              synced.current[col].set(it.id, JSON.stringify(it))
              owners.current[col].set(it.id, it.ownerUid)
            }
            apply(items)
            markLoaded(col)
          },
          (e) => {
            fail(`Could not load ${col}`, e)
            markLoaded(col)
          },
        )

      // keep a record that is mid-write (the person just edited it) instead of flashing back to the older database copy
      const merge = <T extends Doc>(local: T[], remote: T[]): T[] => {
        const pending = local.filter((l) => inFlight.current.has(l.id))
        if (pending.length === 0) return remote
        const ids = new Set(pending.map((p) => p.id))
        return [...pending, ...remote.filter((r) => !ids.has(r.id))].sort((a, b) =>
          String((b as unknown as { createdAt?: string }).createdAt ?? '').localeCompare(String((a as unknown as { createdAt?: string }).createdAt ?? '')),
        )
      }

      off = [
        listen<Report>('reports', fs.query(fs.collection(db!, 'reports'), fs.orderBy('createdAt', 'desc'), fs.limit(REPORT_LIMIT)), (items) =>
          setState((s) => ({ ...s, reports: merge(s.reports, items) })),
        ),
        listen<TrafficAnalysis>('traffic', fs.query(fs.collection(db!, 'traffic'), fs.where('ownerUid', '==', uid!)), (items) =>
          setState((s) => ({ ...s, traffic: merge(s.traffic, items) })),
        ),
        listen<EvidenceRecord>('evidence', fs.query(fs.collection(db!, 'evidence'), fs.where('ownerUid', '==', uid!)), (items) =>
          setState((s) => ({ ...s, evidence: merge(s.evidence, items) })),
        ),
      ]
    })()

    return () => {
      cancelled = true
      off.forEach((f) => f())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, uid])

  // ---- write: store -> database ----------------------------------------
  useEffect(() => {
    if (!active || !loaded) return
    const t = setTimeout(() => void flush(), 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, active, loaded])

  async function flush() {
    if (running.current) {
      dirty.current = true
      return
    }
    running.current = true
    try {
      const fs = await import('firebase/firestore')
      do {
        dirty.current = false
        const s = stateRef.current
        await pushCollection(fs, 'reports', s.reports as unknown as Doc[])
        await pushCollection(fs, 'traffic', s.traffic as unknown as Doc[])
        await pushCollection(fs, 'evidence', s.evidence as unknown as Doc[])
      } while (dirty.current)
    } catch (e) {
      fail('Could not save to the shared database', e)
    } finally {
      running.current = false
    }
  }

  async function pushCollection(fs: typeof import('firebase/firestore'), col: Col, current: Doc[]) {
    const { upserts, removedIds } = diffById(synced.current[col], current, syncable)
    for (const item of upserts) {
      inFlight.current.add(item.id)
      try {
        let doc: Doc = { ...item, ownerUid: item.ownerUid ?? uid! }
        if (col === 'reports') doc = toCloudReport(doc as unknown as Report) as unknown as Doc
        doc = await uploadPhotos(uid!, col, item.id, doc)
        await fs.setDoc(fs.doc(db!, col, item.id), stripUndefined(doc))
        // remember what we just sent, so this edit is not written a second time while the database echoes it back
        synced.current[col].set(item.id, JSON.stringify(item))
        owners.current[col].set(item.id, doc.ownerUid)
      } catch (e) {
        fail(`Could not save ${item.id}`, e)
      } finally {
        inFlight.current.delete(item.id)
      }
    }
    for (const id of removedIds) {
      // only ever delete what this account owns; the rules enforce the same
      if (owners.current[col].get(id) !== uid) {
        synced.current[col].delete(id)
        continue
      }
      try {
        await fs.deleteDoc(fs.doc(db!, col, id))
      } catch (e) {
        fail(`Could not delete ${id}`, e)
      }
      synced.current[col].delete(id)
      owners.current[col].delete(id)
    }
  }

  return { active, loaded }
}
