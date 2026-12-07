import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type ThemePref = 'light' | 'dark' | 'system'
type Resolved = 'light' | 'dark'

interface ThemeValue {
  /** what the user picked */
  pref: ThemePref
  /** what is actually painted right now */
  resolved: Resolved
  setPref: (p: ThemePref) => void
  /** light -> dark -> system -> light … (for a single toggle button) */
  cycle: () => void
}

const ThemeContext = createContext<ThemeValue | null>(null)
const STORAGE_KEY = 'thirdeye:theme'

function systemPref(): Resolved {
  return typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

function readStored(): ThemePref {
  // new visitors get the dark theme; anyone who has picked one keeps their choice
  if (typeof window === 'undefined') return 'dark'
  const v = window.localStorage.getItem(STORAGE_KEY)
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'dark'
}

/** Applied to <html> so Tailwind's `:root[data-theme="dark"]` selector engages. */
function apply(resolved: Resolved) {
  const root = document.documentElement
  root.dataset.theme = resolved
  root.style.colorScheme = resolved
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(readStored)
  const [system, setSystem] = useState<Resolved>(systemPref)

  // keep track of the OS setting while "system" is selected
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystem(mq.matches ? 'dark' : 'light')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const resolved: Resolved = pref === 'system' ? system : pref

  useEffect(() => {
    apply(resolved)
  }, [resolved])

  const setPref = useCallback((p: ThemePref) => {
    setPrefState(p)
    try {
      window.localStorage.setItem(STORAGE_KEY, p)
    } catch {
      /* private mode — ignore */
    }
  }, [])

  const cycle = useCallback(() => {
    setPref(pref === 'light' ? 'dark' : pref === 'dark' ? 'system' : 'light')
  }, [pref, setPref])

  const value = useMemo<ThemeValue>(
    () => ({ pref, resolved, setPref, cycle }),
    [pref, resolved, setPref, cycle],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within <ThemeProvider>')
  return ctx
}
