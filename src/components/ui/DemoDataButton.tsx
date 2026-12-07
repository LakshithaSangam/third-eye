import { useNavigate } from 'react-router-dom'
import { Sparkles, Trash2 } from 'lucide-react'
import { useToast } from '@/context/ToastContext'
import { useDemoData } from '@/lib/useDemoData'
import { cn } from '@/lib/utils'
import { useDemoTools } from '@/lib/useDemoTools'

/**
 * One-tap loader for the bundled "sample city": realistic reports, traffic
 * analyses, evidence packs and verifications so every page has something to
 * show. Flips to a remove action once demo data is present.
 */
export function DemoDataButton(props: { size?: 'sm' | 'md'; className?: string; onLoaded?: () => void }) {
  return useDemoTools() ? <DemoDataButtonInner {...props} /> : null
}

function DemoDataButtonInner({
  size = 'md',
  className,
  onLoaded,
}: {
  size?: 'sm' | 'md'
  className?: string
  onLoaded?: () => void
}) {
  const { hasDemoData, load, remove } = useDemoData()
  const toast = useToast()
  const navigate = useNavigate()

  const pad = size === 'sm' ? 'px-2.5 py-1.5 text-[11.5px]' : 'px-3.5 py-2 text-[12.5px]'

  if (hasDemoData) {
    return (
      <button
        onClick={() => {
          remove()
          toast.info('Demo data removed', 'Your account is back to just your own reports.')
        }}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper font-semibold text-ink-soft transition hover:border-danger hover:text-danger',
          pad,
          className,
        )}
      >
        <Trash2 className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} /> Remove demo data
      </button>
    )
  }

  return (
    <button
      onClick={() => {
        load()
        toast.success('Demo data loaded', 'A sample city with reports, traffic analyses and evidence packs.')
        onLoaded?.()
        navigate('/')
      }}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg bg-civic font-semibold text-civic-on shadow-sm ring-1 ring-inset ring-white/10 transition hover:bg-civic-bright',
        pad,
        className,
      )}
    >
      <Sparkles className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} /> Load demo data
    </button>
  )
}
