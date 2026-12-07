import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  BadgeCheck,
  Camera,
  Check,
  MapPin,
  ShieldQuestion,
  Sparkles,
  TriangleAlert,
  Users,
  X,
} from 'lucide-react'
import type { ConfirmVerdict, Report } from '@/types'
import { COMMUNITY_THRESHOLD, useStore } from '@/data/store'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { recheckDefect, RECHECK_STAGES } from '@/lib/ai'
import { civicScene } from '@/lib/placeholders'
import { fmtRelative, seededRandom } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { useDemoTools } from '@/lib/useDemoTools'
import { Card, CardHeader } from './Card'
import { Button } from './Button'
import { ProgressBar } from './ProgressBar'
import { FileDropzone } from './FileDropzone'
import { AnalyzingOverlay } from './AnalyzingOverlay'

const NEIGHBOURS = ['A. Nair', 'R. Sharma', 'M. Iqbal', 'S. Rao', 'P. Menon', 'K. Das', 'J. Thomas', 'L. Fernandes']

const metres = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${v} m`)

function score(report: Report): { value: number; people: number } {
  const confs = report.confirmations ?? []
  const lastDoubt = confs
    .filter((c) => c.verdict === 'still_there')
    .reduce((mx, c) => (c.at > mx ? c.at : mx), '')
  const byPerson = new Map<string, number>()
  for (const c of confs) {
    if (c.verdict !== 'fixed' || c.at <= lastDoubt) continue
    byPerson.set(c.by, Math.max(byPerson.get(c.by) ?? 0, c.aiCheck && !c.aiCheck.stillPresent ? 2 : 1))
  }
  return { value: [...byPerson.values()].reduce((a, b) => a + b, 0), people: byPerson.size }
}

/** 0–100 confidence the community has correctly established the current state. */
export function communityConfidence(report: Report): number {
  const confs = report.confirmations ?? []
  if (confs.length === 0) return 0
  const people = new Set(confs.map((c) => c.by)).size
  const aiClear = confs.filter((c) => c.aiCheck && c.aiCheck.outcome === 'resolved').length
  const near = confs.filter((c) => c.distanceM <= 150).length
  const doubt = confs.filter((c) => c.verdict === 'still_there').length
  const raw = 46 + people * 11 + aiClear * 7 + near * 2 - doubt * 14
  return Math.max(0, Math.min(99, Math.round(raw)))
}

export function CommunityVerification({
  report,
  autoVerify = false,
}: {
  report: Report
  autoVerify?: boolean
}) {
  const demoTools = useDemoTools()
  const { addConfirmation } = useStore()
  const toast = useToast()
  const { user } = useAuth()
  const me = user?.name ?? 'You'

  const confs = report.confirmations ?? []
  const { value, people } = score(report)
  const resolved = report.status === 'resolved' && report.resolvedVia === 'community'
  const iConfirmed = confs.some((c) => c.by === me)

  const myDistance = useMemo(
    () => Math.round(45 + seededRandom(`${report.id}:dist`)() * 360),
    [report.id],
  )

  const [verdict, setVerdict] = useState<ConfirmVerdict>('fixed')
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [stageIdx, setStageIdx] = useState(-1)
  const [busy, setBusy] = useState(false)

  const formRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (autoVerify) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [autoVerify])

  const confidence = communityConfidence(report)

  const submit = async () => {
    setBusy(true)
    let ai: NonNullable<Report['confirmations']>[number]['aiCheck'] | undefined
    if (photo) {
      setChecking(true)
      setStageIdx(0)
      const hrs = Math.max(
        1,
        Math.round((Date.now() - new Date(report.createdAt).getTime()) / 3_600_000),
      )
      const r = await recheckDefect({
        seed: `${report.id}:${Date.now()}`,
        category: report.category,
        reporterVerdict: verdict,
        hoursSinceReport: hrs,
        onStage: (i) => setStageIdx(i),
      })
      ai = {
        outcome: r.outcome,
        stillPresent: r.stillPresent,
        confidence: r.confidence,
        gpsDeltaM: r.gpsDeltaM,
        summary: r.summary,
      }
      setStageIdx(RECHECK_STAGES.length)
      await new Promise((res) => setTimeout(res, 300))
      setChecking(false)
    }
    addConfirmation(report.id, {
      verdict,
      by: me,
      distanceM: myDistance,
      note: note.trim() || undefined,
      photo: photo ?? undefined,
      aiCheck: ai,
    })
    setBusy(false)
    setNote('')
    setPhoto(null)
    setVerdict('fixed')
    toast.success(
      verdict === 'fixed' ? 'Confirmation added' : 'Marked as still there',
      ai ? ai.summary : 'Thanks for checking in on your neighbourhood.',
    )
  }

  const simulateNeighbours = () => {
    const rng = seededRandom(`${report.id}:sim:${confs.length}`)
    const pool = NEIGHBOURS.filter((n) => n !== me && !confs.some((c) => c.by === n))
    const n = Math.min(pool.length, 1 + Math.floor(rng() * 2))
    for (let i = 0; i < n; i++)
      addConfirmation(report.id, {
        verdict: 'fixed',
        by: pool[i],
        distanceM: Math.round(60 + rng() * 300),
      })
    toast.info('Nearby confirmations added', `${n} more citizen${n > 1 ? 's' : ''} checked this spot`)
  }

  const pct = Math.min(100, (value / COMMUNITY_THRESHOLD) * 100)

  return (
    <Card>
      <CardHeader
        title="Community verification"
        icon={<Users className="h-[18px] w-[18px]" />}
        subtitle="Nearby citizens confirm whether this has been fixed. No return trip or matched photo needed."
      />
      <div className="space-y-4 p-5">
        {confs.length > 0 && (
          <div className="flex items-center justify-between rounded-xl border border-civic/20 bg-civic-50 px-3.5 py-2.5">
            <div>
              <p className="text-[11.5px] text-civic-600 font-medium">
                Community confidence
              </p>
              <p className="font-mono text-[22px] font-bold tabular-nums leading-none text-civic-600">
                {confidence}%
              </p>
            </div>
            <p className="text-right text-[11px] text-ink-soft">
              verified by
              <br />
              <span className="font-semibold text-ink">
                {people} nearby citizen{people === 1 ? '' : 's'}
              </span>
            </p>
          </div>
        )}

        {resolved ? (
          <div className="flex items-start gap-3 rounded-xl border border-emerald/30 bg-emerald-soft p-4">
            <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald" />
            <div>
              <p className="text-[13.5px] font-bold text-emerald-ink">Confirmed resolved by the community</p>
              <p className="mt-0.5 text-[12px] text-ink-soft">
                {people} citizen{people > 1 ? 's' : ''} near the location independently reported this fixed.
              </p>
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[12px]">
              <span className="font-semibold text-ink">
                {value} of {COMMUNITY_THRESHOLD} confirmations
              </span>
              <span className="text-ink-faint">
                {COMMUNITY_THRESHOLD - value > 0
                  ? `${COMMUNITY_THRESHOLD - value} more to close the case`
                  : 'Threshold reached'}
              </span>
            </div>
            <ProgressBar value={pct} tone={pct >= 100 ? 'emerald' : 'civic'} />
            <p className="mt-1.5 text-[11px] text-ink-faint">
              An AI-checked photo counts as two. A “still there” report reopens a closed case.
            </p>
          </div>
        )}

        {/* confirmations so far */}
        {confs.length > 0 && (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {[...confs].reverse().map((c) => {
              const fixed = c.verdict === 'fixed'
              return (
                <li key={c.id} className="flex gap-3 bg-paper p-3">
                  <span
                    className={cn(
                      'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                      fixed ? 'bg-emerald-soft text-emerald' : 'bg-amber-soft text-amber-ink',
                    )}
                  >
                    {fixed ? <Check className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] text-ink">
                      <span className="font-semibold">{c.by}</span>{' '}
                      {fixed ? 'reported this fixed' : 'reported it is still there'}
                    </p>
                    <p className="text-[11px] text-ink-faint">
                      {metres(c.distanceM)} away · {fmtRelative(c.at)}
                    </p>
                    {c.note && <p className="mt-1 text-[11.5px] italic text-ink-soft">“{c.note}”</p>}
                    {c.aiCheck && (
                      <p
                        className={cn(
                          'mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium',
                          c.aiCheck.outcome === 'resolved'
                            ? 'bg-emerald-soft text-emerald-ink'
                            : c.aiCheck.outcome === 'still_present'
                              ? 'bg-amber-soft text-amber-ink'
                              : 'bg-navy-50 text-navy',
                        )}
                      >
                        <Sparkles className="h-3 w-3" />
                        AI recheck:{' '}
                        {c.aiCheck.outcome === 'resolved'
                          ? 'resolved'
                          : c.aiCheck.outcome === 'still_present'
                            ? 'still present'
                            : 'needs manual review'}{' '}
                        · {c.aiCheck.confidence}% · GPS {c.aiCheck.gpsDeltaM} m
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {/* add your confirmation */}
        <div
          ref={formRef}
          className={cn(
            'rounded-xl border bg-canvas p-4 transition-colors',
            autoVerify ? 'border-civic ring-2 ring-civic/15' : 'border-line',
          )}
        >
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
            <MapPin className="h-3.5 w-3.5 text-civic" />
            You are about {metres(myDistance)} from this location
          </p>
          {iConfirmed && (
            <p className="mt-1 text-[11px] text-ink-faint">You have already checked in. Add a photo or update below.</p>
          )}

          <div className="mt-3 inline-flex rounded-lg border border-line bg-paper p-0.5">
            {(['fixed', 'still_there'] as ConfirmVerdict[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVerdict(v)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-[12px] font-semibold transition',
                  verdict === v
                    ? v === 'fixed'
                      ? 'bg-emerald text-white'
                      : 'bg-amber text-[#3a2a05]'
                    : 'text-ink-soft hover:text-navy',
                )}
              >
                {v === 'fixed' ? "It's fixed" : 'Still there'}
              </button>
            ))}
          </div>

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note (optional)"
            className="field mt-3"
          />

          <div className="relative mt-3">
            {photo ? (
              <div className="relative overflow-hidden rounded-xl border border-line">
                <img src={photo} alt="Follow-up" className="aspect-[3/2] w-full object-cover" />
                <button
                  onClick={() => setPhoto(null)}
                  className="absolute right-2 top-2 rounded-lg bg-navy-900/70 p-1.5 text-white hover:bg-danger"
                  aria-label="Remove photo"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <FileDropzone
                  label="Add a photo (optional)"
                  hint="Any angle is fine. This is not a matched before and after."
                  onImage={(d) => setPhoto(d)}
                />
                <button
                  type="button"
                  onClick={() =>
                    setPhoto(
                      civicScene({
                        seed: `${report.id}:after`,
                        category: report.category,
                        condition: verdict === 'fixed' ? 'resolved' : 'issue',
                      }),
                    )
                  }
                  className="mx-auto flex items-center gap-1.5 text-[12px] font-semibold text-civic hover:underline"
                >
                  <Camera className="h-3.5 w-3.5" /> Use a sample photo
                </button>
              </div>
            )}
            <AnalyzingOverlay
              active={checking}
              title="Checking the follow-up photo"
              model="ThirdEye Vision 2.4 · single-frame recheck"
              stages={RECHECK_STAGES.map((s) => s.label)}
              currentIndex={stageIdx}
            />
          </div>

          <Button block className="mt-3" onClick={submit} loading={busy}>
            {verdict === 'fixed' ? 'Confirm this looks fixed' : 'Report it is still there'}
          </Button>
        </div>

        {demoTools && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-navy-50 px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-[11px] text-navy">
            <ShieldQuestion className="h-3.5 w-3.5" />
            Demo aid: stand in for other citizens passing the spot
          </p>
          <button
            onClick={simulateNeighbours}
            disabled={resolved}
            className="shrink-0 rounded-lg border border-navy/20 bg-paper px-2.5 py-1 text-[11.5px] font-semibold text-navy transition hover:border-navy disabled:opacity-40"
          >
            Simulate nearby confirmations
          </button>
        </div>
        )}
      </div>
    </Card>
  )
}

export function CommunityBadge({ report }: { report: Report }) {
  const { value } = score(report)
  if (report.status === 'resolved' || value === 0) return null
  return (
    <motion.span
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="inline-flex items-center gap-1 rounded-pill bg-civic-50 px-2 py-0.5 text-[11px] font-semibold text-civic-600"
    >
      <Users className="h-3 w-3" />
      {value}/{COMMUNITY_THRESHOLD} confirmed
    </motion.span>
  )
}
