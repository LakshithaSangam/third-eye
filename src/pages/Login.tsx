import { Component, forwardRef, lazy, Suspense, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from 'framer-motion'
import { Eye, EyeOff, UserRound } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/Button'
import { EyeMark } from '@/components/ui/EyeMark'
import { useIntroDone } from '@/components/ui/SplashScreen'
import { cn } from '@/lib/utils'

// three.js and the scene are a separate chunk: the form is usable the moment the page loads, the sculpture arrives after
const loadScene = () => import('@/components/ui/eye3d/EyeScene')
const EyeScene = lazy(loadScene)

type Mode = 'signin' | 'signup'
interface FormValues {
  name: string
  email: string
  password: string
}

const FORM_COPY: Record<Mode, { title: string; body: string; submit: string; swap: string; swapAction: string }> = {
  signin: {
    title: 'Welcome back.',
    body: 'Sign in to report, track and verify civic issues.',
    submit: 'Sign in',
    swap: "Don't have an account?",
    swapAction: 'Create one',
  },
  signup: {
    title: 'Join Third Eye.',
    body: 'Be part of building a more transparent and accountable city.',
    submit: 'Create account',
    swap: 'Already registered?',
    swapAction: 'Sign in',
  },
}

const PANEL_COPY: Record<Mode, { line: string; accent: string; body: string }> = {
  signin: { line: 'See the city.', accent: 'Make it better.', body: 'Report issues, track progress and help build a more accountable city.' },
  signup: { line: 'Every report', accent: 'counts.', body: 'A photo, a place and a time, checked for authenticity, so what is real gets fixed.' },
}

const EASE = [0.16, 1, 0.3, 1] as const
/** the panel's glide: slow out of the blocks, fast through the middle, soft landing */
const GLIDE = [0.76, 0, 0.24, 1] as const
const GLIDE_S = 0.86
/** how far the panel travels, as a share of its own width: (1 - 0.46) / 0.46 */
const TRAVEL = '117.39%'

function useMedia(query: string) {
  const [match, setMatch] = useState(() => (typeof window === 'undefined' ? false : window.matchMedia(query).matches))
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setMatch(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return match
}

/** if WebGL or the scene fails for any reason the panel keeps the static vector mark and the form carries on untouched */
class SceneBoundary extends Component<{ onError(): void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onError()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/**
 * Sign in / create account. One physical composition: a coloured panel carrying the 3D Third Eye sculpture glides across
 * the card to swap sides with the form. All authentication (Firebase, Google, demo, e-mail) is unchanged.
 */
export default function Login() {
  const { signInWithGoogle, signInDemo, signInWithEmail, signUpWithEmail, error, mode: authMode } = useAuth()
  const reduce = !!useReducedMotion()
  const wide = useMedia('(min-width: 768px)')
  const [mode, setMode] = useState<Mode>('signin') // where the panel is, and what the sculpture does
  const [content, setContent] = useState<Mode>('signin') // which words and fields the form is showing
  const [side, setSide] = useState<Mode>('signin') // which half of the card the form sits in
  const [swapping, setSwapping] = useState(false)
  const swapRef = useRef(false)
  const alive = useRef(true)
  const formCtl = useAnimationControls()
  const [busy, setBusy] = useState<null | 'google' | 'email' | 'demo'>(null)
  const [show, setShow] = useState(false)
  const {
    register,
    handleSubmit,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({ defaultValues: { name: '', email: '', password: '' } })
  const copy = FORM_COPY[content]

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  /**
   * Switch modes as one continuous movement. The panel starts gliding immediately; the form fades out while the panel
   * is still on its side, changes sides and words while it is invisible (the panel is opaque and in front by then),
   * and fades back in as the panel uncovers its new half.
   */
  const swap = async () => {
    if (swapRef.current) return
    swapRef.current = true
    setSwapping(true)
    const next: Mode = mode === 'signin' ? 'signup' : 'signin'
    setMode(next)
    clearErrors()
    if (reduce) {
      setContent(next)
      setSide(next)
      swapRef.current = false
      setSwapping(false)
      return
    }
    const into = next === 'signup' ? 1 : -1 // the side the new form content comes in from
    await formCtl.start({ opacity: 0, x: into * -14, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } })
    if (!alive.current) return
    setContent(next)
    setSide(next)
    formCtl.set({ opacity: 0, x: into * 26 })
    await new Promise((r) => setTimeout(r, 160))
    if (!alive.current) return
    await formCtl.start({ opacity: 1, x: 0, transition: { duration: 0.5, ease: EASE } })
    swapRef.current = false
    if (alive.current) setSwapping(false)
  }

  const onSubmit = async (v: FormValues) => {
    setBusy('email')
    try {
      if (content === 'signin') await signInWithEmail(v.email, v.password)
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

  const demo = async () => {
    setBusy('demo')
    try {
      await signInDemo()
    } finally {
      setBusy(null)
    }
  }

  // while an e-mail or demo sign-in is running the other actions wait; a Google popup never locks the page (the person may close it)
  const anyBusy = busy === 'email' || busy === 'demo'
  const fade = reduce ? { duration: 0 } : { duration: 0.22, ease: 'easeOut' as const }

  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-x-hidden px-3 py-4 sm:px-6 sm:py-6">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(60% 55% at 50% 42%, rgb(var(--c-civic) / 0.07), transparent 72%)' }}
      />

      <motion.div
        initial={reduce ? false : { opacity: 0, y: 26, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.95, ease: EASE }}
        className="relative w-full max-w-[1080px] overflow-hidden rounded-[26px] border border-line bg-paper p-2.5 shadow-float md:h-[clamp(540px,calc(100dvh-48px),716px)]"
      >
        <div className="relative flex flex-col md:h-full md:block">
          {/* ----- the form half ----- */}
          <motion.div
            animate={formCtl}
            className={cn(
              'auth-col order-2 flex flex-col px-3 py-8 [scrollbar-width:none] sm:px-8 md:absolute md:inset-y-0 md:w-[54%] md:overflow-y-auto md:px-[clamp(28px,4.4vw,60px)] md:py-[var(--a-top)] [&::-webkit-scrollbar]:hidden',
              side === 'signin' ? 'md:right-0' : 'md:left-0',
            )}
            style={{ pointerEvents: swapping ? 'none' : undefined }}
          >
            <div className="mx-auto my-auto w-full max-w-[400px] md:mx-0 md:max-w-none">
              <header className="flex items-center gap-3 [@media(max-height:640px)]:hidden">
                <EyeMark className="w-[42px]" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.34em] text-ink-faint">Third Eye</span>
              </header>

              <h1 className="mt-[var(--a-sec)] text-[length:var(--a-h1)] font-semibold leading-[1.1] tracking-[-0.025em] text-ink">{copy.title}</h1>
              <p className="mt-1.5 text-[13.5px] leading-snug text-ink-soft">{copy.body}</p>

              <div className="mt-[var(--a-sec)] space-y-2">
                <Button variant="secondary" block loading={busy === 'google'} disabled={anyBusy} onClick={google} className="!h-[var(--a-in)]">
                  <GoogleGlyph /> Continue with Google
                </Button>
                <Button
                  variant="subtle"
                  block
                  arrow
                  loading={busy === 'demo'}
                  disabled={anyBusy && busy !== 'demo'}
                  onClick={demo}
                  className="!h-[var(--a-in)] border border-civic/30 hover:border-civic/60"
                >
                  <UserRound className="h-4 w-4" /> Continue as demo user
                </Button>
              </div>

              <div className="my-[var(--a-sec)] flex items-center gap-3 text-[11.5px] font-medium text-ink-faint" role="separator">
                <span className="h-px flex-1 bg-line" />
                <span>or continue with email</span>
                <span className="h-px flex-1 bg-line" />
              </div>

              <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-[var(--a-gap)]">
                {content === 'signup' && (
                  <Field label="Full name" htmlFor="name" error={errors.name && 'Please tell us your name.'}>
                    <Input id="name" autoComplete="name" placeholder="Your full name" invalid={!!errors.name} {...register('name', { required: true })} />
                  </Field>
                )}

                <Field label="Email" htmlFor="email" error={errors.email && 'Enter a valid email address.'}>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    placeholder="you@example.com"
                    invalid={!!errors.email}
                    {...register('email', { required: true, pattern: /[^@\s]+@[^@\s]+\.[^@\s]+/ })}
                  />
                </Field>

                <Field label="Password" htmlFor="password" error={errors.password && 'Use at least 6 characters.'}>
                  <div className="relative">
                    <Input
                      id="password"
                      type={show ? 'text' : 'password'}
                      autoComplete={content === 'signin' ? 'current-password' : 'new-password'}
                      placeholder="••••••••"
                      invalid={!!errors.password}
                      className="pr-11"
                      {...register('password', { required: true, minLength: 6 })}
                    />
                    <button
                      type="button"
                      onClick={() => setShow((s) => !s)}
                      aria-label={show ? 'Hide password' : 'Show password'}
                      aria-pressed={show}
                      className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-ink-faint transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-civic"
                    >
                      {show ? <EyeOff className="h-[17px] w-[17px]" strokeWidth={1.9} /> : <Eye className="h-[17px] w-[17px]" strokeWidth={1.9} />}
                    </button>
                  </div>
                </Field>

                <AnimatePresence initial={false}>
                  {error && (
                    <motion.div
                      key="error"
                      role="alert"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={fade}
                      className="overflow-hidden"
                    >
                      <p className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-danger-ink">{error}</p>
                    </motion.div>
                  )}
                </AnimatePresence>

                <Button type="submit" block arrow loading={busy === 'email'} disabled={anyBusy && busy !== 'email'} className="mt-1 !h-[calc(var(--a-in)+4px)]">
                  {copy.submit}
                </Button>
              </form>

              <p className="mt-[var(--a-sec)] text-center text-[13px] text-ink-soft">
                {copy.swap}{' '}
                <button
                  type="button"
                  onClick={swap}
                  className="rounded font-semibold text-civic-600 underline-offset-4 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-civic"
                >
                  {copy.swapAction}
                </button>
              </p>

              {authMode === 'demo' && (
                <p className="mx-auto mt-5 max-w-[340px] text-center text-[11.5px] leading-relaxed text-ink-faint">
                  Demo mode: no Firebase keys were found, so any email and a password of 6+ characters will sign you in, and data stays in this browser.
                </p>
              )}
            </div>
          </motion.div>

          {/* ----- the panel: the sculpture, and the only thing that travels ----- */}
          <motion.aside
            initial={false}
            animate={{ x: wide && mode === 'signup' ? TRAVEL : '0%' }}
            transition={reduce ? { duration: 0 } : { duration: GLIDE_S, ease: GLIDE }}
            className="theme-night relative z-10 order-1 h-[320px] overflow-hidden rounded-[20px] border border-civic/15 bg-civic-50 text-ink sm:h-[340px] md:absolute md:inset-y-0 md:left-0 md:h-auto md:w-[46%]"
            style={{ background: 'radial-gradient(85% 60% at 50% 36%, rgb(var(--c-civic-100)), rgb(var(--c-civic-50)) 65%, rgb(var(--c-canvas)))' }}
          >
            <ArtPanel mode={mode} reduce={reduce} />
          </motion.aside>
        </div>
      </motion.div>
    </main>
  )
}

/** the sculpture, with the words laid over its lower edge */
function ArtPanel({ mode, reduce }: { mode: Mode; reduce: boolean }) {
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const introDone = useIntroDone() // the 3D scene is only built once the opening animation has reached its reveal
  useEffect(() => {
    // fetch the (cached, not yet run) code a moment after the page appears, so it is already here when the reveal starts
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    const id = ric ? ric(() => void loadScene(), { timeout: 2500 }) : window.setTimeout(() => void loadScene(), 1200)
    return () => {
      if (!ric) window.clearTimeout(id)
    }
  }, [])
  const copy = PANEL_COPY[mode]

  return (
    <>
      {failed && (
        <div className="absolute inset-x-0 top-[12%] grid place-items-center px-10 md:top-[16%]">
          <EyeMark className="w-full max-w-[300px]" />
        </div>
      )}

      {!failed && introDone && (
        <SceneBoundary onError={() => setFailed(true)}>
          <Suspense fallback={null}>
            <EyeScene
              mode={mode}
              animate={!reduce}
              lift={0.13}
              onReady={() => setReady(true)}
              onFail={() => setFailed(true)}
              className={cn('absolute inset-0 transition-opacity duration-700 ease-out', ready ? 'opacity-100' : 'opacity-0')}
            />
          </Suspense>
        </SceneBoundary>
      )}

      <p className="absolute left-6 top-5 text-[10.5px] font-semibold uppercase tracking-[0.28em] text-ink-soft/80">Civic intelligence</p>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 px-6 pb-6 pt-24 md:px-8 md:pb-8" style={{ background: 'linear-gradient(to top, rgb(var(--c-civic-50) / 0.92) 8%, rgb(var(--c-civic-50) / 0))' }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: reduce ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -8, transition: { duration: reduce ? 0 : 0.26, delay: reduce ? 0 : 0.16, ease: 'easeIn' } }}
            transition={{ duration: reduce ? 0 : 0.42, ease: EASE }}
          >
            <h2 className="text-[25px] font-semibold leading-[1.12] tracking-[-0.02em] text-ink md:text-[30px]">
              {copy.line}
              <br />
              <span className="text-civic">{copy.accent}</span>
            </h2>
            <p className="mt-2.5 hidden max-w-[330px] text-[13.5px] leading-relaxed text-ink-soft sm:block">{copy.body}</p>
          </motion.div>
        </AnimatePresence>
        <ul className="mt-4 hidden items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.22em] text-ink-faint md:flex" aria-label="How it works">
          <li>Report</li>
          <li aria-hidden className="h-[3px] w-[3px] rounded-full bg-civic/70" />
          <li>Verify</li>
          <li aria-hidden className="h-[3px] w-[3px] rounded-full bg-civic/70" />
          <li>Resolve</li>
        </ul>
      </div>
    </>
  )
}

/** a label above a control, and a quiet error line that fades in beneath it */
function Field({ label, htmlFor, error, children }: { label: string; htmlFor: string; error?: string | false; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-[12.5px] font-medium text-ink-soft" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, y: -3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="mt-1.5 text-[12px] text-danger"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function Input(
  { invalid, className, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'block h-[var(--a-in,44px)] w-full rounded-xl border bg-ink/[0.03] px-3.5 text-[14px] text-ink outline-none',
        'placeholder:text-ink-faint/80 transition-[border-color,box-shadow,background-color] duration-200',
        invalid
          ? 'border-danger/70 shadow-[0_0_0_4px_rgb(var(--c-danger)/0.12)]'
          : 'border-line hover:border-ink-faint/50 focus:border-civic focus:bg-ink/[0.045] focus:shadow-[0_0_0_4px_rgb(var(--c-civic)/0.16)]',
        className,
      )}
      {...rest}
    />
  )
})

function GoogleGlyph() {
  return (
    <svg className="h-[18px] w-[18px]" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.2 17.7 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9.1h12.4c-.5 2.9-2.1 5.3-4.6 7l7.1 5.5c4.2-3.9 6.6-9.6 6.6-16.4Z" />
      <path fill="#FBBC05" d="M10.5 28.3c-.5-1.4-.7-2.9-.7-4.3s.3-2.9.7-4.3l-7.9-6.1C1 16.7 0 20.2 0 24s1 7.3 2.6 10.4l7.9-6.1Z" />
      <path fill="#34A853" d="M24 48c6.2 0 11.5-2 15.3-5.5l-7.1-5.5c-2 1.3-4.6 2.1-8.2 2.1-6.3 0-11.6-3.7-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48Z" />
    </svg>
  )
}
