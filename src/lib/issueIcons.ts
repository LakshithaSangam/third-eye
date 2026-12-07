/**
 * One icon set for everything on the Nearby map, in alerts and in lists, so the
 * page reads like a real maps app instead of a sticker sheet. Emoji are not used
 * in the interface. Each report, warning and alert maps to a key here, and the
 * key is turned into a drawn icon wherever it is shown.
 */
import {
  Ban,
  Bell,
  CarFront,
  CircleDashed,
  Construction,
  Droplets,
  Flame,
  Fuel,
  HardHat,
  LightbulbOff,
  MapPin,
  Moon,
  ShieldAlert,
  Siren,
  Trash2,
  TrafficCone,
  TreeDeciduous,
  TriangleAlert,
  Users,
  Waves,
  type LucideIcon,
} from 'lucide-react'
import type { Report } from '@/types'

export type IconKey =
  | 'pothole'
  | 'road'
  | 'garbage'
  | 'water'
  | 'light'
  | 'safety'
  | 'fire'
  | 'accident'
  | 'tree'
  | 'gas'
  | 'closure'
  | 'crowd'
  | 'disturbance'
  | 'construction'
  | 'obstruction'
  | 'unsafe'
  | 'warning'
  | 'violations'
  | 'verify'
  | 'bell'
  | 'other'

export const ICONS: Record<IconKey, LucideIcon> = {
  pothole: CircleDashed,
  road: Construction,
  garbage: Trash2,
  water: Droplets,
  light: LightbulbOff,
  safety: ShieldAlert,
  fire: Flame,
  accident: CarFront,
  tree: TreeDeciduous,
  gas: Fuel,
  closure: Ban,
  crowd: Users,
  disturbance: Siren,
  construction: HardHat,
  obstruction: Construction,
  unsafe: Moon,
  warning: TriangleAlert,
  violations: TrafficCone,
  verify: MapPin,
  bell: Bell,
  other: MapPin,
}

const BY_SAFETY_KIND: Record<string, IconKey> = {
  fire: 'fire',
  gas_leak: 'gas',
  flooding: 'water',
  fallen_tree: 'tree',
  road_obstruction: 'obstruction',
  road_closure: 'closure',
  unsafe_construction: 'construction',
  accident: 'accident',
  accident_zone: 'accident',
  crowd: 'crowd',
  public_disturbance: 'disturbance',
  unsafe_area: 'unsafe',
}

const BY_CATEGORY: Record<string, IconKey> = {
  pothole: 'pothole',
  damaged_road: 'road',
  garbage: 'garbage',
  waterlogging: 'water',
  broken_streetlight: 'light',
  public_safety: 'safety',
  other: 'other',
}

export function iconKeyForReport(r: Pick<Report, 'category' | 'safetyKind'>): IconKey {
  if (r.category === 'public_safety' && r.safetyKind) return BY_SAFETY_KIND[r.safetyKind] ?? 'safety'
  return BY_CATEGORY[r.category] ?? 'other'
}

/** One colour per kind of marker, so a pothole, a flood and a fire never look alike on the map.
 *  Severity is shown separately (a small dot on the pin), so colour can stay about "what is it". */
export const ICON_HEX: Record<IconKey, string> = {
  pothole: '#E8710A',
  road: '#B45309',
  garbage: '#6B8E23',
  water: '#1E88E5',
  light: '#7E57C2',
  safety: '#D32F2F',
  fire: '#F4511E',
  accident: '#B71C1C',
  tree: '#2E7D32',
  gas: '#C79100',
  closure: '#455A64',
  crowd: '#00897B',
  disturbance: '#AD1457',
  construction: '#EF6C00',
  obstruction: '#6D4C41',
  unsafe: '#A8326E',
  warning: '#C0392B',
  violations: '#D9731A',
  verify: '#1A73E8',
  bell: '#1A73E8',
  other: '#607D8B',
}
