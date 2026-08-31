import { NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  BarChart3,
  FileCheck2,
  FilePlus2,
  LayoutDashboard,
  History as HistoryIcon,
  Map as MapIcon,
  Navigation,
  Settings as SettingsIcon,
  ShieldQuestion,
  UserRound,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { Wordmark } from '@/components/ui/Logo'
import { useLocality } from '@/context/LocationContext'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  /** only shown when the municipal / officer view is enabled */
  officer?: boolean
}

const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/map', label: 'Live Civic Map', icon: MapIcon },
  { to: '/nearby', label: 'Nearby', icon: Navigation },
  { to: '/report', label: 'Report a Civic Issue', icon: FilePlus2 },
  { to: '/traffic', label: 'Report a Traffic Violation', icon: Video },
  { to: '/analytics', label: 'Ward Analytics', icon: BarChart3, officer: true },
  { to: '/review-queue', label: 'Review Queue', icon: ShieldQuestion, officer: true },
  { to: '/evidence', label: 'Evidence Reports', icon: FileCheck2 },
  { to: '/history', label: 'History', icon: HistoryIcon },
  { to: '/profile', label: 'My Profile', icon: UserRound },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
]

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { officerView } = useLocality()
  const nav = NAV.filter((item) => !item.officer || officerView)
  return (
    <div className="flex h-full flex-col bg-paper">
      <div className="flex h-16 items-center border-b border-line px-5">
        <Wordmark />
      </div>

      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        <p className="eyebrow px-2.5 pb-2">Workspace</p>
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-[13px] font-semibold transition-colors',
                isActive
                  ? 'bg-civic-50 text-navy'
                  : 'text-ink-soft hover:bg-canvas hover:text-navy',
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute left-0 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-r bg-civic"
                  />
                )}
                {/* location-node marker */}
                <span
                  className={cn(
                    'grid h-4 w-4 shrink-0 place-items-center',
                    isActive ? 'text-civic' : 'text-ink-faint',
                  )}
                >
                  {isActive ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-current ring-2 ring-civic/25" />
                  ) : (
                    <item.icon className="h-[15px] w-[15px]" strokeWidth={2} />
                  )}
                </span>
                {item.label}
                {isActive && (
                  <span className="ml-auto font-mono text-[10px] font-bold text-civic/70">•</span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <div className="relative overflow-hidden rounded-lg border border-line bg-canvas px-3 py-2.5">
          <div className="flex items-center gap-2">
            {/* aperture pulse */}
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald/70 animate-ring-out" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald ring-2 ring-emerald/20" />
            </span>
            <span className="text-[11.5px] font-bold text-ink">Detection services online</span>
          </div>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
            Vision · Verify · Vehicles · nominal
          </p>
          <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-line">
            <div className="flow-line h-full w-full opacity-70" />
          </div>
        </div>
      </div>
    </div>
  )
}
