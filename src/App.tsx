import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ThemeProvider } from '@/context/ThemeContext'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { KycProvider, useKyc } from '@/context/KycContext'
import { ProximityProvider } from '@/context/ProximityContext'
import { LocationProvider } from '@/context/LocationContext'
import { StoreProvider } from '@/data/store'
import { ToastProvider } from '@/context/ToastContext'
import { AppLayout } from '@/components/layout/AppLayout'
import { LogoMark } from '@/components/ui/Logo'
import Login from '@/pages/Login'
import VerifyIdentity from '@/pages/VerifyIdentity'
import Dashboard from '@/pages/Dashboard'
import Nearby from '@/pages/Nearby'
import LiveMap from '@/pages/LiveMap'
import WardAnalytics from '@/pages/WardAnalytics'
import ReviewQueue from '@/pages/ReviewQueue'
import Profile from '@/pages/Profile'
import Settings from '@/pages/Settings'
import ReportIssue from '@/pages/ReportIssue'
import ReportDetail from '@/pages/ReportDetail'
import TrafficDetection from '@/pages/TrafficDetection'
import TrafficDetail from '@/pages/TrafficDetail'
import EvidenceReports from '@/pages/EvidenceReports'
import History from '@/pages/History'
import NotFound from '@/pages/NotFound'

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas">
      <LogoMark className="h-11 w-11 animate-pulse text-navy" />
      <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
        Third Eye
      </p>
    </div>
  )
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullScreenLoader />
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  return <>{children}</>
}

/** Signed in, but must finish identity verification before using the app. */
function RequireVerified({ children }: { children: React.ReactNode }) {
  const { loading, verified } = useKyc()
  if (loading) return <FullScreenLoader />
  if (!verified) return <Navigate to="/verify" replace />
  return <>{children}</>
}

function RedirectIfAuthed({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <FullScreenLoader />
  if (user) return <Navigate to="/" replace />
  return <>{children}</>
}

function VerifyRoute() {
  const { loading, verified } = useKyc()
  if (loading) return <FullScreenLoader />
  if (verified) return <Navigate to="/" replace />
  return <VerifyIdentity />
}

function Shell() {
  return (
    <StoreProvider>
      <LocationProvider>
      <ProximityProvider>
      <Routes>
        <Route
          path="/login"
          element={
            <RedirectIfAuthed>
              <Login />
            </RedirectIfAuthed>
          }
        />
        <Route
          path="/verify"
          element={
            <RequireAuth>
              <VerifyRoute />
            </RequireAuth>
          }
        />
        <Route
          element={
            <RequireAuth>
              <RequireVerified>
                <AppLayout />
              </RequireVerified>
            </RequireAuth>
          }
        >
          <Route path="/" element={<Dashboard />} />
          <Route path="/nearby" element={<Nearby />} />
          <Route path="/map" element={<LiveMap />} />
          <Route path="/analytics" element={<WardAnalytics />} />
          <Route path="/review-queue" element={<ReviewQueue />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/report" element={<ReportIssue />} />
          <Route path="/reports/:id" element={<ReportDetail />} />
          <Route path="/traffic" element={<TrafficDetection />} />
          <Route path="/traffic/:id" element={<TrafficDetail />} />
          <Route path="/evidence" element={<EvidenceReports />} />
          <Route path="/history" element={<History />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      </ProximityProvider>
      </LocationProvider>
    </StoreProvider>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <KycProvider>
          <ToastProvider>
            <Shell />
          </ToastProvider>
        </KycProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}
