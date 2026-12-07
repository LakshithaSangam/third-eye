import { useAuth } from '@/context/AuthContext'
import { cloudDataEnabled } from '@/lib/firebase'

/**
 * Demo controls (load a sample city, simulate neighbours, simulate a walk or drive) are for the one-tap demo account and
 * for local builds with no shared database. A real account on the shared database never sees them, so sample records
 * cannot mix with real ones.
 */
export function useDemoTools(): boolean {
  const { user } = useAuth()
  return !cloudDataEnabled || user?.provider === 'demo'
}
