import { NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  BarChart3,
  FileCheck2,
  FilePlus2,
  History as HistoryIcon,
  House,
  Map as MapIcon,
  Settings as SettingsIcon,
  ShieldQuestion,
  UserRound,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { LogoMark, Wordmark } from '@/components/ui/Logo'
import { useLocality } from '@/context/LocationContext'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  /** only shown when the municipal / officer view is enabled */
  officer?: boolean
  /** left out of the desktop dock, where the logo already goes there */
  dockHidden?: boolean
}

export const NAV: NavItem[] = [
  { to: '/home', label: 'Home', icon: House, end: true, dockHidden: true },
  { to: '/', label: 'Map', icon: MapIcon, end: true },
  { to: '/report', label: 'Report a Civic Issue', icon: FilePlus2 },
  { to: '/traffic', label: 'Report a Traffic Violation', icon: Video },
  { to: '/analytics', label: 'Ward Analytics', icon: BarChart3, officer: true },
  { to: '/review-queue', label: 'Review Queue', icon: ShieldQuestion, officer: true },
  { to: '/evidence', label: 'Evidence Reports', icon: FileCheck2 },
  { to: '/history', label: 'History', icon: HistoryIcon },
  { to: '/profile', label: 'My Profile', icon: UserRound },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
]

/** `rail` shows only the icons, so a full-screen page such as the Home map keeps most of the width. */
export function SidebarContent({ onNavigate, rail = false }: { onNavigate?: () => void; rail?: boolean }) {
  const { officerView } = useLocality()
  const nav = NAV.filter((item) => !item.officer || officerView)
  return (
    <div className="flex h-full flex-col bg-paper">
      <div className={cn('flex h-16 items-center', rail ? 'justify-center' : 'px-5')}>
        <NavLink to="/home" onClick={onNavigate} aria-label="Third Eye home" className="rounded-lg outline-offset-4">
          {rail ? <LogoMark className="h-7" /> : <Wordmark />}
        </NavLink>
      </div>

      <nav className={cn('min-h-0 flex-1 space-y-1 overflow-y-auto py-3', rail ? 'px-2' : 'px-3')}>
        {!rail && <p className="eyebrow px-3 pb-2">Menu</p>}
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            title={rail ? item.label : undefined}
            aria-label={rail ? item.label : undefined}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center rounded-xl text-[13.5px] font-semibold transition-colors duration-200',
                rail ? 'h-11 justify-center' : 'gap-3 px-3 py-2.5',
                isActive
                  ? 'bg-civic-50 text-civic-600'
                  : 'text-ink-soft hover:bg-canvas hover:text-ink',
              )
            }
          >
            {({ isActive }) =>
              rail ? (
                <item.icon className={cn('h-[18px] w-[18px]', isActive ? 'text-civic' : 'text-ink-faint group-hover:text-navy')} strokeWidth={2} />
              ) : (
              <>
                {isActive && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-civic"
                  />
                )}
                <span className={cn('grid h-5 w-5 shrink-0 place-items-center', isActive ? 'text-civic' : 'text-ink-faint group-hover:text-ink-soft')}>
                  <item.icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.2 : 1.9} />
                </span>
                {item.label}
              </>
              )
            }
          </NavLink>
        ))}
      </nav>

      <div className={cn('p-3', rail && 'hidden')}>
        <div className="flex items-center gap-2.5 rounded-xl bg-canvas px-3.5 py-3">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald/70 animate-ring-out" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald" />
          </span>
          <span className="min-w-0">
            <span className="block text-[12.5px] font-semibold leading-tight text-ink">All services running</span>
            <span className="block text-[11.5px] leading-tight text-ink-faint">Photo, ID and vehicle checks</span>
          </span>
        </div>
      </div>
    </div>
  )
}
