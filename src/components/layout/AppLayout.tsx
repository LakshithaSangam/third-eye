import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { SidebarContent } from './Sidebar'
import { TopBar } from './TopBar'
import { ProximityAlerts } from '@/components/ProximityAlerts'
import { DemoModeBar } from '@/components/ui/DemoModeBar'

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  return (
    <div className="min-h-screen bg-canvas">
      {/* signature: a faint aperture surveying the frame, bottom-right */}
      <svg
        aria-hidden
        className="pointer-events-none fixed -bottom-40 -right-40 z-0 h-[520px] w-[520px] text-navy/[0.04]"
        viewBox="0 0 200 200"
      >
        <circle cx="100" cy="100" r="94" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="66" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="38" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M100 2 V22 M100 178 V198 M2 100 H22 M178 100 H198" stroke="currentColor" strokeWidth="1.5" />
      </svg>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-line bg-paper lg:block">
        <SidebarContent />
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
              className="fixed inset-0 z-40 bg-navy-900/40 lg:hidden"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-line bg-paper lg:hidden"
            >
              <SidebarContent onNavigate={() => setMobileOpen(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <ProximityAlerts />

      <div className="lg:pl-64">
        <TopBar onOpenSidebar={() => setMobileOpen(true)} />
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <DemoModeBar />
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}
