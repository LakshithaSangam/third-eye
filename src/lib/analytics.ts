import type { IssueCategory, Report, TrafficAnalysis } from '@/types'
import { countsForRecord } from './visibility'

export const wardOf = (label?: string) => (label ? label.split(' · ')[0] : 'Unknown ward')

export interface WardRow {
  ward: string
  reports: number
  resolved: number
  resolutionRate: number
  pending: number
  highOpen: number
  avgResponseHours: number | null
  topCategory: IssueCategory | null
  trafficViolations: number
}

export interface WardAnalytics {
  wards: WardRow[]
  totals: {
    reports: number
    resolved: number
    resolutionRate: number
    pending: number
    avgResponseHours: number | null
    trafficViolations: number
  }
  highestPriorityWard: string | null
  topCategories: { category: IssueCategory; count: number }[]
  weekly: { label: string; value: number }[]
  monthly: { label: string; value: number }[]
}

function avg(nums: number[]): number | null {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null
}

export function computeWardAnalytics(
  allReports: Report[],
  allTraffic: TrafficAnalysis[],
  sinceDays: number,
): WardAnalytics {
  const cut = Date.now() - sinceDays * 86_400_000
  // authenticity-flagged reports and uncorroborated photoless reports are kept out of analytics
  const reports = allReports.filter(
    (r) => countsForRecord(r, allReports) && r.location && +new Date(r.createdAt) >= cut,
  )
  const traffic = allTraffic.filter(
    (t) => !t.isSample && t.location && +new Date(t.createdAt) >= cut,
  )

  const wardNames = [
    ...new Set([
      ...reports.map((r) => wardOf(r.location.label)),
      ...traffic.map((t) => wardOf(t.location!.label)),
    ]),
  ]

  const wards: WardRow[] = wardNames
    .map((ward) => {
      const wr = reports.filter((r) => wardOf(r.location.label) === ward)
      const resolved = wr.filter((r) => r.status === 'resolved')
      const responses = resolved.map(
        (r) => (+new Date(r.updatedAt) - +new Date(r.createdAt)) / 3_600_000,
      )
      const catCounts = new Map<IssueCategory, number>()
      wr.forEach((r) => catCounts.set(r.category, (catCounts.get(r.category) ?? 0) + 1))
      const topCategory =
        [...catCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

      return {
        ward,
        reports: wr.length,
        resolved: resolved.length,
        resolutionRate: wr.length ? Math.round((100 * resolved.length) / wr.length) : 0,
        pending: wr.length - resolved.length,
        highOpen: wr.filter((r) => r.status !== 'resolved' && r.severity === 'high').length,
        avgResponseHours: avg(responses),
        topCategory,
        trafficViolations: traffic
          .filter((t) => wardOf(t.location!.label) === ward)
          .reduce((s, t) => s + t.summary.violations, 0),
      }
    })
    .sort((a, b) => b.reports - a.reports)

  const totalResolved = reports.filter((r) => r.status === 'resolved')
  const totals = {
    reports: reports.length,
    resolved: totalResolved.length,
    resolutionRate: reports.length
      ? Math.round((100 * totalResolved.length) / reports.length)
      : 0,
    pending: reports.length - totalResolved.length,
    avgResponseHours: avg(
      totalResolved.map((r) => (+new Date(r.updatedAt) - +new Date(r.createdAt)) / 3_600_000),
    ),
    trafficViolations: traffic.reduce((s, t) => s + t.summary.violations, 0),
  }

  const highestPriorityWard =
    [...wards].sort((a, b) => b.highOpen - a.highOpen || b.pending - a.pending)[0]?.ward ?? null

  const catCounts = new Map<IssueCategory, number>()
  reports.forEach((r) => catCounts.set(r.category, (catCounts.get(r.category) ?? 0) + 1))
  const topCategories = [...catCounts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)

  // weekly: reports per day, last 7 days
  const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const weekly = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - (6 - i))
    const next = new Date(d)
    next.setDate(d.getDate() + 1)
    return {
      label: dayLabels[d.getDay()],
      value: reports.filter((r) => {
        const t = +new Date(r.createdAt)
        return t >= +d && t < +next
      }).length,
    }
  })

  // monthly: reports per week, last 8 weeks
  const monthly = Array.from({ length: 8 }, (_, i) => {
    const end = new Date()
    end.setHours(0, 0, 0, 0)
    end.setDate(end.getDate() - (7 - i) * 7)
    const start = new Date(end)
    start.setDate(end.getDate() - 7)
    return {
      label: `${start.getDate()}/${start.getMonth() + 1}`,
      value: reports.filter((r) => {
        const t = +new Date(r.createdAt)
        return t >= +start && t < +end
      }).length,
    }
  })

  return { wards, totals, highestPriorityWard, topCategories, weekly, monthly }
}
