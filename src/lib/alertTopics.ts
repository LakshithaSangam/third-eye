/**
 * What a person can ask to be alerted about. One list drives the Alerts tab, the alert engine
 * and the map, so a switch in the panel means the same thing everywhere.
 *
 * Every topic is built from reports and recorded traffic analyses that really exist in Third Eye.
 * There is deliberately no "crime hotspot" topic: the app has no police data, and an alert that
 * claims a crime fact it cannot back up would be invented. "Unsafe roads" is the honest version:
 * places several different residents have flagged as feeling unsafe.
 */
import type { Report } from '@/types'
import type { WarningKind } from './areaWarnings'
import { ICON_HEX, type IconKey } from './issueIcons'

export type AlertTopic =
  | 'civic'
  | 'violations'
  | 'accident'
  | 'unsafe'
  | 'lighting'
  | 'waterlogging'
  | 'closures'
  | 'safety'

export const TOPIC_ORDER: AlertTopic[] = [
  'civic',
  'violations',
  'accident',
  'unsafe',
  'lighting',
  'waterlogging',
  'closures',
  'safety',
]

export const TOPIC_META: Record<AlertTopic, { label: string; blurb: string; icon: IconKey; hex: string }> = {
  civic: { label: 'Civic issues', blurb: 'Potholes, damaged roads, garbage', icon: 'pothole', hex: ICON_HEX.pothole },
  violations: { label: 'Traffic violations', blurb: 'Spots with recorded violations', icon: 'violations', hex: ICON_HEX.violations },
  accident: { label: 'Accident-prone zones', blurb: 'Repeat accidents at one spot', icon: 'accident', hex: ICON_HEX.accident },
  unsafe: { label: 'Unsafe roads', blurb: 'Flagged by several residents', icon: 'unsafe', hex: ICON_HEX.unsafe },
  lighting: { label: 'Poor lighting', blurb: 'Streetlight outages, after dark', icon: 'light', hex: ICON_HEX.light },
  waterlogging: { label: 'Waterlogging', blurb: 'Flooded and waterlogged roads', icon: 'water', hex: ICON_HEX.water },
  closures: { label: 'Road closures', blurb: 'Closures, obstructions, fallen trees', icon: 'closure', hex: ICON_HEX.closure },
  safety: { label: 'Public safety notices', blurb: 'Fire, gas leak, crowds, unsafe works', icon: 'safety', hex: ICON_HEX.safety },
}

/** Topics that also switch an area warning (a shaded zone) on or off. */
export const TOPIC_WARNING: Partial<Record<AlertTopic, WarningKind>> = {
  violations: 'violations',
  accident: 'accident',
  unsafe: 'unsafe',
  lighting: 'poorly_lit',
}

/** Which topic a single report belongs to. */
export function topicOfReport(r: Pick<Report, 'category' | 'safetyKind'>): AlertTopic {
  if (r.category === 'waterlogging') return 'waterlogging'
  if (r.category === 'broken_streetlight') return 'lighting'
  if (r.category === 'public_safety') {
    switch (r.safetyKind) {
      case 'flooding':
        return 'waterlogging'
      case 'road_closure':
      case 'road_obstruction':
      case 'fallen_tree':
        return 'closures'
      case 'accident':
      case 'accident_zone':
        return 'accident'
      default:
        return 'safety'
    }
  }
  return 'civic'
}

/** The area-warning kinds that are switched on by a set of topics. */
export function warningKindsFor(topics: Set<AlertTopic>): Set<WarningKind> {
  const out = new Set<WarningKind>()
  for (const t of topics) {
    const k = TOPIC_WARNING[t]
    if (k) out.add(k)
  }
  return out
}
