import { useEffect, useState } from 'react'

/**
 * What the BROWSER currently says about sharing location with this site.
 *  granted: allowed, no question will be asked
 *  prompt:  not decided yet, the browser will ask when we request it
 *  denied:  blocked. A page cannot change this, only the person can, in the address bar's site settings.
 *  unknown: this browser does not report it
 *
 * It updates live, so when someone flips the setting the page can react without a reload.
 */
export type GeoPermission = 'granted' | 'prompt' | 'denied' | 'unknown'

export function useGeoPermission(): GeoPermission {
  const [state, setState] = useState<GeoPermission>('unknown')

  useEffect(() => {
    let status: PermissionStatus | null = null
    let cancelled = false
    const read = () => status && !cancelled && setState(status.state as GeoPermission)
    try {
      if (!navigator.permissions?.query) return
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((s) => {
          if (cancelled) return
          status = s
          read()
          s.addEventListener('change', read)
        })
        .catch(() => {
          /* not supported: stay unknown */
        })
    } catch {
      /* ignore */
    }
    return () => {
      cancelled = true
      status?.removeEventListener('change', read)
    }
  }, [])

  return state
}
