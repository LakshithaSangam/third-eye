import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { SidebarContent } from './Sidebar'
import { FloatingDock } from './FloatingDock'
import { TopBar } from './TopBar'
import { ProximityAlerts } from '@/components/ProximityAlerts'
import { DemoModeBar } from '@/components/ui/DemoModeBar'
import { useDemoTools } from '@/lib/useDemoTools'
import { RevealRoot } from '@/components/fx/RevealRoot'
import { cn } from '@/lib/utils'

export function AppLayout() {
  const demoTools = useDemoTools()
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  // the home screen is the map, so it fills the window instead of sitting in a padded page
  const immersive = location.pathname === '/'

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  return (
    <div className="min-h-screen bg-canvas">
      {/* Desktop: a floating dock of round buttons. Phones and tablets use the labelled drawer below. */}
      <aside className="fixed left-4 top-1/2 z-[80] hidden -translate-y-1/2 lg:block">
        <FloatingDock />
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-[90] bg-black/55 backdrop-blur-sm lg:hidden"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              className="fixed inset-y-0 left-0 z-[95] w-72 border-r border-line bg-paper shadow-float lg:hidden"
            >
              <SidebarContent onNavigate={() => setMobileOpen(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <ProximityAlerts />

      {/* the home screen: the map fills the whole window, and the top bar and dock float over it */}
      <div className={cn(immersive ? 'relative flex h-[100dvh] flex-col' : 'lg:pl-[88px]')}>
        <TopBar onOpenSidebar={() => setMobileOpen(true)} floating={immersive} />
        <main className={immersive ? 'relative min-h-0 flex-1' : 'mx-auto w-full max-w-6xl overflow-x-clip px-4 py-6 sm:px-6 sm:py-8'}>
          {!immersive && demoTools && <DemoModeBar />}
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              className={immersive ? 'h-full' : undefined}
              initial={{ opacity: 0, y: 14, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, y: -8, transition: { duration: 0.14, ease: 'easeIn' } }}
            >
              {immersive ? (
                <Outlet />
              ) : (
                <RevealRoot>
                  <Outlet />
                </RevealRoot>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}
