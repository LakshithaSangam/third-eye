import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  BadgeCheck,
  Check,
  IdCard,
  Lock,
  LogOut,
  Mail,
  ScanFace,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { IdCheckMode } from '@/lib/idCheck'
import { useAuth } from '@/context/AuthContext'
import { useKyc, ID_STAGES, type IdCheck } from '@/context/KycContext'
import { useToast } from '@/context/ToastContext'
import type { IdType } from '@/types'
import { ID_META } from '@/lib/catalog'
import { cn } from '@/lib/utils'
import { Wordmark } from '@/components/ui/Logo'
import { Button } from '@/components/ui/Button'
import { MapBackdrop } from '@/components/ui/MapBackdrop'
import { FileDropzone } from '@/components/ui/FileDropzone'
import { AnalyzingOverlay } from '@/components/ui/AnalyzingOverlay'

export default function VerifyIdentity() {
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const { user, signOut } = useAuth()
  const kyc = useKyc()
  const toast = useToast()

  const [step, setStep] = useState<1 | 2>(kyc.contactVerified ? 2 : 1)

  return (
    <div className="relative min-h-screen bg-navy-900 px-4 py-10 text-white">
      <MapBackdrop tone="navy" seed={4} />
      <div className="relative mx-auto flex w-full max-w-lg flex-col">
        <div className="flex items-center justify-between">
          <Wordmark onDark />
          <button
            onClick={() => void signOut()}
            className="flex items-center gap-1.5 text-[12px] font-semibold text-white/60 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>

        <div className="mt-8">
          <p className="text-[12px] font-semibold text-civic-50/80">
            {from ? 'Verify once to file reports' : 'One person · one account'}
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Verify your identity
          </h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-white/70">
            Third Eye links one verified person to one account so municipal teams can trust every
            report. This takes about a minute.
          </p>
        </div>

        <Stepper step={step} contactDone={kyc.contactVerified} idDone={kyc.state.idVerified} />

        <div className="mt-5 rounded-card border border-white/10 bg-paper p-5 text-ink shadow-float">
          {step === 1 ? (
            <EmailStep onDone={() => setStep(2)} />
          ) : (
            <IdStep
              onDone={() => {
                toast.success('Identity verified', 'Welcome to Third Eye.')
                navigate(from ?? '/home', { replace: true })
              }}
            />
          )}
        </div>

        <p className="mt-4 flex items-start gap-2 text-[11.5px] leading-relaxed text-white/55">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          We keep only a hashed reference to your ID, never the number itself. Your e-mail is
          verified by Firebase Authentication.
        </p>
        {user && (
          <p className="mt-2 text-center text-[11px] text-white/40">
            Signed in as {user.email || user.name}
          </p>
        )}

        {import.meta.env.DEV && (
          <button
            onClick={() => {
              kyc.devVerify()
              navigate('/', { replace: true })
            }}
            className="mt-4 w-full rounded-lg border border-dashed border-white/25 py-2 text-center text-[11px] font-semibold text-white/45 transition hover:border-white/50 hover:text-white/80"
          >
            Skip verification · development only
          </button>
        )}
      </div>

      {/* invisible reCAPTCHA mount point, used only if phone verification is switched on later */}
      <div id="recaptcha-container" />
    </div>
  )
}

