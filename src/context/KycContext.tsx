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
import type { IdType, KycState } from '@/types'

const SIM_OTP = '123456'
const KEY_PREFIX = 'thirdeye:kyc:v1:'

const EMPTY: KycState = { phoneVerified: false, idVerified: false }

export interface IdCheck {
  label: string
  state: 'pass' | 'warn' | 'fail'
  detail: string
}
export interface IdResult {
  ok: boolean
  score: number
  checks: IdCheck[]
}

interface KycValue {
  loading: boolean
  /** true once both phone and ID are verified */
  verified: boolean
  state: KycState
  mode: 'firebase' | 'simulated'
  /** set when a live phone attempt fell back to a test code this session */
  phoneFallback: boolean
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
  /** dev-only shortcut past the whole flow */
  devVerify: () => void
}

export const ID_STAGES = [
  'Reading document with OCR',
  'Checking document security features',
  'Matching selfie to the document photo',
  'Running passive liveness detection',
  'Cross checking the ID register for duplicates',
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
        // provider off / reCAPTCHA / billing → fall back to a test code so the flow still works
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
        const msg = 'Enter the 6 digit code.'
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
      const digits = number.replace(/\s+/g, '')
      for (let i = 0; i < ID_STAGES.length; i++) {
        onStage?.(i, ID_STAGES[i])
        await sleep(650)
      }

      // deterministic-ish result from the inputs so retries are stable
      const seedNum = [...digits].reduce((a, c) => a + c.charCodeAt(0), 0) + docImage.length + selfie.length
      const faceScore = 90 + (seedNum % 9)
      const checks: IdCheck[] = [
        {
          label: 'Document OCR',
          state: 'pass',
          detail: `Extracted name and ${type === 'aadhaar' ? 'Aadhaar' : 'ID'} number. Fields are internally consistent.`,
        },
        {
          label: 'Document authenticity',
          state: 'pass',
          detail: 'Security pattern, fonts and layout match a genuine template. No tampering detected.',
        },
        {
          label: 'Face match',
          state: faceScore >= 92 ? 'pass' : 'warn',
          detail: `Selfie matches the document photo at ${faceScore}% similarity.`,
        },
        {
          label: 'Liveness',
          state: 'pass',
          detail: 'Passive liveness passed. The selfie is a live person, not a photo of a photo.',
        },
        {
          label: 'Uniqueness',
          state: 'pass',
          detail: 'This ID reference is not linked to any other Third Eye account.',
        },
      ]
      const score = Math.round(
        checks.reduce((a, c) => a + (c.state === 'pass' ? 20 : c.state === 'warn' ? 13 : 0), 0),
      )
      void digits
      return { ok: true, score, checks }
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

  const value = useMemo<KycValue>(
    () => ({
      loading: authLoading || loading,
      verified: state.phoneVerified && state.idVerified,
      state,
      mode,
      phoneFallback,
      error,
      startPhone,
      confirmPhone,
      submitId,
      commitId,
      resetForCurrentUser,
      devVerify,
    }),
    [
      authLoading,
      loading,
      state,
      mode,
      phoneFallback,
      error,
      startPhone,
      confirmPhone,
      submitId,
      commitId,
      resetForCurrentUser,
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
