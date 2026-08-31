import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Sparkles, TriangleAlert, X } from 'lucide-react'
import { useToast } from '@/context/ToastContext'
import { useDemoData } from '@/lib/useDemoData'
import { cn } from '@/lib/utils'

const DISMISS_KEY = 'thirdeye:demobar:dismissed'

/**
 * A persistent select / deselect control for the sample-city demo data, shown on
 * every page. When demo data is active it stays visible as a reminder; when it
 * is not, it offers to load it, with a short warning first.
 */
export function DemoModeBar() {
  const { hasDemoData, load: loadDemo, remove: removeDemo } = useDemoData()
  const toast = useToast()
  const { pathname } = useLocation()

  const [confirming, setConfirming] = useState(false)
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      return false
    }
  })

  const dismiss = () => {
    setDismissed(true)
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* ignore */
    }
  }

  const load = () => {
    loadDemo()
    setConfirming(false)
    toast.success(
      'Demo data loaded',
      'Every page, including Nearby, the Live Map and Ward Analytics, is now showing the sample city.',
    )
  }

  const remove = () => {
    removeDemo()
    toast.info('Demo data removed', 'Every page is back to just your own reports.')
  }

  // ── demo is active: a standing reminder + a deselect control ──────────────
  if (hasDemoData) {
    return (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-panel border border-civic/30 bg-civic-50/60 px-4 py-2.5">
        <p className="flex items-center gap-2 text-[12px] font-semibold text-civic-600">
          <Sparkles className="h-3.5 w-3.5" />
          Demo data is active. This and every other page is showing the sample city.
        </p>
        <button
          onClick={remove}
          className="rounded-lg border border-civic/30 bg-paper px-2.5 py-1 text-[11.5px] font-semibold text-civic-600 transition hover:border-danger hover:text-danger"
        >
          Remove demo data
        </button>
      </div>
    )
  }

  // the Dashboard has its own richer first-run prompt — don't double up there
  if (pathname === '/' || dismissed) return null

  // ── warning shown after the user chooses to load ─────────────────────────
  if (confirming) {
    return (
      <div className="mb-5 rounded-panel border border-amber/40 bg-amber-soft/60 px-4 py-3">
        <p className="flex items-start gap-2 text-[12.5px] font-semibold text-amber-ink">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          This loads a sample city across every page, including Nearby, the Live Map, Ward Analytics, Evidence
          Reports and History. Your own reports are kept and come back when you remove it.
        </p>
        <div className="mt-2.5 flex gap-2">
          <button
            onClick={load}
            className="rounded-lg bg-civic px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-civic-600"
          >
            Load demo data
          </button>
          <button
            onClick={() => setConfirming(false)}
            className="rounded-lg border border-line bg-paper px-3 py-1.5 text-[12px] font-semibold text-ink-soft transition hover:border-ink-faint"
          >
            Cancel
          </button>
        </div>
      </div>
    )
  }

  // ── idle prompt ─────────────────────────────────────────────────────────
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-panel border border-line bg-paper px-4 py-2">
      <p className="flex items-center gap-2 text-[12px] text-ink-soft">
        <Sparkles className="h-3.5 w-3.5 text-civic" />
        Exploring Third Eye? Load a sample city to see every page populated.
      </p>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setConfirming(true)}
          className="rounded-lg bg-civic px-2.5 py-1 text-[11.5px] font-semibold text-white transition hover:bg-civic-600"
        >
          Load demo data
        </button>
        <button
          onClick={dismiss}
          aria-label="Dismiss"
          className={cn('rounded-md p-1 text-ink-faint transition hover:text-ink')}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
