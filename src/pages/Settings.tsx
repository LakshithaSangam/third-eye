import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BarChart3,
  BellRing,
  Camera,
  Monitor,
  Moon,
  RotateCcw,
  ScanEye,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
  Sun,
  TriangleAlert,
} from 'lucide-react'
import { useTheme, type ThemePref } from '@/context/ThemeContext'
import { useProximity } from '@/context/ProximityContext'
import { useLocality } from '@/context/LocationContext'
import { useKyc } from '@/context/KycContext'
import { useStore } from '@/data/store'
import { useToast } from '@/context/ToastContext'
import { useDemoData } from '@/lib/useDemoData'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'

function Toggle({
  on,
  onClick,
  label,
}: {
  on: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      onClick={onClick}
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={cn(
        'inline-flex h-7 w-12 shrink-0 items-center rounded-full border p-0.5 transition',
        on ? 'border-civic bg-civic' : 'border-line bg-canvas',
      )}
    >
      <span
        className={cn(
          'h-5 w-5 rounded-full bg-paper shadow-sm transition-transform',
          on && 'translate-x-5',
        )}
      />
    </button>
  )
}

function Row({
  icon,
  title,
  desc,
  control,
}: {
  icon: ReactNode
  title: string
  desc: string
  control: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-canvas text-ink-soft">
          {icon}
        </span>
        <div className="max-w-md">
          <p className="text-[13px] font-bold text-ink">{title}</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-soft">{desc}</p>
        </div>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}

const THEME_OPTS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

export default function Settings() {
  const navigate = useNavigate()
  const toast = useToast()
  const { pref: themePref, setPref: setThemePref } = useTheme()
  const { enabled: alertsOn, setEnabled: setAlertsOn, alertRadiusM, setAlertRadius } = useProximity()
  const {
    officerView,
    setOfficerView,
    strictCamera,
    setStrictCamera,
    authThreshold,
    setAuthThreshold,
    detectionThreshold,
    setDetectionThreshold,
  } = useLocality()
  const { resetForCurrentUser } = useKyc()
  const { resetDemoData } = useStore()
  const { hasDemoData, load, remove } = useDemoData()

  const [confirmDemo, setConfirmDemo] = useState(false)
  const [confirmWipe, setConfirmWipe] = useState(false)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Turn features on or off. Everything here is stored on this device only."
      />

      {/* Appearance */}
      <Card>
        <CardHeader title="Appearance" />
        <Row
          icon={<Sun className="h-4 w-4" />}
          title="Theme"
          desc="Follow the system setting, or lock the app to light or dark."
          control={
            <div className="flex rounded-lg border border-line bg-canvas p-0.5">
              {THEME_OPTS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setThemePref(opt.value)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11.5px] font-semibold transition',
                    themePref === opt.value
                      ? 'bg-paper text-civic shadow-hair'
                      : 'text-ink-faint hover:text-ink-soft',
                  )}
                >
                  <opt.icon className="h-3.5 w-3.5" strokeWidth={2} />
                  {opt.label}
                </button>
              ))}
            </div>
          }
        />
      </Card>

      {/* Community and alerts */}
      <Card>
        <CardHeader title="Community and alerts" />
        <div className="divide-y divide-line">
          <Row
            icon={<BellRing className="h-4 w-4" />}
            title="Nearby alerts"
            desc="Get a banner when you pass an unresolved report you are subscribed to. The Nearby page controls which categories."
            control={
              <Toggle
                on={alertsOn}
                onClick={() => {
                  setAlertsOn(!alertsOn)
                  toast.info(
                    alertsOn ? 'Nearby alerts off' : 'Nearby alerts on',
                    alertsOn
                      ? 'You will not get proximity prompts.'
                      : 'You will be prompted near an unresolved issue.',
                  )
                }}
                label="Nearby alerts"
              />
            }
          />
          <Row
            icon={<BellRing className="h-4 w-4" />}
            title="Alert radius"
            desc="How close you need to be to a report before it prompts you."
            control={
              <div className="inline-flex rounded-lg border border-line bg-paper p-0.5">
                {[100, 150, 200].map((r) => (
                  <button
                    key={r}
                    onClick={() => setAlertRadius(r)}
                    className={cn(
                      'rounded-md px-2.5 py-1 font-mono text-[11px] font-bold transition',
                      alertRadiusM === r ? 'bg-civic text-white' : 'text-ink-soft hover:text-navy',
                    )}
                  >
                    {r} m
                  </button>
                ))}
              </div>
            }
          />
        </div>
      </Card>

      {/* Municipal / officer */}
      <Card>
        <CardHeader
          title="Municipal view"
          subtitle="Officer and mayor's office tools. Off for a normal citizen account."
        />
        <div className="divide-y divide-line">
          <Row
            icon={<BarChart3 className="h-4 w-4" />}
            title="Officer view"
            desc="Reveals the Ward Analytics dashboard and the Pending Authenticity Review queue in the sidebar."
            control={
              <Toggle
                on={officerView}
                onClick={() => {
                  setOfficerView(!officerView)
                  toast.info(
                    officerView ? 'Officer view off' : 'Officer view on',
                    officerView
                      ? 'Ward Analytics and Review Queue are hidden.'
                      : 'Ward Analytics and Review Queue are now in the sidebar.',
                  )
                }}
                label="Officer view"
              />
            }
          />
          <Row
            icon={<Camera className="h-4 w-4" />}
            title="Prefer the in-app camera"
            desc="The report form nudges citizens toward a live in-app camera capture, which carries GPS and a timestamp. Uploaded photos still work but get a warning and are always held for authenticity review."
            control={
              <Toggle
                on={strictCamera}
                onClick={() => setStrictCamera(!strictCamera)}
                label="Require the in-app camera"
              />
            }
          />
          <Row
            icon={<ScanEye className="h-4 w-4" />}
            title="Detection confidence threshold"
            desc="Stage 1 only reports a civic issue when its detection confidence clears this. Below it, the result is 'No civic issue detected' rather than an uncertain guess. Higher is stricter."
            control={
              <div className="flex items-center gap-2">
                <span className="font-mono text-[13px] font-bold text-civic-600">
                  {detectionThreshold}
                </span>
                <input
                  type="range"
                  min={50}
                  max={98}
                  step={1}
                  value={detectionThreshold}
                  onChange={(e) => setDetectionThreshold(Number(e.target.value))}
                  className="h-1.5 w-40 accent-civic"
                  aria-label="Detection confidence threshold"
                />
              </div>
            }
          />
          <Row
            icon={<ShieldQuestion className="h-4 w-4" />}
            title="Authenticity review threshold"
            desc="Stage 2 only. Reports whose authenticity score falls below this go to the Pending Authenticity Review queue: kept off the public feed, out of analytics and alerts, and not counted against Civic Trust until a reviewer clears them. Never changes Stage 1."
            control={
              <div className="flex items-center gap-2">
                <span className="font-mono text-[13px] font-bold text-civic-600">
                  {authThreshold}
                </span>
                <input
                  type="range"
                  min={0}
                  max={95}
                  step={5}
                  value={authThreshold}
                  onChange={(e) => setAuthThreshold(Number(e.target.value))}
                  className="h-1.5 w-40 accent-civic"
                  aria-label="Authenticity review threshold"
                />
              </div>
            }
          />
        </div>
      </Card>

      {/* Demo data */}
      <Card>
        <CardHeader title="Demo data" />
        {confirmDemo && !hasDemoData ? (
          <div className="m-5 rounded-panel border border-amber/40 bg-amber-soft/60 px-4 py-3">
            <p className="flex items-start gap-2 text-[12.5px] font-semibold text-amber-ink">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              This loads a sample city across every page. Your own reports are kept and come back when
              you remove it.
            </p>
            <div className="mt-2.5 flex gap-2">
              <Button
                size="sm"
                onClick={() => {
                  load()
                  setConfirmDemo(false)
                  toast.success('Demo data loaded', 'Every page is showing the sample city.')
                }}
              >
                Load demo data
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setConfirmDemo(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Row
            icon={<Sparkles className="h-4 w-4" />}
            title={hasDemoData ? 'Sample city is loaded' : 'Load the sample city'}
            desc={
              hasDemoData
                ? 'Every page is showing demo reports, traffic analyses and evidence packs.'
                : 'Fills every page with realistic data so you can see how it all fits together.'
            }
            control={
              hasDemoData ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    remove()
                    toast.info('Demo data removed', 'Back to just your own reports.')
                  }}
                >
                  Remove
                </Button>
              ) : (
                <Button size="sm" onClick={() => setConfirmDemo(true)}>
                  Load demo data
                </Button>
              )
            }
          />
        )}
      </Card>

      {/* Data and account */}
      <Card>
        <CardHeader title="Data and account" />
        <div className="divide-y divide-line">
          <Row
            icon={<ShieldCheck className="h-4 w-4" />}
            title="Reset identity verification"
            desc="Clears your phone and ID verification. You will be asked to verify again."
            control={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  resetForCurrentUser()
                  toast.info('Verification reset', 'You will be asked to verify again.')
                  navigate('/verify')
                }}
              >
                Reset
              </Button>
            }
          />
          {confirmWipe ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-danger-soft/50 p-5">
              <p className="text-[12.5px] font-semibold text-danger-ink">
                Delete every report and analysis on this device? This cannot be undone.
              </p>
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    resetDemoData()
                    setConfirmWipe(false)
                    toast.success('Data cleared', 'All reports and analyses removed from this browser.')
                  }}
                >
                  Delete everything
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setConfirmWipe(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Row
              icon={<RotateCcw className="h-4 w-4" />}
              title="Clear all data"
              desc="Removes every report, traffic analysis and evidence pack from this device."
              control={
                <Button variant="secondary" size="sm" onClick={() => setConfirmWipe(true)}>
                  Clear
                </Button>
              }
            />
          )}
        </div>
      </Card>
    </div>
  )
}