function Stepper({
  step,
  contactDone,
  idDone,
}: {
  step: 1 | 2
  contactDone: boolean
  idDone: boolean
}) {
  const items = [
    { n: 1, label: 'E-mail', icon: Mail, done: contactDone },
    { n: 2, label: 'Government ID', icon: IdCard, done: idDone },
  ]
  return (
    <div className="mt-6 flex items-center gap-3">
      {items.map((it, i) => (
        <div key={it.n} className="flex flex-1 items-center gap-3">
          <div
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-[12px] font-bold',
              it.done
                ? 'border-emerald bg-emerald text-white'
                : step === it.n
                  ? 'border-white bg-white/10 text-white'
                  : 'border-white/25 text-white/40',
            )}
          >
            {it.done ? <Check className="h-4 w-4" strokeWidth={3} /> : it.n}
          </div>
          <span
            className={cn(
              'text-[12.5px] font-semibold',
              step === it.n || it.done ? 'text-white' : 'text-white/40',
            )}
          >
            {it.label}
          </span>
          {i === 0 && <div className="h-px flex-1 bg-white/15" />}
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Step 1: verify the e-mail address (free, no SMS)                    */
/* ------------------------------------------------------------------ */

function EmailStep({ onDone }: { onDone: () => void }) {
  const { user, sendVerificationEmail, refreshEmailVerified } = useAuth()
  const kyc = useKyc()
  const demo = kyc.mode === 'simulated'
  const done = kyc.contactVerified
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [err, setErr] = useState<string | null>(null)

  // after the link is sent, look for the click: every few seconds, and the moment the person comes back to this tab
  useEffect(() => {
    if (!sent || done || demo) return
    const check = () => void refreshEmailVerified()
    const t = window.setInterval(check, 4000)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [sent, done, demo, refreshEmailVerified])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(t)
  }, [cooldown])

  if (done) {
    return (
      <div>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-soft text-emerald">
            <BadgeCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-ink">E-mail verified</p>
            <p className="truncate text-[12.5px] text-ink-soft">{user?.email || kyc.state.phoneNumber}</p>
          </div>
        </div>
        <Button className="mt-5" block onClick={onDone}>
          Continue to ID verification
        </Button>
      </div>
    )
  }

  const send = async () => {
    setBusy(true)
    setErr(null)
    try {
      await sendVerificationEmail()
      setSent(true)
      setCooldown(30)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const checkNow = async () => {
    setBusy(true)
    setErr(null)
    const ok = await refreshEmailVerified()
    setBusy(false)
    if (!ok) setErr('Not verified yet. Open the link in the e-mail, then come back here.')
  }

  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-50 text-navy">
          <Mail className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-bold text-ink">Verify your e-mail</p>
          <p className="truncate text-[12.5px] text-ink-soft">
            {sent ? `We sent a link to ${user?.email}.` : 'We send a link to confirm this address is yours.'}
          </p>
        </div>
      </div>

      <div className="mt-4">
        {demo ? (
          <>
            <p className="mb-3 rounded-lg bg-amber-soft px-3 py-2 text-[11.5px] font-medium leading-relaxed text-amber-ink">
              Demo mode. No e-mail is sent. Use the button to continue.
            </p>
            <Button block onClick={kyc.confirmEmailSimulated}>
              Mark e-mail as verified (demo)
            </Button>
          </>
        ) : !sent ? (
          <>
            <p className="rounded-lg bg-navy-50 px-3 py-2 text-[12.5px] font-semibold text-ink">{user?.email}</p>
            {err && <p className="mt-1.5 text-[12px] font-medium text-danger">{err}</p>}
            <Button className="mt-4" block arrow loading={busy} onClick={send}>
              Send verification link
            </Button>
          </>
        ) : (
          <>
            <p className="text-[12.5px] leading-relaxed text-ink-soft">
              Open the e-mail and tap the link. It can take a minute, and it may be in spam. This page moves on by itself once the link is opened.
            </p>
            {err && <p className="mt-1.5 text-[12px] font-medium text-danger">{err}</p>}
            <Button className="mt-4" block loading={busy} onClick={checkNow}>
              I have verified it
            </Button>
            <button
              onClick={send}
              disabled={cooldown > 0 || busy}
              className="mt-3 w-full text-center text-[12px] font-semibold text-ink-soft hover:text-navy disabled:opacity-50"
            >
              {cooldown > 0 ? `Send the link again in ${cooldown}s` : 'Send the link again'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Step 2 — government ID + selfie (simulated verification)           */
/* ------------------------------------------------------------------ */

/** a labelled placeholder image so the demo can skip real uploads */
const demoImage = (label: string, bg: string) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">` +
      `<rect width="400" height="300" fill="${bg}"/>` +
      `<text x="200" y="150" font-family="monospace" font-size="20" fill="#ffffff" ` +
      `text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`,
  )

function IdStep({ onDone }: { onDone: () => void }) {
  const kyc = useKyc()
  const [type, setType] = useState<IdType>('aadhaar')
  const [number, setNumber] = useState('')
  const [doc, setDoc] = useState<string | null>(null)
  const [selfie, setSelfie] = useState<string | null>(null)
  const [phase, setPhase] = useState<'form' | 'checking' | 'done'>('form')
  const [stageIdx, setStageIdx] = useState(-1)
  const [checks, setChecks] = useState<IdCheck[]>([])
  const [score, setScore] = useState(0)
  const [mode, setMode] = useState<IdCheckMode>('ai')
  const [model, setModel] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const meta = ID_META[type]
  // Demo build: accept any ID number so anyone can walk the flow end to end.
  // The format hint still shows, but a mismatch no longer blocks verification.
  const numberValid = useMemo(() => number.trim().length >= 4, [number])
  const canSubmit = numberValid && !!doc && !!selfie

  // one tap to fill a sample number, ID photo and selfie, like the 123456 OTP
  const fillDemo = () => {
    setType('aadhaar')
    setNumber('1234 5678 9012')
    setDoc(demoImage('SAMPLE ID DOCUMENT', '#162A5E'))
    setSelfie(demoImage('SAMPLE SELFIE', '#3B6FE0'))
    setFormError(null)
  }

  const run = async () => {
    if (!canSubmit || !doc || !selfie) {
      setFormError('Add your ID number, a photo of the document, and a selfie.')
      return
    }
    setFormError(null)
    setChecks([])
    setPhase('checking')
    setStageIdx(0)
    const res = await kyc.submitId({
      type,
      number,
      docImage: doc,
      selfie,
      onStage: (i) => setStageIdx(i),
    })
    setStageIdx(ID_STAGES.length)
    setChecks(res.checks)
    setScore(res.score)
    setMode(res.mode)
    setModel(res.model ?? null)
    await new Promise((r) => setTimeout(r, 400))
    if (!res.ok) {
      // the AI looked and something is wrong (or it could not finish): stay on the form so it can be fixed
      setFormError(res.problem ?? 'The photos could not be accepted. Replace them and try again.')
      setPhase('form')
      setStageIdx(-1)
      return
    }
    setPhase('done')
  }

  if (phase === 'done') {
    return (
      <div>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-soft text-emerald">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[14px] font-bold text-ink">
              {mode === 'ai' ? 'AI screening passed' : 'Demo verification complete'}
            </p>
            <p className="text-[12.5px] text-ink-soft">
              {mode === 'ai'
                ? `${ID_META[type].label} · ${score}% of checks passed${model ? ` · ${model}` : ''}`
                : mode === 'sample'
                  ? `${ID_META[type].label} · sample pictures, not read by AI`
                  : `${ID_META[type].label} · photos not read, AI is off here`}
            </p>
          </div>
        </div>
        <ChecksList checks={checks} />
        <p className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-[11.5px] leading-relaxed text-amber-ink">
          This is a screening step. It does not check a government registry, so it does not prove who
          you are.
        </p>
        <Button
          className="mt-5"
          block
          onClick={() => {
            kyc.commitId(type, number)
            onDone()
          }}
        >
          Enter Third Eye
        </Button>
      </div>
    )
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-50 text-navy">
          <IdCard className="h-5 w-5" />
        </span>
        <div>
          <p className="text-[14px] font-bold text-ink">Government ID and selfie</p>
          <p className="text-[12.5px] text-ink-soft">
            An AI model reads both photos. Nothing is checked against a government registry.
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-amber-soft px-3 py-2">
        <p className="text-[11.5px] font-medium leading-relaxed text-amber-ink">
          Prototype. For a demo, use a sample or dummy ID rather than a real one, or tap to fill a
          sample.
        </p>
        <Button variant="secondary" size="sm" onClick={fillDemo} className="shrink-0">
          Fill demo ID
        </Button>
      </div>

      <div className="mt-4 space-y-4">
        <div>
          <span className="label">ID type</span>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(ID_META) as IdType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={cn(
                  'rounded-xl border px-3 py-2 text-left text-[12.5px] font-semibold transition',
                  type === t
                    ? 'border-navy bg-navy-50 text-navy'
                    : 'border-line text-ink-soft hover:border-civic',
                )}
              >
                {ID_META[t].label}
                <span className="mt-0.5 block text-[10.5px] font-normal text-ink-faint">
                  {ID_META[t].hint}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="idnum">
            {meta.label} number
          </label>
          <input
            id="idnum"
            className="field font-mono tracking-wide"
            placeholder={meta.placeholder}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
          {number && !numberValid ? (
            <p className="mt-1 text-[11.5px] text-danger">Enter at least 4 characters.</p>
          ) : (
            <p className="mt-1 text-[11.5px] text-ink-faint">
              The AI compares the last four characters with the number printed on the card.
            </p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className="label">Photo of the ID</span>
            {doc ? (
              <Thumb src={doc} onClear={() => setDoc(null)} label="ID document" />
            ) : (
              <FileDropzone
                label="Upload your ID"
                hint="Front side, all corners visible"
                allowCamera
                onImage={(d) => setDoc(d)}
              />
            )}
          </div>
          <div>
            <span className="label">Selfie</span>
            {selfie ? (
              <Thumb src={selfie} onClear={() => setSelfie(null)} label="Selfie" />
            ) : (
              <FileDropzone
                label="Take a selfie"
                hint="Face the camera in good light"
                allowCamera
                onImage={(d) => setSelfie(d)}
              />
            )}
          </div>
        </div>

        {formError && <p className="text-[12px] font-medium text-danger">{formError}</p>}
        {formError && checks.length > 0 && <ChecksList checks={checks} />}

        <div className="flex items-center gap-2 rounded-xl bg-navy-50 p-3">
          <ScanFace className="h-4 w-4 shrink-0 text-navy" />
          <p className="text-[11.5px] leading-relaxed text-navy">
            The photos are sent to an AI model to be read and are not stored by Third Eye. In
            production this would call DigiLocker or Aadhaar eKYC, storing only a hashed reference.
          </p>
        </div>

        <Button block loading={phase === 'checking'} disabled={!canSubmit} onClick={run}>
          {phase === 'checking' ? 'Verifying…' : 'Verify identity'}
        </Button>
      </div>

      <AnalyzingOverlay
        active={phase === 'checking'}
        title="Verifying your identity"
        model="ThirdEye KYC 1.0 · document and face match"
        stages={ID_STAGES}
        currentIndex={stageIdx}
      />
    </div>
  )
}

function ChecksList({ checks }: { checks: IdCheck[] }) {
  return (
    <ul className="mt-4 space-y-2">
      {checks.map((c) => (
        <li key={c.label} className="flex gap-2.5">
          {c.state === 'fail' ? (
            <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" strokeWidth={3} />
          ) : (
            <Check
              className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', c.state === 'pass' ? 'text-emerald' : 'text-amber')}
              strokeWidth={3}
            />
          )}
          <div>
            <p className="text-[12px] font-semibold text-ink">{c.label}</p>
            <p className="text-[11.5px] leading-relaxed text-ink-soft">{c.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function Thumb({ src, onClear, label }: { src: string; onClear: () => void; label: string }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-line">
      <img src={src} alt={label} className="aspect-[4/3] w-full object-cover" />
      <button
        onClick={onClear}
        className="absolute right-2 top-2 rounded-md bg-navy-900/70 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white hover:bg-navy-900"
      >
        Replace
      </button>
      <span className="absolute bottom-0 left-0 flex items-center gap-1 bg-emerald px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
        <Check className="h-3 w-3" strokeWidth={3} /> {label}
      </span>
    </div>
  )
}
