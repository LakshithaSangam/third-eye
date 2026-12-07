import { useEffect, useRef, useState } from 'react'
import { BellOff, BellRing, Car, ChevronUp, Crosshair, Footprints, Lock, Megaphone, Vibrate, Volume2, VolumeX } from 'lucide-react'
import { ALERT_DISTANCES_M, useProximity } from '@/context/ProximityContext'
import { TOPIC_META, TOPIC_ORDER } from '@/lib/alertTopics'
import { ICONS, type IconKey } from '@/lib/issueIcons'
import { formatDistance } from '@/lib/geo'
import { isNightNow } from '@/lib/areaWarnings'
import type { GeoPoint } from '@/types'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/Switch'
import { useDemoTools } from '@/lib/useDemoTools'

const fmtDistance = (m: number) => (m >= 1000 ? `${+(m / 1000).toFixed(2)} km` : `${m} m`)

export type LocationState = 'live' | 'finding' | 'needs' | 'blocked'

/** One thing that is inside the alert distance right now. */
export interface InRangeItem {
  id: string
  icon: IconKey
  hex: string
  title: string
  /** what kind of thing, in a few words */
  sub: string
  km: number
  /** compass direction from the user, when known */
  dir?: string
  urgent?: boolean
  onClick: () => void
}

const DOCK_KEY = 'thirdeye:alertsdock:v2'
const readDockOpen = () => {
  try {
    return localStorage.getItem(DOCK_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Everything about being warned in time, and nothing else: the master switch, what is near you, how
 * far ahead, how an alert reaches you, and what about.
 *
 * `dock` is the wide strip under the map on a desktop. `stack` is the same content in one narrow
 * column, for the phone bottom sheet.
 */
export function AlertsPanel({
  layout = 'stack',
  status,
  locationState,
  locationNote,
  onEnableLocation,
  simOrigin,
  simBlocked,
  simElsewhere,
  inRange,
  nothingNear,
}: {
  layout?: 'stack' | 'dock'
  /** one plain line describing what alerts are doing right now */
  status: string
  locationState: LocationState
  /** what went wrong with location, if anything */
  locationNote?: string | null
  onEnableLocation: () => void
  /** where a simulated walk or drive starts */
  simOrigin: GeoPoint
  /** nothing is reported near enough for a simulation to pass anything */
  simBlocked: boolean
  /** offered when `simBlocked`: run the simulation at the nearest reported place instead */
  simElsewhere?: { place: string; run: () => void }
  /** open issues and risky areas inside the alert distance, nearest first */
  inRange: InRangeItem[]
  /** when nothing is in range: the closest thing that is reported, and a way to look at it */
  nothingNear?: { place: string; km: number; show: () => void } | null
}) {
  const demoTools = useDemoTools()
  const px = useProximity()
  const [customOpen, setCustomOpen] = useState(false)
  const [dockOpen, setDockOpen] = useState(readDockOpen)
  const dockRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!dockOpen || layout !== 'dock') return
    const away = (e: PointerEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) setDockOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setDockOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [dockOpen, layout])
  const isPreset = ALERT_DISTANCES_M.includes(px.alertRadiusM)
  const customActive = customOpen || !isPreset
  const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator
  const soundOn = px.sound !== 'off'
  const on = px.enabled
  const dock = layout === 'dock'
  const shown = inRange.slice(0, dock ? 3 : 4)

  const toggleDock = () =>
    setDockOpen((o) => {
      try {
        localStorage.setItem(DOCK_KEY, o ? '0' : '1')
      } catch {
        /* ignore */
      }
      return !o
    })

  // ───────────── the pieces. `stack` and `dock` lay the same pieces out differently ─────────────

  const header = (
    <div className="flex items-center gap-3">
      <span
        className={cn(
          'relative flex shrink-0 items-center justify-center rounded-xl',
          dock ? 'h-9 w-9' : 'h-10 w-10',
          on ? 'bg-civic text-civic-on' : 'bg-canvas text-ink-soft',
        )}
      >
        {on ? <BellRing className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
        {on && px.tracking && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 animate-pulse rounded-full border-2 border-paper bg-emerald" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-extrabold text-ink">Alerts {on ? 'on' : 'off'}</p>
        <p className="truncate text-[12px] text-ink-soft" title={status}>
          {status}
        </p>
      </div>
      <Switch on={on} onChange={(next) => (next ? void px.arm() : px.disarm())} label="Turn alerts on or off" />
      {dock && (
        <button
          onClick={toggleDock}
          aria-expanded={dockOpen}
          aria-label={dockOpen ? 'Hide alert settings' : 'Show alert settings'}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-line bg-paper px-2.5 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
        >
          Settings <ChevronUp className={cn('h-3.5 w-3.5 transition-transform', dockOpen && 'rotate-180')} />
        </button>
      )}
    </div>
  )

  const locationWarn =
    on && locationState !== 'live' ? (
      <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-amber-soft/70 px-3 py-2">
        <Crosshair className="mt-0.5 h-4 w-4 shrink-0 text-amber-ink" />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold leading-snug text-amber-ink">
            {locationState === 'finding' ? 'Finding your location…' : locationState === 'blocked' ? 'Location is blocked' : 'Alerts need your location'}
          </p>
          {locationNote && <p className="mt-0.5 text-[11.5px] text-amber-ink/90">{locationNote}</p>}
          {locationState !== 'finding' && (
            <button onClick={onEnableLocation} className="mt-1 text-[12px] font-bold text-civic hover:underline">
              {locationState === 'blocked' ? 'Try again' : 'Allow location'}
            </button>
          )}
        </div>
      </div>
    ) : null

  const nearBody =
    inRange.length === 0 ? (
      <p className="rounded-xl bg-canvas px-3 py-2.5 text-[12px] leading-relaxed text-ink-soft">
        Nothing here.
        {nothingNear && (
          <>
            {' '}
            Closest is {formatDistance(nothingNear.km)} away.{' '}
            <button onClick={nothingNear.show} className="font-semibold text-civic hover:underline">
              Show
            </button>
          </>
        )}
      </p>
    ) : (
      <ul className="space-y-1.5">
        {shown.map((it) => {
          const Icon = ICONS[it.icon]
          return (
            <li key={it.id}>
              <button
                onClick={it.onClick}
                className="flex w-full items-center gap-2.5 rounded-xl bg-canvas px-2.5 py-2 text-left transition hover:bg-civic-50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: it.hex }}>
                  <Icon className="h-4 w-4" strokeWidth={2.3} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">{it.title}</span>
                <span className="shrink-0 font-mono text-[11.5px] font-bold tabular-nums text-ink-soft">
                  {it.km === 0 ? 'here' : formatDistance(it.km)}
                </span>
              </button>
            </li>
          )
        })}
        {inRange.length > shown.length && <li className="px-1 pt-0.5 text-[11.5px] text-ink-faint">+{inRange.length - shown.length} more</li>}
      </ul>
    )

  const nearTitle = { title: 'Near you', badge: inRange.length || undefined, note: `within ${fmtDistance(px.effectiveRadiusM)}` }

  const distanceBody = (
    <>
      <div className="flex flex-wrap gap-1.5">
        {ALERT_DISTANCES_M.map((m) => {
          const active = !customActive && px.alertRadiusM === m
          return (
            <button
              key={m}
              onClick={() => {
                setCustomOpen(false)
                px.setAlertRadius(m)
              }}
              aria-pressed={active}
              className={cn(
                'rounded-lg border px-2.5 py-1.5 font-mono text-[12px] font-bold transition',
                active ? 'border-civic bg-civic text-civic-on' : 'border-line bg-paper text-ink-soft hover:border-civic hover:text-civic',
              )}
            >
              {fmtDistance(m)}
            </button>
          )
        })}
        <button
          onClick={() => setCustomOpen(true)}
          aria-pressed={customActive}
          className={cn(
            'rounded-lg border px-2.5 py-1.5 text-[12px] font-bold transition',
            customActive ? 'border-civic bg-civic text-civic-on' : 'border-line bg-paper text-ink-soft hover:border-civic hover:text-civic',
          )}
        >
          Custom
        </button>
      </div>
      {customActive && (
        <div className="mt-3 rounded-xl bg-canvas px-3 py-2.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-semibold text-ink-soft">Within</span>
            <span className="font-mono font-bold text-civic">{fmtDistance(px.alertRadiusM)}</span>
          </div>
          <input
            type="range"
            min={100}
            max={3000}
            step={50}
            value={px.alertRadiusM}
            onChange={(e) => px.setAlertRadius(Number(e.target.value))}
            aria-label="Custom alert distance"
            className="mt-2 w-full accent-[#1A73E8]"
          />
          <div className="flex justify-between font-mono text-[10px] text-ink-faint">
            <span>100 m</span>
            <span>3 km</span>
          </div>
        </div>
      )}
    </>
  )
  const distanceNote = px.motion.mode === 'driving' && px.effectiveRadiusM > px.alertRadiusM ? `widened to ${fmtDistance(px.effectiveRadiusM)}` : undefined

  const howBody = (
    <>
      <Row
        icon={soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        title="Sound"
        control={<Switch on={soundOn} onChange={px.setSoundOn} label="Notification sound" size="sm" />}
      />
      {soundOn && (
        <div className="flex items-center gap-2 pb-1 pl-11">
          <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5" role="radiogroup" aria-label="Volume">
            {(['soft', 'normal', 'loud'] as const).map((v) => (
              <button
                key={v}
                role="radio"
                aria-checked={px.volume === v}
                onClick={() => px.setVolume(v)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[12px] font-semibold capitalize transition',
                  px.volume === v ? 'bg-paper text-civic shadow-sm' : 'text-ink-soft hover:text-ink',
                )}
              >
                {v}
              </button>
            ))}
          </div>
          <button
            onClick={px.testAlert}
            className="rounded-lg border border-line bg-paper px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
          >
            Test
          </button>
        </div>
      )}
      <Row
        icon={<Vibrate className="h-4 w-4" />}
        title="Vibration"
        desc={canVibrate ? undefined : 'Not on this device'}
        control={<Switch on={px.vibration && canVibrate} onChange={px.setVibration} label="Vibration" size="sm" disabled={!canVibrate} />}
      />
      <Row
        icon={<Megaphone className="h-4 w-4" />}
        title="Voice"
        control={<Switch on={px.voice} onChange={px.setVoice} label="Speak alerts aloud" size="sm" />}
      />
    </>
  )

  const aboutAction = (
    <span className="flex items-center gap-2 text-[11.5px] font-semibold">
      <button onClick={() => px.setAllAlertTopics(true)} className="text-civic hover:underline">
        All
      </button>
      <span className="text-line">|</span>
      <button onClick={() => px.setAllAlertTopics(false)} className="text-ink-soft hover:underline">
        None
      </button>
    </span>
  )

  const aboutBody = (
    <>
      <div className="grid grid-cols-2 gap-1.5">
        {TOPIC_ORDER.map((t) => {
          const meta = TOPIC_META[t]
          const Icon = ICONS[meta.icon]
          const active = px.alertTopics.has(t)
          return (
            <button
              key={t}
              onClick={() => px.toggleAlertTopic(t)}
              aria-pressed={active}
              title={meta.blurb}
              className={cn(
                'flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition',
                active ? 'border-civic/40 bg-civic-50/50' : 'border-line bg-paper opacity-70 hover:opacity-100',
              )}
            >
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                style={{ background: active ? meta.hex : '#9AA5B1' }}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={2.3} />
              </span>
              <span className={cn('min-w-0 flex-1 text-[12px] font-semibold leading-tight', active ? 'text-ink' : 'text-ink-soft')}>{meta.label}</span>
            </button>
          )
        })}
      </div>

      {/* Third Eye has no police data, so this cannot honestly be switched on */}
      <div
        className="mt-1.5 flex items-center gap-2 rounded-xl border border-dashed border-line px-2.5 py-2"
        title={`Third Eye has no police or crime data, so it cannot warn about crime hotspots. Poorly lit and unsafe-road warnings only alert after dark${isNightNow() ? ', and it is after dark now' : ''}.`}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-canvas text-ink-faint">
          <Lock className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0 flex-1 text-[12px] font-semibold leading-tight text-ink-soft">Crime hotspots</span>
        <span className="text-[11px] text-ink-faint">No data</span>
      </div>
    </>
  )

  const tryBody = (
    <>
      <div className="grid grid-cols-2 gap-2">
        <button
          disabled={!!px.sim || simBlocked}
          onClick={() => px.simulate('walk', simOrigin)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Footprints className="h-3.5 w-3.5" /> Walk
        </button>
        <button
          disabled={!!px.sim || simBlocked}
          onClick={() => px.simulate('drive', simOrigin)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-[12px] font-semibold text-ink-soft hover:border-civic hover:text-civic disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Car className="h-3.5 w-3.5" /> Drive
        </button>
      </div>
      {simBlocked && simElsewhere && (
        <button onClick={simElsewhere.run} className="mt-2 text-[12px] font-semibold text-civic hover:underline">
          Nothing near you. Try in {simElsewhere.place}
        </button>
      )}
      <button onClick={px.clearDismissed} className="mt-2 block text-[11.5px] font-semibold text-ink-faint hover:text-civic">
        Bring back skipped alerts
      </button>
    </>
  )

  // ───────────── desktop: a slim bar under the map. The settings float over the map, so it never shrinks ─────────────
  if (dock) {
    return (
      <div ref={dockRef} className="relative">
        {dockOpen && (
          <div className="absolute inset-x-0 bottom-full z-10 mb-2 max-h-[min(430px,62vh)] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-paper p-4 shadow-2xl">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)] gap-x-5">
              <div className="min-w-0 space-y-4">
                <Block bare {...nearTitle}>
                  {nearBody}
                </Block>
                {demoTools && (
                  <Block bare title="Try it">
                    {tryBody}
                  </Block>
                )}
              </div>
              <div className="min-w-0 space-y-4 border-l border-line pl-5">
                <Block bare title="Distance" note={distanceNote}>
                  {distanceBody}
                </Block>
                <Block bare title="How you are alerted">
                  {howBody}
                </Block>
              </div>
              <div className="min-w-0 border-l border-line pl-5">
                <Block bare title="Alert me about" action={aboutAction}>
                  {aboutBody}
                </Block>
              </div>
            </div>
          </div>
        )}
        <Card className={cn('!p-2.5 transition-colors', on && 'border-civic/40')}>
          {header}
          {locationWarn}
        </Card>
      </div>
    )
  }

  // ───────────── phone: one column inside the bottom sheet ─────────────
  return (
    <div className="space-y-3 p-3">
      <Card title={nearTitle.title} badge={nearTitle.badge} note={nearTitle.note}>
        {nearBody}
      </Card>

      <Card className={cn('transition-colors', on && 'border-civic/40')}>
        {header}
        {locationWarn}
        <Block title="Distance" note={distanceNote}>
          {distanceBody}
        </Block>
        <Block title="How you are alerted">{howBody}</Block>
        <Block title="Alert me about" action={aboutAction}>
          {aboutBody}
        </Block>
      </Card>

      {demoTools && <Card title="Try it">{tryBody}</Card>}

      <p className="px-1 pb-1 text-[11px] leading-relaxed text-ink-faint">
        {px.tracking && px.enabled && px.screenOn ? 'Screen is kept on for alert sounds.' : 'Keep this page open and the screen on.'}
      </p>
    </div>
  )
}

/** One separate box. */
function Card({
  title,
  badge,
  note,
  action,
  className,
  children,
}: {
  title?: string
  badge?: number
  note?: string
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn('rounded-2xl border border-line bg-paper p-3.5 shadow-sm', className)}>
      {title && <Heading title={title} badge={badge} note={note} action={action} />}
      {children}
    </section>
  )
}

function Heading({ title, badge, note, action }: { title: string; badge?: number; note?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
        {title}
        {!!badge && <span className="rounded-full bg-danger px-1.5 text-[10.5px] font-bold leading-[17px] text-white tabular-nums">{badge}</span>}
        {note && <span className="text-[11.5px] font-medium text-ink-faint">{note}</span>}
      </h3>
      {action}
    </div>
  )
}

/** A section inside a bigger box. A divider line above it, or no line at all when `bare`. */
function Block({
  title,
  badge,
  note,
  action,
  bare,
  children,
}: {
  title?: string
  badge?: number
  note?: string
  action?: React.ReactNode
  bare?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={cn(!bare && 'mt-3.5 border-t border-line pt-3.5')}>
      {title && <Heading title={title} badge={badge} note={note} action={action} />}
      {children}
    </div>
  )
}

function Row({ icon, title, desc, control }: { icon: React.ReactNode; title: string; desc?: string; control: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-canvas text-ink-soft">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold text-ink">{title}</span>
        {desc && <span className="block text-[11.5px] leading-tight text-ink-faint">{desc}</span>}
      </span>
      {control}
    </div>
  )
}
