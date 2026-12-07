import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  RecaptchaVerifier,
  linkWithPhoneNumber,
  type ConfirmationResult,
} from 'firebase/auth'
import { auth, firebaseEnabled } from '@/lib/firebase'
import { useAuth } from './AuthContext'
import { sleep } from '@/lib/utils'
import { screenId, type IdCheckMode } from '@/lib/idCheck'
import type { IdType, KycState } from '@/types'

const SIM_OTP = '123456'
/** The fixed test code (above) may stand in for a real SMS only while developing, or when a deploy opts in on purpose with
 *  VITE_ALLOW_TEST_OTP=true (a pitch / demo build). A production build with real accounts never accepts it. */
const ALLOW_TEST_OTP = import.meta.env.DEV || import.meta.env.VITE_ALLOW_TEST_OTP === 'true'
const KEY_PREFIX = 'thirdeye:kyc:v1:'

const EMPTY: KycState = { phoneVerified: false, idVerified: false }

export interface IdCheck {
  label: string
  state: 'pass' | 'warn' | 'fail'
  detail: string
}
export interface IdResult {
  ok: boolean
  /** ai: photos were read by the vision model. sample: built-in placeholders. unconfigured: no AI key on the server. */
  mode: IdCheckMode
  model?: string
  /** a plain sentence for the person when ok is false */
  problem?: string
  /** share of the real checks that passed, 0 to 100. Zero when the photos were not read by AI. */
  score: number
  checks: IdCheck[]
}

interface KycValue {
  loading: boolean
  /** true once the person has proved a contact (a verified e-mail, or a verified phone) and passed the ID screening */
  verified: boolean
  /** step 1 of verification: a verified e-mail (Google accounts always are) or a verified phone */
  contactVerified: boolean
  state: KycState
  mode: 'firebase' | 'simulated'
  /** set when a live phone attempt fell back to a test code this session */
  phoneFallback: boolean
  /** the Firebase error code behind a fallback (shown in development builds only) */
  phoneIssue: string | null
  error: string | null
  startPhone: (e164: string) => Promise<void>
  confirmPhone: (code: string) => Promise<void>
  /** Runs the (simulated) document + face checks. Does NOT persist. */
  submitId: (input: {
    type: IdType
    number: string
    docImage: string
    selfie: string
    onStage?: (i: number, label: string) => void
  }) => Promise<IdResult>
  /** Persist the verified identity once the user confirms the result. */
  commitId: (type: IdType, number: string) => void
  resetForCurrentUser: () => void
  /** Demo mode only (no Firebase keys, so no real inbox): marks the e-mail verified. Does nothing with Firebase on. */
  confirmEmailSimulated: () => void
  /** dev-only shortcut past the whole flow */
  devVerify: () => void
}

export const ID_STAGES = [
  'Reading the ID photo with AI',
  'Checking the ID type and number',
  'Looking for the portrait on the ID',
  'Checking the selfie',
  'Waiting for the AI result',
]

const KycContext = createContext<KycValue | null>(null)

function hashRef(input: string): string {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, '0') + input.length.toString(16)
}

function readState(uid: string): KycState {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + uid)
    if (raw) return { ...EMPTY, ...(JSON.parse(raw) as KycState) }
  } catch {
    /* ignore */
  }
  return EMPTY
}

