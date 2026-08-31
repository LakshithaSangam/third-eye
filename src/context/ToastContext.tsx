import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type ToastTone = 'success' | 'info' | 'error'
interface Toast {
  id: string
  tone: ToastTone
  title: string
  message?: string
}

interface ToastValue {
  push: (t: Omit<Toast, 'id'>) => void
  success: (title: string, message?: string) => void
  info: (title: string, message?: string) => void
  error: (title: string, message?: string) => void
}

const ToastContext = createContext<ToastValue | null>(null)

const ICON: Record<ToastTone, typeof Info> = {
  success: CheckCircle2,
  info: Info,
  error: TriangleAlert,
}
const ACCENT: Record<ToastTone, string> = {
  success: 'text-emerald',
  info: 'text-civic',
  error: 'text-danger',
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const remove = useCallback((id: string) => {
    setToasts((t) => t.filter((x) => x.id !== id))
  }, [])

  const push = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const id = Math.random().toString(36).slice(2)
      setToasts((cur) => [...cur, { ...t, id }])
      setTimeout(() => remove(id), 4800)
    },
    [remove],
  )

  const value = useMemo<ToastValue>(
    () => ({
      push,
      success: (title, message) => push({ tone: 'success', title, message }),
      info: (title, message) => push({ tone: 'info', title, message }),
      error: (title, message) => push({ tone: 'error', title, message }),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[min(92vw,360px)] flex-col gap-2.5">
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const Icon = ICON[t.tone]
            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 40, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                className="pointer-events-auto flex items-start gap-3 rounded-card border border-line bg-paper p-3.5 shadow-float"
              >
                <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', ACCENT[t.tone])} strokeWidth={2.2} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-ink">{t.title}</p>
                  {t.message && <p className="mt-0.5 text-[12.5px] text-ink-soft">{t.message}</p>}
                </div>
                <button
                  onClick={() => remove(t.id)}
                  className="rounded-md p-1 text-ink-faint transition hover:bg-canvas hover:text-ink"
                  aria-label="Dismiss"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within <ToastProvider>')
  return ctx
}
