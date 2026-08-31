import { useCallback } from 'react'
import { useStore } from '@/data/store'
import { useAuth } from '@/context/AuthContext'
import { useLocality } from '@/context/LocationContext'
import { DEFAULT_LOCALITY } from '@/lib/localities'

/**
 * Load or remove the bundled "sample city".
 *
 * Loading also pins the current locality to the demo home town, so every
 * locality-scoped view (Nearby, the radar map, the community feed) lights up
 * wherever the user actually is. Removing unpins it and returns to live GPS.
 */
export function useDemoData() {
  const { hasDemoData, loadDemoData, removeDemoData } = useStore()
  const { user } = useAuth()
  const { setLocality } = useLocality()

  const load = useCallback(() => {
    loadDemoData(user ? { name: user.name, email: user.email } : undefined)
    setLocality(DEFAULT_LOCALITY.id)
  }, [loadDemoData, user, setLocality])

  const remove = useCallback(() => {
    removeDemoData()
    setLocality(null)
  }, [removeDemoData, setLocality])

  return { hasDemoData, load, remove }
}
