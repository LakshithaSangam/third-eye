/**
 * Alert sound, vibration and voice for Nearby alerts.
 *
 * The tones are generated with the Web Audio API, so there are no audio files to
 * download and nothing to cache. Three urgency levels sound different on purpose,
 * so a driver can tell "heads up" from "slow down now" without looking.
 *
 * Honest limits of the web:
 *  - Browsers only let a page make sound after the user has tapped something on it,
 *    so `unlockAudio()` must be called from the "Turn on alerts" click.
 *  - A web page cannot play sound once the browser is in the background or the screen
 *    is off. The app asks the screen to stay on while alerts are running, and the
 *    system notification (which the phone plays its own sound for) covers the rest.
 *  - Loudness is also limited by the phone's own volume. This asks for the loudest
 *    safe output, but cannot turn the phone's volume up.
 */

export type Urgency = 'info' | 'warn' | 'urgent'
export type SoundLevel = 'off' | 'soft' | 'normal' | 'loud'

let ctx: AudioContext | null = null
let master: GainNode | null = null

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      ctx = new Ctor()
      // a compressor lets the tones be loud without clipping and distorting
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -14
      comp.knee.value = 8
      comp.ratio.value = 6
      comp.attack.value = 0.002
      comp.release.value = 0.12
      master = ctx.createGain()
      master.connect(comp)
      comp.connect(ctx.destination)
    }
    return ctx
  } catch {
    return null
  }
}

/** Call this directly inside a click handler, before any `await`. */
export function unlockAudio(): void {
  const c = ensureCtx()
  if (c && c.state === 'suspended') void c.resume().catch(() => {})
}

export function audioState(): 'running' | 'suspended' | 'unsupported' {
  const c = ensureCtx()
  if (!c) return 'unsupported'
  return c.state === 'running' ? 'running' : 'suspended'
}

interface Tone {
  /** seconds after the start of the sound */
  at: number
  freq: number
  dur: number
  type: OscillatorType
  gain: number
}

const PATTERNS: Record<Urgency, Tone[]> = {
  // a gentle two-note chime
  info: [
    { at: 0, freq: 880, dur: 0.22, type: 'sine', gain: 0.5 },
    { at: 0.2, freq: 1318, dur: 0.34, type: 'sine', gain: 0.5 },
  ],
  // two firm beeps
  warn: [
    { at: 0, freq: 988, dur: 0.16, type: 'square', gain: 0.55 },
    { at: 0.24, freq: 988, dur: 0.16, type: 'square', gain: 0.55 },
    { at: 0.48, freq: 1175, dur: 0.22, type: 'square', gain: 0.55 },
  ],
  // an emergency siren sweep, three rounds, impossible to miss
  urgent: Array.from({ length: 6 }, (_, i) => ({
    at: i * 0.2,
    freq: i % 2 === 0 ? 1244 : 932,
    dur: 0.19,
    type: 'square' as OscillatorType,
    gain: 0.9,
  })).concat(
    Array.from({ length: 6 }, (_, i) => ({
      at: 1.3 + i * 0.2,
      freq: i % 2 === 0 ? 1244 : 932,
      dur: 0.19,
      type: 'square' as OscillatorType,
      gain: 0.9,
    })),
  ),
}

const LEVEL_GAIN: Record<Exclude<SoundLevel, 'off'>, number> = { soft: 0.14, normal: 0.4, loud: 1 }

/** Play the sound for an alert. Returns false when nothing could be played. */
export function playAlertSound(urgency: Urgency, level: SoundLevel): boolean {
  if (level === 'off') return false
  const c = ensureCtx()
  if (!c || !master) return false
  if (c.state === 'suspended') void c.resume().catch(() => {})
  const base = c.currentTime + 0.03
  master.gain.setValueAtTime(LEVEL_GAIN[level], base)
  for (const t of PATTERNS[urgency]) {
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = t.type
    osc.frequency.setValueAtTime(t.freq, base + t.at)
    // a quick fade in and out stops the clicks between tones
    g.gain.setValueAtTime(0, base + t.at)
    g.gain.linearRampToValueAtTime(t.gain, base + t.at + 0.012)
    g.gain.setValueAtTime(t.gain, base + t.at + t.dur - 0.03)
    g.gain.linearRampToValueAtTime(0, base + t.at + t.dur)
    osc.connect(g)
    g.connect(master)
    osc.start(base + t.at)
    osc.stop(base + t.at + t.dur + 0.02)
  }
  return true
}

const VIBRATION: Record<Urgency, number[]> = {
  info: [120],
  warn: [200, 100, 200],
  urgent: [400, 120, 400, 120, 400, 120, 400],
}

/** Vibrate where the device supports it (most Android phones). */
export function vibrateFor(urgency: Urgency): boolean {
  try {
    return typeof navigator !== 'undefined' && 'vibrate' in navigator ? navigator.vibrate(VIBRATION[urgency]) : false
  } catch {
    return false
  }
}

/** Say the alert out loud, for hands-free use. */
export function speakAlert(text: string): boolean {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.rate = 1
    u.pitch = 1
    u.volume = 1
    window.speechSynthesis.speak(u)
    return true
  } catch {
    return false
  }
}

/** "400 metres" or "1.2 kilometres", spelled out for speech. */
export function spokenDistance(km: number): string {
  if (km < 1) {
    const m = Math.max(10, Math.round((km * 1000) / 10) * 10)
    return `${m} metres`
  }
  const k = km < 10 ? Math.round(km * 10) / 10 : Math.round(km)
  return `${k} ${k === 1 ? 'kilometre' : 'kilometres'}`
}

/** Keep the screen on while alerts run, so the page is not paused and sound keeps working. */
type WakeSentinel = { release: () => Promise<void> }
let wakeLock: WakeSentinel | null = null

export async function keepScreenOn(): Promise<boolean> {
  try {
    const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<WakeSentinel> } }).wakeLock
    if (!wl) return false
    wakeLock = await wl.request('screen')
    return true
  } catch {
    return false
  }
}

export async function releaseScreen(): Promise<void> {
  try {
    await wakeLock?.release()
  } catch {
    /* ignore */
  }
  wakeLock = null
}
