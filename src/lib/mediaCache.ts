/**
 * In-memory stores for things that should not be persisted:
 *  - object URLs of videos uploaded this session (blobs can't live in localStorage)
 *  - analyses of the built-in *sample* clip, which are shown but never saved to
 *    history because they aren't real reports.
 */
import type { TrafficAnalysis } from '@/types'

const videoCache = new Map<string, string>()
const sampleCache = new Map<string, TrafficAnalysis>()

export function putVideo(id: string, url: string) {
  videoCache.set(id, url)
}

export function getVideo(id: string): string | undefined {
  return videoCache.get(id)
}

export function putSampleAnalysis(a: TrafficAnalysis) {
  sampleCache.set(a.id, a)
}

export function getSampleAnalysis(id: string): TrafficAnalysis | undefined {
  return sampleCache.get(id)
}
