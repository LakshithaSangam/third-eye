import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { FxEngine } from '@/components/fx/FxEngine'
import { SplashScreen } from '@/components/ui/SplashScreen'
import { IdleScreensaver } from '@/components/ui/IdleScreensaver'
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

// Every page except the sign-in screen loads on demand, so the first paint ships far less JavaScript.
const VerifyIdentity = lazy(() => import('@/pages/VerifyIdentity'))
const Home = lazy(() => import('@/pages/Home'))
const Nearby = lazy(() => import('@/pages/Nearby'))
const WardAnalytics = lazy(() => import('@/pages/WardAnalytics'))
const ReviewQueue = lazy(() => import('@/pages/ReviewQueue'))
const Profile = lazy(() => import('@/pages/Profile'))
const Settings = lazy(() => import('@/pages/Settings'))
const ReportIssue = lazy(() => import('@/pages/ReportIssue'))
const ReportDetail = lazy(() => import('@/pages/ReportDetail'))
const TrafficDetection = lazy(() => import('@/pages/TrafficDetection'))
const TrafficDetail = lazy(() => import('@/pages/TrafficDetail'))
const EvidenceReports = lazy(() => import('@/pages/EvidenceReports'))
const History = lazy(() => import('@/pages/History'))
const NotFound = lazy(() => import('@/pages/NotFound'))

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas">
      <LogoMark className="h-14 animate-pulse" />
      <p className="text-[12px] font-semibold text-ink-faint">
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

/** Anyone signed in can look around. Actions that create records (a report, a traffic check) need a verified person. */
function RequireVerified({ children }: { children: React.ReactNode }) {
  const { loading, verified } = useKyc()
  const location = useLocation()
  if (loading) return <FullScreenLoader />
  if (!verified) return <Navigate to="/verify" state={{ from: location.pathname }} replace />
  return <>{children}</>
}

function RedirectIfAuthed({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <FullScreenLoader />
  if (user) return <Navigate to="/home" replace />
  return <>{children}</>
}

function VerifyRoute() {
  const { loading, verified } = useKyc()
  const location = useLocation()
  if (loading) return <FullScreenLoader />
  const st = location.state as { from?: string; manual?: boolean } | null
  if (verified) return <Navigate to={st?.from ?? '/home'} replace />
  // a reload, a bookmark or a restored tab arrives here with no reason attached: start on the home screen instead
  if (!st) return <Navigate to="/home" replace />
  return <VerifyIdentity />
}

function Shell() {
  return (
    <StoreProvider>
      <LocationProvider>
      <ProximityProvider>
      <Suspense fallback={<FullScreenLoader />}>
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
              <AppLayout />
            </RequireAuth>
          }
        >
          {/* Home is the landing page; the map lives at "/", so old bookmarks and installed shortcuts still land on it */}
          <Route path="/home" element={<Home />} />
          <Route path="/" element={<Nearby />} />
          <Route path="/nearby" element={<Navigate to="/" replace />} />
          <Route path="/map" element={<Navigate to="/" replace />} />
          <Route path="/analytics" element={<WardAnalytics />} />
          <Route path="/review-queue" element={<ReviewQueue />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/report" element={<RequireVerified><ReportIssue /></RequireVerified>} />
          <Route path="/reports/:id" element={<ReportDetail />} />
          <Route path="/traffic" element={<RequireVerified><TrafficDetection /></RequireVerified>} />
          <Route path="/traffic/:id" element={<TrafficDetail />} />
          <Route path="/evidence" element={<EvidenceReports />} />
          <Route path="/history" element={<History />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      </Suspense>
      </ProximityProvider>
      </LocationProvider>
    </StoreProvider>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <KycProvider>
            <ToastProvider>
              <Shell />
              <FxEngine />
              <SplashScreen />
              <IdleScreensaver />
            </ToastProvider>
          </KycProvider>
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  )
}
