import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { BarChart3, Bell, BellOff, BellRing, LogOut, Menu, Monitor, Moon, RotateCcw, Search, Settings as SettingsIcon, ShieldCheck, Sparkles, Sun, UserRound, X } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useTheme, type ThemePref } from '@/context/ThemeContext'
import { useProximity } from '@/context/ProximityContext'
import { useLocality } from '@/context/LocationContext'
import { useKyc } from '@/context/KycContext'
import { useStore } from '@/data/store'
import { useDemoData } from '@/lib/useDemoData'
import { useToast } from '@/context/ToastContext'
import { CATEGORY_META, STATUS_META } from '@/lib/catalog'
import { computeTrustProfile, TRUST_LEVELS } from '@/lib/trust'
import { fmtRelative } from '@/lib/utils'
import { useClickOutside } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { StatusBadge } from '@/components/ui/Badge'
import { LocalityChip } from '@/components/ui/LocalityChip'

export function TopBar({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  const navigate = useNavigate()
  const { user, signOut, mode } = useAuth()
  const { state: kyc, resetForCurrentUser } = useKyc()
  const { reports, traffic, resetDemoData } = useStore()
  const { hasDemoData, load: loadDemo, remove: removeDemo } = useDemoData()
  const { enabled: proximityOn, setEnabled: setProximityOn } = useProximity()
  const { officerView, setOfficerView } = useLocality()
  const { pref: themePref, resolved: themeResolved, setPref: setThemePref, cycle: cycleTheme } = useTheme()
  const toast = useToast()

  const THEME_OPTS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System', icon: Monitor },
  ]
  const ThemeIcon = themePref === 'system' ? Monitor : themeResolved === 'dark' ? Moon : Sun

  const tpForBar = computeTrustProfile(reports, traffic, user?.name ?? 'You')
  const trust = { score: tpForBar.score, level: TRUST_LEVELS[tpForBar.level].label }

  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<'search' | 'notif' | 'profile' | null>(null)
  const close = () => setOpen(null)
  const searchRef = useClickOutside<HTMLDivElement>(() => setOpen((o) => (o === 'search' ? null : o)))
  const notifRef = useClickOutside<HTMLDivElement>(() => setOpen((o) => (o === 'notif' ? null : o)))
  const profileRef = useClickOutside<HTMLDivElement>(() => setOpen((o) => (o === 'profile' ? null : o)))

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const r = reports
      .filter(
        (x) =>
          x.id.toLowerCase().includes(q) ||
          x.title.toLowerCase().includes(q) ||
          CATEGORY_META[x.category].label.toLowerCase().includes(q),
      )
      .slice(0, 5)
      .map((x) => ({ id: x.id, kind: 'report' as const, title: x.title, sub: `${x.id} · ${CATEGORY_META[x.category].label}`, to: `/reports/${x.id}` }))
    const t = traffic
      .filter((x) => x.id.toLowerCase().includes(q) || x.fileName.toLowerCase().includes(q))
      .slice(0, 3)
      .map((x) => ({ id: x.id, kind: 'traffic' as const, title: x.fileName, sub: `${x.id} · Traffic analysis`, to: `/traffic/${x.id}` }))
    return [...r, ...t]
  }, [query, reports, traffic])

  const notifications = useMemo(() => {
    return reports
      .flatMap((r) =>
        r.timeline.map((e) => ({
          id: `${r.id}-${e.at}`,
          reportId: r.id,
          title: r.title,
          status: e.status,
          note: e.note,
          at: e.at,
        })),
      )
      .sort((a, b) => +new Date(b.at) - +new Date(a.at))
      .slice(0, 6)
  }, [reports])

  const initials = (user?.name ?? 'C')
    .split(' ')
    .map((s) => s[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-paper/85 px-4 backdrop-blur-md relative after:pointer-events-none after:absolute after:inset-x-0 after:-bottom-px after:h-px after:bg-gradient-to-r after:from-civic/50 after:via-civic/10 after:to-transparent sm:px-6">
      <button
        onClick={onOpenSidebar}
        className="rounded-lg border border-line p-2 text-ink-soft hover:border-civic hover:text-civic lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Search */}
      <div ref={searchRef} className="relative w-full max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen('search')
          }}
          onFocus={() => setOpen('search')}
          placeholder="Search reports, IDs, categories…"
          className="h-10 w-full rounded-lg border border-line bg-paper pl-9 pr-8 font-mono text-[12.5px] placeholder:font-sans placeholder:text-ink-faint focus:border-civic focus:outline-none focus:ring-4 focus:ring-civic/10"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-faint hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <AnimatePresence>
          {open === 'search' && query.trim() && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="absolute left-0 right-0 top-12 overflow-hidden rounded-card border border-line bg-paper shadow-float"
            >
              {results.length === 0 ? (
                <p className="px-4 py-6 text-center text-[12.5px] text-ink-soft">No matches for “{query}”.</p>
              ) : (
                <ul className="max-h-80 overflow-auto py-1.5">
                  {results.map((res) => (
                    <li key={res.id}>
                      <button
                        onClick={() => {
                          navigate(res.to)
                          setQuery('')
                          close()
                        }}
                        className="flex w-full flex-col items-start gap-0.5 px-4 py-2.5 text-left hover:bg-canvas"
                      >
                        <span className="line-clamp-1 text-[13px] font-semibold text-ink">{res.title}</span>
                        <span className="text-[11.5px] text-ink-faint">{res.sub}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <LocalityChip />

        {/* Theme */}
        <button
          onClick={cycleTheme}
          className="rounded-lg border border-line bg-paper p-2 text-ink-soft transition hover:border-civic hover:text-civic"
          aria-label={`Theme: ${themePref}. Click to change.`}
          title={`Theme: ${themePref[0].toUpperCase()}${themePref.slice(1)}`}
        >
          <ThemeIcon className="h-[17px] w-[17px]" strokeWidth={1.9} />
        </button>

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            onClick={() => setOpen((o) => (o === 'notif' ? null : 'notif'))}
            className={cn(
              'relative rounded-lg border border-line bg-paper p-2 text-ink-soft transition hover:border-civic hover:text-civic',
              open === 'notif' && 'border-civic text-civic',
            )}
            aria-label="Notifications"
          >
            <Bell className="h-[17px] w-[17px]" strokeWidth={1.9} />
            <span className="absolute -right-1 -top-1 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full rounded-full bg-danger/70 animate-ring-out" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-paper" />
            </span>
          </button>
          <AnimatePresence>
            {open === 'notif' && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                className="absolute right-0 top-12 w-80 overflow-hidden rounded-card border border-line bg-paper shadow-float"
              >
                <div className="border-b border-line px-4 py-3">
                  <p className="text-[13px] font-bold text-ink">Activity</p>
                </div>
                <ul className="max-h-96 divide-y divide-line overflow-auto">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <button
                        onClick={() => {
                          navigate(`/reports/${n.reportId}`)
                          close()
                        }}
                        className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-canvas"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge status={n.status} />
                          <span className="text-[11px] text-ink-faint">{fmtRelative(n.at)}</span>
                        </div>
                        <span className="line-clamp-1 text-[12.5px] font-medium text-ink">{n.title}</span>
                        {n.note && <span className="line-clamp-1 text-[11.5px] text-ink-soft">{n.note}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Profile */}
        <div ref={profileRef} className="relative">
          <button
            onClick={() => setOpen((o) => (o === 'profile' ? null : 'profile'))}
            className={cn(
              'flex items-center gap-2.5 rounded-lg border border-transparent py-1 pl-1 pr-2.5 transition hover:border-line hover:bg-paper',
              open === 'profile' && 'border-line bg-paper',
            )}
          >
            {user?.photoURL ? (
              <img src={user.photoURL} alt="" className="h-8 w-8 rounded-[6px] object-cover" />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-civic font-mono text-[11px] font-bold text-white">
                {initials}
              </span>
            )}
            <span className="hidden text-left sm:block">
              <span className="block text-[12.5px] font-semibold leading-tight text-ink">
                {user?.name}
              </span>
              <span className="block text-[11px] leading-tight text-ink-faint">
                {mode === 'demo' ? 'Demo session' : 'Citizen account'}
              </span>
            </span>
          </button>
          <AnimatePresence>
            {open === 'profile' && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                className="absolute right-0 top-12 w-64 overflow-hidden rounded-card border border-line bg-paper shadow-float"
              >
                <div className="border-b border-line px-4 py-3">
                  <p className="text-[13px] font-bold text-ink">{user?.name}</p>
                  <p className="truncate text-[11.5px] text-ink-soft">{user?.email}</p>
                  {kyc.phoneVerified && kyc.idVerified && (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded-pill bg-emerald-soft px-2 py-0.5 text-[10.5px] font-bold text-emerald-ink">
                      <ShieldCheck className="h-3 w-3" /> Verified citizen
                      {kyc.phoneNumber ? ` · ${kyc.phoneNumber}` : ''}
                    </p>
                  )}
                  <p className="mt-1.5 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
                    Civic trust {trust.score}/100 · {trust.level}
                  </p>
                </div>
                <div className="border-b border-line px-3 py-3">
                  <p className="mb-1.5 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
                    Appearance
                  </p>
                  <div className="flex rounded-lg border border-line bg-canvas p-0.5">
                    {THEME_OPTS.map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => setThemePref(opt.value)}
                        className={cn(
                          'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11.5px] font-semibold transition',
                          themePref === opt.value
                            ? 'bg-paper text-civic shadow-hair'
                            : 'text-ink-faint hover:text-ink-soft',
                        )}
                      >
                        <opt.icon className="h-3.5 w-3.5" strokeWidth={2} />
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="p-1.5">
                  <button
                    onClick={() => {
                      navigate('/profile')
                      close()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft hover:bg-canvas"
                  >
                    <UserRound className="h-4 w-4" /> View profile
                  </button>
                  <button
                    onClick={() => {
                      navigate('/settings')
                      close()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft hover:bg-canvas"
                  >
                    <SettingsIcon className="h-4 w-4" /> Settings
                  </button>
                  <button
                    onClick={() => {
                      setProximityOn(!proximityOn)
                      toast.info(
                        proximityOn ? 'Nearby alerts off' : 'Nearby alerts on',
                        proximityOn
                          ? 'You will not get proximity prompts for reported issues.'
                          : 'You will be prompted when you pass an unresolved issue.',
                      )
                      close()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft hover:bg-canvas"
                  >
                    {proximityOn ? <BellOff className="h-4 w-4" /> : <BellRing className="h-4 w-4" />}
                    {proximityOn ? 'Turn off nearby alerts' : 'Turn on nearby alerts'}
                  </button>
                  <button
                    onClick={() => {
                      setOfficerView(!officerView)
                      toast.info(
                        officerView ? 'Officer view off' : 'Officer view on',
                        officerView
                          ? 'The Ward Analytics dashboard is hidden.'
                          : 'The Ward Analytics dashboard is now in the sidebar.',
                      )
                      if (!officerView) navigate('/analytics')
                      close()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft hover:bg-canvas"
                  >
                    <BarChart3 className="h-4 w-4" />
                    {officerView ? 'Hide Ward Analytics' : 'Show Ward Analytics (officer view)'}
                  </button>
                  <button
                    onClick={() => {
                      if (hasDemoData) {
                        removeDemo()
                        toast.info('Demo data removed', 'Back to just your own reports.')
                      } else {
                        loadDemo()
                        toast.success('Demo data loaded', 'A sample city across the whole app.')
                        navigate('/')
                      }
                      close()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft hover:bg-canvas"
                  >
                    <Sparkles className="h-4 w-4" /> {hasDemoData ? 'Remove demo data' : 'Load demo data'}
                  </button>
                  <button
                    onClick={() => {
                      resetDemoData()
                      toast.success('Data cleared', 'All reports and analyses removed from this browser.')
                      close()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft hover:bg-canvas"
                  >
                    <RotateCcw className="h-4 w-4" /> Clear all data
                  </button>
                  <button
                    onClick={() => {
                      resetForCurrentUser()
                      toast.info('Verification reset', 'You will be asked to verify again.')
                      close()
                      navigate('/verify')
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-soft hover:bg-canvas"
                  >
                    <ShieldCheck className="h-4 w-4" /> Reset identity verification
                  </button>
                  <button
                    onClick={() => {
                      void signOut()
                      close()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-danger hover:bg-danger-soft"
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  )
}
