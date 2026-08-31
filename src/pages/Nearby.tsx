import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BellRing,
  Car,
  Crosshair,
  Gauge,
  MapPin,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import { useStore } from '@/data/store'
import { useProximity } from '@/context/ProximityContext'
import { useLocality } from '@/context/LocationContext'
import type { GeoPoint } from '@/types'
import { CATEGORY_META, CATEGORY_ORDER } from '@/lib/catalog'
import { distanceKm, formatDistance, getCurrentLocation } from '@/lib/geo'
import { computeRiskZones, type RiskLevel } from '@/lib/riskZones'
import { nearestLocality } from '@/lib/localities'
import { isPublic, isTrafficPublic } from '@/lib/visibility'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { DemoDataButton } from '@/components/ui/DemoDataButton'
import { CommunityFeed } from '@/components/ui/CommunityFeed'
import { Walkthrough, type WalkStep } from '@/components/ui/Walkthrough'
import { usePageTour, TourButton } from '@/components/ui/PageTour'
import { NearbyMap, type MapTone } from '@/components/ui/NearbyMap'

const TOUR_STEPS: WalkStep[] = [
  {
    icon: <MapPin className="h-5 w-5" />,
    title: 'Your locality feed',
    body: 'Every citizen report in the area you are currently in, newest first. Each card shows who filed it, their Civic Trust score and badge, how far away it is and where it stands. Tap a card for the full report.',
  },
  {
    icon: <Crosshair className="h-5 w-5" />,
    title: 'Filter and sort',
    body: 'Sort by recency, distance, trust or severity, and filter by category, status or a minimum trust score. The feed refreshes automatically when anyone files a new report here.',
  },
  {
    icon: <ShieldAlert className="h-5 w-5" />,
    title: 'Accident-prone zones',
    body: 'Third Eye groups repeat incidents into risk zones and rates them. When you approach a high-risk junction you get a heads-up.',
  },
  {
    icon: <Car className="h-5 w-5" />,
    title: 'Smart Civic Alerts',
    body: 'Press “Simulate a drive” to move a virtual position past active reports and watch the local alerts appear. Choose which categories you want alerts for below.',
  },
]

const RADII = [1, 2, 5]

const RISK_META: Record<RiskLevel, { label: string; cls: string; dot: string }> = {
  high: { label: 'HIGH', cls: 'border-danger/40 bg-danger-soft text-danger-ink', dot: 'bg-danger' },
  medium: { label: 'MEDIUM', cls: 'border-amber/40 bg-amber-soft text-amber-ink', dot: 'bg-amber' },
  low: { label: 'LOW', cls: 'border-line bg-canvas text-ink-soft', dot: 'bg-emerald' },
}

