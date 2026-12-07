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
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth'
import { auth, googleProvider, firebaseEnabled } from '@/lib/firebase'
import { sleep } from '@/lib/utils'

export interface AppUser {
  uid: string
  name: string
  email: string
  phoneNumber?: string
  /** true when the provider has confirmed the person owns this address (always for Google; after the link is clicked for email) */
  emailVerified?: boolean
  photoURL?: string
  provider: 'google' | 'password' | 'demo'
}

interface AuthValue {
  mode: 'firebase' | 'demo'
  user: AppUser | null
  loading: boolean
  error: string | null
  signInWithGoogle: () => Promise<void>
  /** One tap sign in as a shared demo account. Works with or without Firebase keys. */
  signInDemo: () => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<void>
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>
  /** Sends Firebase's free verification e-mail to the signed-in address. No-op in demo mode. */
  sendVerificationEmail: () => Promise<void>
  /** Re-reads the account from Firebase and reports whether the address is now verified. */
  refreshEmailVerified: () => Promise<boolean>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)
const DEMO_KEY = 'thirdeye:user'
const REDIRECT_FLAG = 'thirdeye:redirecting'

/** Remember that this tab is about to go to Google, so the return trip is completed when it comes back. */
function markRedirect() {
  try {
    sessionStorage.setItem(REDIRECT_FLAG, '1')
  } catch {
    /* ignore */
  }
}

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
    // when Google sign-in had to use a full-page redirect, this completes it and reports any failure
    // only when this tab really left for Google and came back: checking on every page load can itself fail on some
    // browsers and networks, and would then show a sign-in error before anyone has tried to sign in
    let returning = false
    try {
      returning = sessionStorage.getItem(REDIRECT_FLAG) === '1'
      sessionStorage.removeItem(REDIRECT_FLAG)
    } catch {
      /* ignore */
    }
    if (returning) {
      getRedirectResult(auth!).catch((e) => {
        if ((e as { code?: string })?.code !== 'auth/network-request-failed') setError(readableError(e))
      })
    }
    const unsub = onAuthStateChanged(auth!, (fb) => {
      if (fb) {
        // signed in: an old failed attempt's message must not linger
        setError(null)
        // a real account always wins over the demo account
        try {
          localStorage.removeItem(DEMO_KEY)
        } catch {
          /* ignore */
        }
        setUser({
          uid: fb.uid,
          name: fb.displayName ?? fb.email?.split('@')[0] ?? 'Citizen',
          email: fb.email ?? '',
          phoneNumber: fb.phoneNumber ?? undefined,
          emailVerified: fb.emailVerified,
          photoURL: fb.photoURL ?? undefined,
          provider: fb.providerData[0]?.providerId === 'google.com' ? 'google' : 'password',
        })
      } else {
        // not signed in to Firebase, but the one tap demo account may be active
        let demo: AppUser | null = null
        try {
          const raw = localStorage.getItem(DEMO_KEY)
          const parsed = raw ? (JSON.parse(raw) as AppUser) : null
          if (parsed?.provider === 'demo') demo = parsed
        } catch {
          /* ignore */
        }
        setUser(demo)
      }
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

  const signInDemo = useCallback(async () => {
    setError(null)
    setLoading(true)
    await sleep(400)
    persistDemo({
      uid: 'demo:guest@thirdeye.city',
      name: 'Demo User',
      email: 'guest@thirdeye.city',
      provider: 'demo',
    })
    setLoading(false)
  }, [persistDemo])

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
    // Google refuses to sign anyone in from inside another app's built-in browser (Instagram, Facebook, LINE...)
    if (inAppBrowser()) {
      const msg = 'Google sign-in does not work inside this app’s built-in browser. Open this page in Chrome or Safari, or use email.'
      setError(msg)
      throw new Error(msg)
    }
    try {
      // an installed app (home-screen icon) cannot open a pop-up window, so it uses a full-page redirect instead
      if (prefersRedirect()) {
        markRedirect()
        await signInWithRedirect(auth!, googleProvider!)
        return
      }
      await signInWithPopup(auth!, googleProvider!)
    } catch (e) {
      const code = (e as { code?: string })?.code ?? ''
      // pop-up blocked or unsupported here: fall back to the redirect flow
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          markRedirect()
          await signInWithRedirect(auth!, googleProvider!)
          return
        } catch (e2) {
          setError(readableError(e2))
          throw e2
        }
      }
      // a second tap while the first window is still open is not an error worth showing
      if (code === 'auth/cancelled-popup-request') return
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

  const sendVerificationEmail = useCallback(async () => {
    setError(null)
    if (mode === 'demo' || !auth?.currentUser) return
    try {
      // the link in the e-mail lands back on this site, on the verification screen
      await sendEmailVerification(auth.currentUser, { url: `${window.location.origin}/verify` })
    } catch (e) {
      const msg = readableError(e)
      setError(msg)
      throw new Error(msg)
    }
  }, [mode])

  const refreshEmailVerified = useCallback(async () => {
    const fb = auth?.currentUser
    if (mode === 'demo' || !fb) return false
    try {
      await fb.reload()
      if (fb.emailVerified) {
        // pick up the "email_verified" claim in the sign-in token as well, so server rules can rely on it later
        await fb.getIdToken(true)
        setUser((u) => (u && u.uid === fb.uid ? { ...u, emailVerified: true } : u))
      }
      return fb.emailVerified
    } catch {
      return false
    }
  }, [mode])

  const signOut = useCallback(async () => {
    setError(null)
    if (mode === 'demo' || user?.provider === 'demo') {
      persistDemo(null)
      return
    }
    await fbSignOut(auth!)
  }, [mode, user, persistDemo])

  const value = useMemo<AuthValue>(
    () => ({
      mode,
      user,
      loading,
      error,
      signInWithGoogle,
      signInDemo,
      signInWithEmail,
      signUpWithEmail,
      sendVerificationEmail,
      refreshEmailVerified,
      signOut,
    }),
    [
      mode,
      user,
      loading,
      error,
      signInWithGoogle,
      signInDemo,
      signInWithEmail,
      signUpWithEmail,
      sendVerificationEmail,
      refreshEmailVerified,
      signOut,
    ],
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

/** Built-in browsers of other apps, where Google blocks OAuth (it answers "disallowed_useragent"). */
function inAppBrowser(): boolean {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|; wv\)/i.test(ua)
}

/** Full-page redirect instead of a pop-up: installed home-screen apps, or when forced with localStorage['thirdeye:auth']='redirect' (testing). */
function prefersRedirect(): boolean {
  try {
    const forced = localStorage.getItem('thirdeye:auth')
    if (forced === 'redirect') return true
    if (forced === 'popup') return false
  } catch {
    /* ignore */
  }
  const standalone =
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    (navigator as { standalone?: boolean }).standalone === true
  return standalone
}

function readableError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? ''
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/user-not-found': 'No account found for that email.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/email-already-in-use': 'An account already exists for that email.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
    'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
    'auth/popup-blocked':
      'The browser blocked the Google sign-in window. Allow pop-ups for this site and try again, or use Continue as demo user.',
    'auth/invalid-email': 'That email address looks invalid.',
    'auth/operation-not-allowed':
      'This sign-in method is turned off. Enable it in the Firebase console under Authentication, then Sign-in method.',
    'auth/configuration-not-found':
      'Firebase Authentication is not set up yet. Open the Firebase console, go to Authentication, click Get started, then enable Google and Email or Password.',
    'auth/network-request-failed': 'Network error reaching Firebase. Check your connection.',
    'auth/unauthorized-domain': `${window.location.hostname} is not authorised for sign-in. Add it in the Firebase console under Authentication, Settings, Authorized domains.`,
    'auth/account-exists-with-different-credential':
      'An account with this email already exists. Sign in with your email and password instead.',
    'auth/unauthorized-continue-uri': `${window.location.hostname} is not an authorised domain, so the verification link cannot return here. Add it in Firebase, Authentication, Settings, Authorized domains.`,
    'auth/user-disabled': 'This account has been disabled. Contact support.',
    'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'auth/internal-error': 'Google sign-in hit a problem. Check your connection and try again.',
    'auth/web-storage-unsupported': 'This browser is blocking storage that sign-in needs. Turn off private mode or allow cookies, then try again.',
  }
  return map[code] ?? 'Something went wrong. Please try again.'
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>')
  return ctx
}
