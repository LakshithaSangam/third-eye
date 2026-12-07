import { NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import { LogoMark } from '@/components/ui/Logo'
import { useLocality } from '@/context/LocationContext'
import { cn } from '@/lib/utils'
import { NAV } from './Sidebar'

/** each destination gets its own small icon animation on hover, so the dock feels hand-made rather than uniform */
const ICON_ANIM: Record<string, string> = {
  '/home': 'pop',
  '/': 'pop',
  '/report': 'wiggle',
  '/traffic': 'record',
  '/analytics': 'bob',
  '/review-queue': 'wiggle',
  '/evidence': 'nudge',
  '/history': 'spin-back',
  '/profile': 'bob',
  '/settings': 'gear',
}

const DISC =
  'group relative grid h-12 w-12 place-items-center rounded-full border border-white/10 bg-[#08120E]/80 backdrop-blur-xl ' +
  'shadow-[0_10px_28px_-10px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.06)] ' +
  'transition-[transform,background-color,box-shadow,border-color,color] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ' +
  'hover:scale-[1.14] hover:border-white/25 hover:bg-[#141b33]/90 hover:shadow-[0_14px_34px_-8px_rgb(var(--c-civic)/0.6),inset_0_1px_0_rgba(255,255,255,0.1)] ' +
  'active:scale-95 focus-visible:scale-[1.14] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-civic-bright'

/**
 * The desktop navigation: a column of individual floating round buttons. Every destination of the old sidebar is
 * here, in the same order, and each names itself in a tooltip on hover and on keyboard focus.
 * Each disc leans toward the cursor and its icon a little further (magnetic), plays its own tiny animation on hover,
 * and the active page wears an animated gradient that glides between destinations with a slow pulse around it.
 * (On a phone the labelled drawer is used.)
 */
export function FloatingDock() {
  const { officerView } = useLocality()
  const items = NAV.filter((item) => !item.dockHidden && (!item.officer || officerView))
  return (
    <nav aria-label="Main" className="flex flex-col items-center gap-2">
      <Entrance i={0}>
        <NavLink
          to="/home"
          end
          aria-label="Home"
          data-magnetic="0.3"
          data-ripple
          className={({ isActive }) =>
            cn(
              DISC,
              '!bg-[#F2EEEB] !border-white/20 hover:!bg-white',
              isActive && '!border-civic-bright/80 shadow-[0_0_0_2px_rgb(var(--c-civic-bright)/0.55),0_10px_28px_-6px_rgb(var(--c-civic)/0.85)]',
            )
          }
        >
          <span data-ripple-host className="absolute inset-0 overflow-hidden rounded-full" />
          <span data-mag-inner className="relative">
            <LogoMark className="h-7" />
          </span>
          <Tip>Home</Tip>
        </NavLink>
      </Entrance>
      {items.map((item, i) => (
        <Entrance key={item.to} i={i + 1}>
          <NavLink
            to={item.to}
            end={item.end}
            aria-label={item.label}
            data-magnetic="0.3"
            data-ripple
            className={({ isActive }) => cn(DISC, isActive ? 'border-transparent text-civic-on' : 'text-slate-400 hover:text-white')}
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span aria-hidden className="pointer-events-none absolute -inset-1 rounded-full border border-civic-bright/40 animate-ring-out" />
                )}
                <span data-ripple-host className="absolute inset-0 overflow-hidden rounded-full">
                  {isActive && (
                    <motion.span
                      layoutId="dock-active"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-[conic-gradient(from_210deg,rgb(var(--c-civic-bright)),rgb(var(--c-violet)),rgb(var(--c-civic)),rgb(var(--c-civic-bright)))] shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_0_0_1px_rgba(255,255,255,0.18),0_10px_28px_-6px_rgb(var(--c-civic)/0.85)]"
                    />
                  )}
                </span>
                <span data-mag-inner className="relative grid place-items-center">
                  <span data-anim={ICON_ANIM[item.to] ?? 'pop'} className="grid place-items-center">
                    <item.icon className="h-[21px] w-[21px]" strokeWidth={isActive ? 2.3 : 1.9} />
                  </span>
                </span>
                <Tip>{item.label}</Tip>
              </>
            )}
          </NavLink>
        </Entrance>
      ))}
      <Entrance i={items.length + 1}>
        <span
          className="group relative mt-1 grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-[#08120E]/70 backdrop-blur-xl"
          role="img"
          aria-label="All services running"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ring-out rounded-full bg-emerald/70" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald" />
          </span>
          <Tip>All services running</Tip>
        </span>
      </Entrance>
    </nav>
  )
}

/** the buttons float in one after another the first time the dock appears */
function Entrance({ i, children }: { i: number; children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -22, scale: 0.8 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      transition={{ delay: 0.05 + i * 0.045, type: 'spring', stiffness: 380, damping: 26 }}
    >
      {children}
    </motion.div>
  )
}

function Tip({ children }: { children: string }) {
  return (
    <span
      role="tooltip"
      className={cn(
        'pointer-events-none absolute left-full top-1/2 z-50 ml-4 origin-left -translate-x-2 -translate-y-1/2 scale-90 whitespace-nowrap rounded-xl bg-[#08120E] px-3.5 py-2 text-[12.5px] font-medium text-white opacity-0',
        'shadow-[0_10px_30px_-8px_rgba(0,0,0,0.6)] ring-1 ring-white/10 transition duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)]',
        'group-hover:translate-x-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:scale-100 group-focus-visible:opacity-100',
      )}
    >
      {children}
    </span>
  )
}
