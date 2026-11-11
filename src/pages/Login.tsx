import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { motion } from 'framer-motion'
import { ClipboardCheck, Route, ScanEye, ShieldCheck } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/Button'
import { LogoFull, Wordmark } from '@/components/ui/Logo'
import { MapBackdrop } from '@/components/ui/MapBackdrop'

type Mode = 'signin' | 'signup'
interface FormValues {
  name: string
  email: string
  password: string
}

const PILLARS = [
  {
    icon: ScanEye,
    title: 'AI issue detection',
    body: 'Identify and classify potholes, garbage and waterlogging, then score every detection for confidence.',
  },
  {
    icon: ClipboardCheck,
    title: 'Before and after verification',
    body: 'Verify completed repairs with a synchronized comparison, viewed side by side.',
  },
  {
    icon: Route,
    title: 'Traffic violation review',
    body: 'Detect helmet, signal and wrong way violations, each with Automatic Number Plate Recognition (ANPR).',
  },
]

export default function Login() {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, error, mode: authMode } = useAuth()
  const [mode, setMode] = useState<Mode>('signin')
  const [busy, setBusy] = useState<null | 'google' | 'email'>(null)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ defaultValues: { name: '', email: '', password: '' } })

  const onSubmit = async (v: FormValues) => {
    setBusy('email')
    try {
      if (mode === 'signin') await signInWithEmail(v.email, v.password)
      else await signUpWithEmail(v.name, v.email, v.password)
    } catch {
      /* surfaced via `error` */
    } finally {
      setBusy(null)
    }
  }

  const google = async () => {
    setBusy('google')
    try {
      await signInWithGoogle()
    } catch {
      /* surfaced via `error` */
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-navy-900 px-10 py-12 text-white lg:flex lg:flex-col lg:justify-between xl:px-16">
        <MapBackdrop tone="navy" seed={7} />
        <div className="relative">
          <div className="mb-2 inline-block rounded-2xl bg-[#F2EEEB] p-3 shadow-float">
            <LogoFull className="w-36" />
          </div>
        </div>
        <div className="relative max-w-md">
          <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-civic-50/80">
            Civic intelligence platform
          </p>
          <h1 className="mt-3 text-[34px] font-extrabold leading-[1.14] tracking-tight">
            Report the issue.
            <br />
            Review the progress.
            <br />
            Receive the proof.
          </h1>
          <p className="mt-4 text-[14px] leading-relaxed text-white/70">
            Third Eye provides citizens and municipal teams with a shared, transparent record of
            civic issues, from the initial report to a resolution verified by AI.
          </p>
          <div className="mt-8 space-y-4">
            {PILLARS.map((p) => (
              <div key={p.title} className="flex gap-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10">
                  <p.icon className="h-[18px] w-[18px] text-civic-50" strokeWidth={2.2} />
                </span>
                <div>
                  <p className="text-[13.5px] font-bold">{p.title}</p>
                  <p className="text-[12.5px] leading-relaxed text-white/60">{p.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative flex items-center gap-2 text-[12px] text-white/55">
          <ShieldCheck className="h-4 w-4" />
          All records are encrypted, tamperproof, and timestamped at the point of capture.
        </div>
      </div>

      {/* Auth card */}
      <div className="flex items-center justify-center bg-canvas px-5 py-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-sm"
        >
          <div className="mb-6 lg:hidden">
            <Wordmark />
          </div>
          <h2 className="text-[22px] font-extrabold tracking-tight text-ink">
            {mode === 'signin' ? 'Sign in to Third Eye' : 'Create your account'}
          </h2>
          <p className="mt-1 text-[13px] text-ink-soft">
            {mode === 'signin'
              ? 'Access your dashboard, reports and evidence.'
              : 'Start reporting civic issues in your ward.'}
          </p>

          <Button
            variant="secondary"
            block
            className="mt-6"
            loading={busy === 'google'}
            onClick={google}
          >
            <GoogleGlyph /> Continue with Google
          </Button>

          <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
            <span className="h-px flex-1 bg-line" /> or {mode === 'signin' ? 'sign in' : 'sign up'} with email{' '}
            <span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="label" htmlFor="name">Full name</label>
                <input id="name" className="field" placeholder="Your full name" {...register('name', { required: true })} />
                {errors.name && <p className="mt-1 text-[11.5px] text-danger">Name is required.</p>}
              </div>
            )}
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                className="field"
                placeholder="you@example.com"
                {...register('email', { required: true, pattern: /[^@\s]+@[^@\s]+\.[^@\s]+/ })}
              />
              {errors.email && <p className="mt-1 text-[11.5px] text-danger">Enter a valid email address.</p>}
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                className="field"
                placeholder="••••••••"
                {...register('password', { required: true, minLength: 6 })}
              />
              {errors.password && (
                <p className="mt-1 text-[11.5px] text-danger">At least 6 characters.</p>
              )}
            </div>

            {error && (
              <div className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[12px] font-medium text-danger-ink">
                {error}
              </div>
            )}

            <Button type="submit" block loading={busy === 'email'}>
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <p className="mt-5 text-center text-[12.5px] text-ink-soft">
            {mode === 'signin' ? "Don't have an account?" : 'Already registered?'}{' '}
            <button
              onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
              className="font-semibold text-civic hover:underline"
            >
              {mode === 'signin' ? 'Create one' : 'Sign in'}
            </button>
          </p>

          {authMode === 'demo' && (
            <p className="mt-5 rounded-lg bg-navy-50 px-3 py-2.5 text-[11.5px] leading-relaxed text-navy">
              <strong>Demo mode.</strong> No Firebase keys were detected, so any email and a password
              of at least 6 characters will sign you in, and data is stored locally in this browser.
              Add credentials to <code className="font-mono">.env</code> to enable real Firebase
              sign in.
            </p>
          )}
        </motion.div>
      </div>
    </div>
  )
}

function GoogleGlyph() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.2 17.7 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9.1h12.4c-.5 2.9-2.1 5.3-4.6 7l7.1 5.5c4.2-3.9 6.6-9.6 6.6-16.4Z" />
      <path fill="#FBBC05" d="M10.5 28.3c-.5-1.4-.7-2.9-.7-4.3s.3-2.9.7-4.3l-7.9-6.1C1 16.7 0 20.2 0 24s1 7.3 2.6 10.4l7.9-6.1Z" />
      <path fill="#34A853" d="M24 48c6.2 0 11.5-2 15.3-5.5l-7.1-5.5c-2 1.3-4.6 2.1-8.2 2.1-6.3 0-11.6-3.7-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48Z" />
    </svg>
  )
}
