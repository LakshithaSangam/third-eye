import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, ListFilter } from 'lucide-react'
import type { IssueCategory } from '@/types'
import { CATEGORY_META, CATEGORY_ORDER } from '@/lib/catalog'
import { ICONS, ICON_HEX, iconKeyForReport } from '@/lib/issueIcons'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/Switch'

export type CategoryFilter = IssueCategory | 'all'

/**
 * One button that holds what used to be a long row of chips: which kind of issue to show, plus the
 * two "also draw" switches. The map stays the thing you look at, not the toolbar.
 */
export function CategoryMenu({
  value,
  onChange,
  counts,
  showResolved,
  onShowResolved,
  showZones,
  onShowZones,
}: {
  value: CategoryFilter
  onChange: (c: CategoryFilter) => void
  counts: Map<IssueCategory, number>
  showResolved: boolean
  onShowResolved: (v: boolean) => void
  showZones: boolean
  onShowZones: (v: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const total = [...counts.values()].reduce((a, b) => a + b, 0)
  const cats = CATEGORY_ORDER.filter((c) => (counts.get(c) ?? 0) > 0 || value === c)
  const label = value === 'all' ? 'All issues' : CATEGORY_META[value].label
  const pick = (c: CategoryFilter) => {
    onChange(c)
    setOpen(false)
  }

  return (
    <div ref={box} className="relative shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-pill border px-3 py-1.5 text-[12px] font-semibold transition',
          value !== 'all' ? 'border-navy bg-navy text-canvas' : 'border-line bg-paper text-ink hover:border-ink-faint',
        )}
      >
        <ListFilter className="h-3.5 w-3.5" />
        {label}
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-[60] mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-paper shadow-xl">
          <ul role="listbox" aria-label="Kind of issue" className="max-h-[320px] overflow-y-auto p-1.5">
            <Option selected={value === 'all'} onClick={() => pick('all')} count={total}>
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-canvas text-ink-soft">
                <ListFilter className="h-3.5 w-3.5" />
              </span>
              All issues
            </Option>
            {cats.map((c) => {
              const key = iconKeyForReport({ category: c, safetyKind: undefined })
              const Icon = ICONS[key]
              return (
                <Option key={c} selected={value === c} onClick={() => pick(c)} count={counts.get(c) ?? 0}>
                  <span className="flex h-6 w-6 items-center justify-center rounded-md text-white" style={{ background: ICON_HEX[key] }}>
                    <Icon className="h-3.5 w-3.5" strokeWidth={2.3} />
                  </span>
                  {CATEGORY_META[c].label}
                </Option>
              )
            })}
          </ul>
          <div className="space-y-2.5 border-t border-line bg-canvas/60 px-3.5 py-3">
            <label className="flex items-center justify-between text-[12.5px] font-semibold text-ink">
              Resolved
              <Switch on={showResolved} onChange={onShowResolved} label="Show resolved issues" size="sm" />
            </label>
            <label className="flex items-center justify-between text-[12.5px] font-semibold text-ink">
              Area warnings
              <Switch on={showZones} onChange={onShowZones} label="Show area warnings" size="sm" />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}

function Option({
  selected,
  onClick,
  count,
  children,
}: {
  selected: boolean
  onClick: () => void
  count: number
  children: React.ReactNode
}) {
  return (
    <li role="option" aria-selected={selected}>
      <button
        onClick={onClick}
        className={cn(
          'flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[12.5px] font-semibold transition',
          selected ? 'bg-civic-50 text-civic-600' : 'text-ink hover:bg-canvas',
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2.5">{children}</span>
        <span className="font-mono text-[11px] tabular-nums text-ink-faint">{count}</span>
        {selected && <Check className="h-3.5 w-3.5" />}
      </button>
    </li>
  )
}
