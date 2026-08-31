import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  updateProfile,
} from 'firebase/auth'
import { auth, googleProvider, firebaseEnabled } from '@/lib/firebase'
import { sleep } from '@/lib/utils'

export interface AppUser {
  uid: string
  name: string
  email: string
  phoneNumber?: string
  photoURL?: string
  provider: 'google' | 'password' | 'demo'
}

interface AuthValue {
  mode: 'firebase' | 'demo'
  user: AppUser | null
  loading: boolean
  error: string | null
  signInWithGoogle: () => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<void>
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)
const DEMO_KEY = 'thirdeye:user'

export function AuthProvider({ children }: { children: ReactNode }) {
  const mode: 'firebase' | 'demo' = firebaseEnabled ? 'firebase' : 'demo'
  const [user, setUser] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (mode === 'demo') {
      try {
        const raw = localStorage.getItem(DEMO_KEY)
        if (raw) setUser(JSON.parse(raw))
      } catch {
        /* ignore */
      }
      setLoading(false)
      return
    }
    // firebase
    const unsub = onAuthStateChanged(auth!, (fb) => {
      setUser(
        fb
          ? {
              uid: fb.uid,
              name: fb.displayName ?? fb.email?.split('@')[0] ?? 'Citizen',
              email: fb.email ?? '',
              phoneNumber: fb.phoneNumber ?? undefined,
              photoURL: fb.photoURL ?? undefined,
              provider: fb.providerData[0]?.providerId === 'google.com' ? 'google' : 'password',
            }
          : null,
      )
      setLoading(false)
    })
    return () => unsub()
  }, [mode])

  const persistDemo = useCallback((u: AppUser | null) => {
    setUser(u)
    try {
      if (u) localStorage.setItem(DEMO_KEY, JSON.stringify(u))
      else localStorage.removeItem(DEMO_KEY)
    } catch {
      /* ignore */
    }
  }, [])

  const signInWithGoogle = useCallback(async () => {
    setError(null)
    if (mode === 'demo') {
      setLoading(true)
      await sleep(700)
      persistDemo({
        uid: demoUid('demo.user@thirdeye.city'),
        name: 'Demo User',
        email: 'demo.user@thirdeye.city',
        provider: 'google',
      })
      setLoading(false)
      return
    }
    try {
      await signInWithPopup(auth!, googleProvider!)
    } catch (e) {
      setError(readableError(e))
      throw e
    }
  }, [mode, persistDemo])

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      setError(null)
      if (mode === 'demo') {
        setLoading(true)
        await sleep(600)
        if (password.length < 6) {
          setLoading(false)
          const msg = 'Password must be at least 6 characters.'
          setError(msg)
          throw new Error(msg)
        }
        persistDemo({ uid: demoUid(email), name: nameFromEmail(email), email, provider: 'password' })
        setLoading(false)
        return
      }
      try {
        await signInWithEmailAndPassword(auth!, email, password)
      } catch (e) {
        setError(readableError(e))
        throw e
      }
    },
    [mode, persistDemo],
  )

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      setError(null)
      if (mode === 'demo') {
        setLoading(true)
        await sleep(700)
        if (password.length < 6) {
          setLoading(false)
          const msg = 'Password must be at least 6 characters.'
          setError(msg)
          throw new Error(msg)
        }
        persistDemo({ uid: demoUid(email), name: name || nameFromEmail(email), email, provider: 'password' })
        setLoading(false)
        return
      }
      try {
        const cred = await createUserWithEmailAndPassword(auth!, email, password)
        if (name) await updateProfile(cred.user, { displayName: name })
      } catch (e) {
        setError(readableError(e))
        throw e
      }
    },
    [mode, persistDemo],
  )

  const signOut = useCallback(async () => {
    if (mode === 'demo') {
      persistDemo(null)
      return
    }
    await fbSignOut(auth!)
  }, [mode, persistDemo])

  const value = useMemo<AuthValue>(
    () => ({
      mode,
      user,
      loading,
      error,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      signOut,
    }),
    [mode, user, loading, error, signInWithGoogle, signInWithEmail, signUpWithEmail, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

function demoUid(email: string): string {
  return `demo:${email.trim().toLowerCase()}`
}

function nameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'Citizen'
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .join(' ')
}

function readableError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? ''
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/user-not-found': 'No account found for that email.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/email-already-in-use': 'An account already exists for that email.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/popup-closed-by-user': 'Google sign in was cancelled.',
    'auth/invalid-email': 'That email address looks invalid.',
    'auth/operation-not-allowed':
      'This sign in method is turned off. Enable it in the Firebase console under Authentication, then Sign in method.',
    'auth/configuration-not-found':
      'Firebase Authentication is not set up yet. Open the Firebase console, go to Authentication, click Get started, then enable Google and Email or Password.',
    'auth/network-request-failed': 'Network error reaching Firebase. Check your connection.',
    'auth/unauthorized-domain':
      'This domain is not authorised in the Firebase console under Authentication, Settings, Authorized domains.',
  }
  return map[code] ?? 'Something went wrong. Please try again.'
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>')
  return ctx
}