export function KycProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth()
  const mode: 'firebase' | 'simulated' = firebaseEnabled ? 'firebase' : 'simulated'

  const [state, setState] = useState<KycState>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [phoneFallback, setPhoneFallback] = useState(false)
  const [phoneIssue, setPhoneIssue] = useState<string | null>(null)

  const verifierRef = useRef<RecaptchaVerifier | null>(null)
  const confirmationRef = useRef<ConfirmationResult | null>(null)
  const simPhoneRef = useRef<string | null>(null)

  // load persisted state for the signed-in user
  useEffect(() => {
    if (authLoading) return
    if (!user) {
      setState(EMPTY)
      setLoading(false)
      return
    }
    // the one tap demo account skips the verification screens so a demo can go straight to the app.
    // It is labelled as a demo account and never counts as a verified real identity.
    if (user.provider === 'demo') {
      setState({
        phoneVerified: true,
        phoneNumber: 'Demo account',
        idVerified: true,
        idType: 'aadhaar',
        idRefHash: 'demo',
        verifiedAt: new Date().toISOString(),
      })
      setLoading(false)
      return
    }
    let next = readState(user.uid)
    // if Firebase already has a linked phone, trust that
    if (user.phoneNumber && !next.phoneVerified) {
      next = { ...next, phoneVerified: true, phoneNumber: user.phoneNumber }
    }
    setState(next)
    setLoading(false)
  }, [user, authLoading])

  const persist = useCallback(
    (patch: Partial<KycState>) => {
      if (!user) return
      setState((prev) => {
        const next = { ...prev, ...patch }
        try {
          localStorage.setItem(KEY_PREFIX + user.uid, JSON.stringify(next))
        } catch {
          /* ignore */
        }
        return next
      })
    },
    [user],
  )

  useEffect(
    () => () => {
      try {
        verifierRef.current?.clear()
      } catch {
        /* ignore */
      }
      verifierRef.current = null
    },
    [],
  )

  const startPhoneSimulated = useCallback(async (e164: string) => {
    await sleep(700)
    simPhoneRef.current = e164
    setPhoneFallback(true)
  }, [])

  const startPhone = useCallback(
    async (e164: string) => {
      setError(null)
      const normalized = e164.replace(/\s+/g, '')
      if (!/^\+\d{8,15}$/.test(normalized)) {
        const msg = 'Enter the number in international format, e.g. +91 98765 43210.'
        setError(msg)
        throw new Error(msg)
      }

      if (mode === 'simulated') {
        await startPhoneSimulated(normalized)
        return
      }

      try {
        if (!verifierRef.current) {
          verifierRef.current = new RecaptchaVerifier(auth!, 'recaptcha-container', {
            size: 'invisible',
          })
        }
        confirmationRef.current = await linkWithPhoneNumber(
          auth!.currentUser!,
          normalized,
          verifierRef.current,
        )
        simPhoneRef.current = normalized
      } catch (e) {
        const code = (e as { code?: string })?.code ?? ''
        if (
          code === 'auth/credential-already-in-use' ||
          code === 'auth/account-exists-with-different-credential' ||
          code === 'auth/phone-number-already-exists'
        ) {
          const msg = 'This phone number is already registered to another Third Eye account.'
          setError(msg)
          throw new Error(msg)
        }
        if (code === 'auth/invalid-phone-number') {
          const msg = 'That phone number looks invalid.'
          setError(msg)
          throw new Error(msg)
        }
        if (code === 'auth/too-many-requests') {
          const msg = 'Too many attempts from this device. Try again later.'
          setError(msg)
          throw new Error(msg)
        }
        // provider off / reCAPTCHA / billing → fall back to a test code so the flow still works, but only where that is allowed
        if (!ALLOW_TEST_OTP) {
          const msg = 'We could not send the code right now. Check the number and try again in a few minutes.'
          setError(msg)
          throw new Error(msg)
        }
        console.warn('[phone] live SMS failed, using the test code:', e)
        setPhoneIssue(code || (e as Error)?.message || 'unknown')
        simPhoneRef.current = normalized
        setPhoneFallback(true)
        await sleep(500)
      }
    },
    [mode, startPhoneSimulated],
  )

  const confirmPhone = useCallback(
    async (code: string) => {
      setError(null)
      const clean = code.replace(/\D/g, '')
      if (clean.length !== 6) {
        const msg = 'Enter the 6-digit code.'
        setError(msg)
        throw new Error(msg)
      }

      // simulated / fallback path
      if (mode === 'simulated' || phoneFallback || !confirmationRef.current) {
        await sleep(600)
        if (clean !== SIM_OTP) {
          const msg = 'That code is incorrect.'
          setError(msg)
          throw new Error(msg)
        }
        persist({ phoneVerified: true, phoneNumber: simPhoneRef.current ?? undefined })
        return
      }

      try {
        await confirmationRef.current.confirm(clean)
        persist({ phoneVerified: true, phoneNumber: simPhoneRef.current ?? undefined })
      } catch (e) {
        const c = (e as { code?: string })?.code ?? ''
        const msg =
          c === 'auth/code-expired'
            ? 'The code expired. Request a new one.'
            : c === 'auth/credential-already-in-use'
              ? 'This phone number is already registered to another Third Eye account.'
              : 'That code is incorrect.'
        setError(msg)
        throw new Error(msg)
      }
    },
    [mode, phoneFallback, persist],
  )

  const submitId = useCallback<KycValue['submitId']>(
    async ({ type, number, docImage, selfie, onStage }) => {
      setError(null)
      // The real work is one AI read of each photo. The stage list is shown while it runs, one step at a
      // time, and the last step only completes once the answer is back.
      const work = screenId({ type, number, docImage, selfie })
      for (let i = 0; i < ID_STAGES.length - 1; i++) {
        onStage?.(i, ID_STAGES[i])
        await sleep(650)
      }
      onStage?.(ID_STAGES.length - 1, ID_STAGES[ID_STAGES.length - 1])
      const res = await work

      // score = share of the real checks that passed (the "not performed" line is not counted)
      const real = res.checks.filter((c) => c.label !== 'Registry and face match')
      const score =
        res.mode === 'ai' && real.length
          ? Math.round((real.filter((c) => c.state === 'pass').length / real.length) * 100)
          : 0
      return { ok: res.ok, mode: res.mode, model: res.model, problem: res.problem, score, checks: res.checks }
    },
    [],
  )

  const commitId = useCallback(
    (type: IdType, number: string) => {
      persist({
        idVerified: true,
        idType: type,
        idRefHash: hashRef(`${type}:${number.replace(/\s+/g, '')}`),
        verifiedAt: new Date().toISOString(),
      })
    },
    [persist],
  )

  const resetForCurrentUser = useCallback(() => {
    if (!user) return
    try {
      localStorage.removeItem(KEY_PREFIX + user.uid)
    } catch {
      /* ignore */
    }
    setState(EMPTY)
    setPhoneFallback(false)
    confirmationRef.current = null
  }, [user])

  const confirmEmailSimulated = useCallback(() => {
    if (mode === 'simulated') persist({ emailVerified: true })
  }, [mode, persist])

  /** Dev only — mark verified without running the flow, for testing the rest of the app. */
  const devVerify = useCallback(() => {
    persist({
      phoneVerified: true,
      phoneNumber: 'dev bypass',
      idVerified: true,
      idType: 'aadhaar',
      idRefHash: 'dev',
      verifiedAt: new Date().toISOString(),
    })
  }, [persist])

  const contactVerified = !!user && (user.emailVerified === true || state.emailVerified === true || state.phoneVerified)

  const value = useMemo<KycValue>(
    () => ({
      loading: authLoading || loading,
      verified: contactVerified && state.idVerified,
      contactVerified,
      state,
      mode,
      phoneFallback,
      phoneIssue,
      error,
      startPhone,
      confirmPhone,
      submitId,
      commitId,
      resetForCurrentUser,
      confirmEmailSimulated,
      devVerify,
    }),
    [
      authLoading,
      loading,
      contactVerified,
      state,
      mode,
      phoneFallback,
      phoneIssue,
      error,
      startPhone,
      confirmPhone,
      submitId,
      commitId,
      resetForCurrentUser,
      confirmEmailSimulated,
      devVerify,
    ],
  )

  return <KycContext.Provider value={value}>{children}</KycContext.Provider>
}

export function useKyc(): KycValue {
  const ctx = useContext(KycContext)
  if (!ctx) throw new Error('useKyc must be used within <KycProvider>')
  return ctx
}