export default function Nearby() {
  const navigate = useNavigate()
  const { reports, traffic } = useStore()
  const proximity = useProximity()
  const { locality, manual, subscribed, toggleSubscription } = useLocality()

  const [me, setMe] = useState<GeoPoint | null>(null)
  const [locating, setLocating] = useState(true)
  const [radiusKm, setRadiusKm] = useState(2)
  const [hoverId, setHoverId] = useState<string | undefined>()
  const tour = usePageTour('thirdeye:tour:nearby:v1')

  const locate = async () => {
    setLocating(true)
    setMe(await getCurrentLocation())
    setLocating(false)
  }
  useEffect(() => {
    void locate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const localityPoint: GeoPoint = { lat: locality.lat, lng: locality.lng, label: locality.area }
  const viewPoint = proximity.position ?? localityPoint

  const riskZones = useMemo(() => computeRiskZones(reports, traffic), [reports, traffic])

  // markers for the radar map — every public report + traffic analysis in range
  const mapItems = useMemo(() => {
    const fromReports = reports
      .filter((r) => isPublic(r) && r.location)
      .map((r) => ({
        id: r.id,
        lat: r.location.lat,
        lng: r.location.lng,
        tone: (r.status === 'resolved'
          ? 'emerald'
          : r.severity === 'high'
            ? 'danger'
            : 'amber') as MapTone,
        label: r.title,
        km: distanceKm(viewPoint, r.location),
        to: `/reports/${r.id}`,
      }))
    const fromTraffic = traffic
      .filter((t) => isTrafficPublic(t) && !!t.location)
      .map((t) => {
        const loc = t.location as GeoPoint
        return {
          id: t.id,
          lat: loc.lat,
          lng: loc.lng,
          tone: 'danger' as MapTone,
          label: t.fileName,
          km: distanceKm(viewPoint, loc),
          to: `/traffic/${t.id}`,
        }
      })
    return [...fromReports, ...fromTraffic]
      .filter((r) => r.km <= radiusKm)
      .sort((a, b) => a.km - b.km)
  }, [viewPoint, reports, traffic, radiusKm])

  const nearbyZones = riskZones
    .map((z) => ({ ...z, km: distanceKm(viewPoint, z.center) }))
    .filter((z) => nearestLocality(z.center).id === locality.id)
    .slice(0, 3)

  return (
    <div className="space-y-6">
      <Walkthrough
        open={tour.open}
        onClose={tour.close}
        steps={TOUR_STEPS}
        title="Nearby Civic Intelligence"
        finishLabel="Got it"
      />

      <PageHeader
        title="Nearby Civic Intelligence"
        description="Your locality's community feed: who reported what, how trusted they are and where it stands, plus accident-prone zones and the Smart Civic Alerts that warn you as you move."
        actions={
          <div className="flex items-center gap-2">
            <TourButton onClick={() => tour.setOpen(true)} />
            <button
              onClick={locate}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-[12.5px] font-semibold text-ink-soft hover:border-civic hover:text-civic"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', locating && 'animate-spin')} /> Update location
            </button>
          </div>
        }
      />

      {reports.length === 0 && traffic.length === 0 ? (
        <Card>
          <EmptyState
            className="m-4"
            icon={<MapPin className="h-5 w-5" />}
            title={`Nothing reported in ${locality.area} yet`}
            description="Load the demo city to explore the community feed, risk zones and Smart Civic Alerts with realistic data."
            action={<DemoDataButton size="sm" />}
          />
        </Card>
      ) : (
        <>
          {/* Radar map */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-soft">
                <Crosshair className="h-3.5 w-3.5 text-civic" />
                {proximity.simDriving
                  ? 'Simulated position'
                  : manual
                    ? `${locality.area} (pinned)`
                    : (me?.label ?? 'Locating…')}
              </span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
                  Radius
                </span>
                <div className="inline-flex rounded-lg border border-line bg-paper p-0.5">
                  {RADII.map((r) => (
                    <button
                      key={r}
                      onClick={() => setRadiusKm(r)}
                      className={cn(
                        'rounded-md px-2.5 py-1 text-[11px] font-semibold transition',
                        radiusKm === r ? 'bg-civic text-white' : 'text-ink-soft hover:text-navy',
                      )}
                    >
                      {r} km
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="relative aspect-[16/10] w-full bg-canvas sm:aspect-[2/1]">
              <NearbyMap
                center={viewPoint}
                items={mapItems.map((r) => ({
                  id: r.id,
                  lat: r.lat,
                  lng: r.lng,
                  tone: r.tone,
                  label: r.label,
                }))}
                radiusKm={radiusKm}
                activeId={hoverId}
                onSelect={(id) => {
                  const row = mapItems.find((r) => r.id === id)
                  if (row) navigate(row.to)
                }}
              />
              {proximity.simDriving && (
                <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-md bg-civic px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                  <Car className="h-3 w-3" /> Drive in progress
                </span>
              )}
            </div>
            <div className="border-t border-line px-4 py-2 text-right text-[11px] text-ink-soft">
              {mapItems.length} public {mapItems.length === 1 ? 'record' : 'records'} within {radiusKm} km
            </div>
          </Card>

          {/* Community feed */}
          <Card>
            <div className="p-5">
              <CommunityFeed variant="full" origin={viewPoint} maxKm={radiusKm} />
            </div>
          </Card>
        </>
      )}

      {/* Accident-prone zones */}
      {nearbyZones.length > 0 && (
        <Card>
          <CardHeader
            title="Accident-prone zones"
            subtitle="Recurring incident clusters from historical reports and traffic analyses"
            icon={<ShieldAlert className="h-[18px] w-[18px]" />}
          />
          <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {nearbyZones.map((z) => {
              const m = RISK_META[z.level]
              return (
                <div key={z.id} className={cn('rounded-panel border p-3.5', m.cls)}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[12.5px] font-bold">
                      <MapPin className="h-3.5 w-3.5" /> {z.label}
                    </p>
                    <span className="inline-flex items-center gap-1 rounded-pill border border-current/30 px-2 py-0.5 font-mono text-[10px] font-bold">
                      <span className={cn('h-1.5 w-1.5 rounded-full', m.dot)} /> {m.label}
                    </span>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-[11.5px]">
                    {z.accidents > 0 && <li>{z.accidents} accident{z.accidents === 1 ? '' : 's'} reported</li>}
                    {z.signalViolations > 0 && <li>{z.signalViolations} signal violation{z.signalViolations === 1 ? '' : 's'}</li>}
                    {z.overspeed > 0 && <li>{z.overspeed} overspeed incident{z.overspeed === 1 ? '' : 's'}</li>}
                    {z.otherIncidents > 0 && <li>{z.otherIncidents} other safety report{z.otherIncidents === 1 ? '' : 's'}</li>}
                  </ul>
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-eyebrow opacity-70">
                    {formatDistance(z.km)} away · {z.total} records
                  </p>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {/* Smart Civic Alerts */}
      <Card>
        <CardHeader
          title="Smart Civic Alerts"
          subtitle={`Simulated local notification when you come within ${proximity.alertRadiusM} m of a verified report`}
          icon={<BellRing className="h-[18px] w-[18px]" />}
        />
        {!proximity.enabled && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-amber-soft/50 px-5 py-2.5 text-[12px] font-semibold text-amber-ink">
            <span>Nearby alerts are switched off.</span>
            <button
              onClick={() => proximity.setEnabled(true)}
              className="rounded-md border border-amber/40 px-2 py-1 text-[11.5px] hover:bg-amber-soft"
            >
              Turn back on
            </button>
          </div>
        )}
        <div className="space-y-4 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-md space-y-2">
              <p className="text-[12.5px] leading-relaxed text-ink-soft">
                {proximity.tracking
                  ? proximity.notif === 'granted'
                    ? 'Watching your location. You will get a banner and a browser notification near any verified report.'
                    : 'Watching your location. Browser notifications are off, so you will get an in-app banner only.'
                  : 'Turn this on to track your location while you move. Try the drive simulation to see how it feels.'}
              </p>
              <div className="flex items-center gap-2">
                <span className="eyebrow">Alert radius</span>
                <div className="inline-flex rounded-lg border border-line bg-paper p-0.5">
                  {[100, 150, 200].map((r) => (
                    <button
                      key={r}
                      onClick={() => proximity.setAlertRadius(r)}
                      className={cn(
                        'rounded-md px-2.5 py-1 font-mono text-[11px] font-bold transition',
                        proximity.alertRadiusM === r ? 'bg-civic text-white' : 'text-ink-soft hover:text-navy',
                      )}
                    >
                      {r} m
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {proximity.tracking ? (
                <Button variant="secondary" size="sm" onClick={proximity.disarm}>
                  Stop tracking
                </Button>
              ) : (
                <Button size="sm" onClick={() => void proximity.arm()}>
                  <BellRing className="h-3.5 w-3.5" /> Turn on alerts
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                loading={proximity.simDriving}
                disabled={proximity.simDriving}
                onClick={() => proximity.simulateDrive(viewPoint)}
              >
                <Car className="h-3.5 w-3.5" /> Simulate a drive
              </Button>
            </div>
          </div>

          <div className="border-t border-line pt-3">
            <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-eyebrow text-ink-faint">
              <Gauge className="h-3.5 w-3.5" /> Alert me about
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_ORDER.map((c) => {
                const on = subscribed.has(c)
                return (
                  <button
                    key={c}
                    onClick={() => toggleSubscription(c)}
                    className={cn(
                      'rounded-pill border px-2.5 py-1 text-[11.5px] font-semibold transition',
                      on
                        ? 'border-civic bg-civic-50 text-civic-600'
                        : 'border-line text-ink-faint line-through hover:border-ink-faint',
                    )}
                  >
                    {CATEGORY_META[c].label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}
