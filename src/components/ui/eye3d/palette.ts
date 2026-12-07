import * as THREE from 'three'

/**
 * Colours for the 3D scene are read from the app's own design tokens (the CSS variables in index.css) at the element
 * the scene lives in, so the sculpture can never drift from the brand palette. The sign-in panel carries `.theme-night`,
 * which means these are the "Emerald night" values in both the light and the dark app theme.
 */
export interface Palette {
  canvas: THREE.Color
  paper: THREE.Color
  deep: THREE.Color // --c-civic-50
  forest: THREE.Color // --c-civic-100
  civic: THREE.Color
  bright: THREE.Color // --c-civic-bright
  ink: THREE.Color
  inkSoft: THREE.Color
  champagne: THREE.Color // --c-amber-ink: the warm light in the windows and the highlights
  gold: THREE.Color // --c-amber
}

const FALLBACK: Record<string, string> = {
  '--c-canvas': '9 15 13',
  '--c-paper': '17 27 23',
  '--c-civic-50': '11 30 22',
  '--c-civic-100': '17 52 38',
  '--c-civic': '61 220 151',
  '--c-civic-bright': '134 240 192',
  '--c-ink': '232 245 238',
  '--c-ink-soft': '160 184 171',
  '--c-amber-ink': '246 200 130',
  '--c-amber': '244 170 70',
}

export function readPalette(el: HTMLElement): Palette {
  const cs = getComputedStyle(el)
  const col = (name: string) => {
    const raw = cs.getPropertyValue(name).trim() || FALLBACK[name]
    const [r, g, b] = raw.split(/\s+/).map(Number)
    return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace)
  }
  return {
    canvas: col('--c-canvas'),
    paper: col('--c-paper'),
    deep: col('--c-civic-50'),
    forest: col('--c-civic-100'),
    civic: col('--c-civic'),
    bright: col('--c-civic-bright'),
    ink: col('--c-ink'),
    inkSoft: col('--c-ink-soft'),
    champagne: col('--c-amber-ink'),
    gold: col('--c-amber'),
  }
}

/** a CSS colour string for canvas 2D drawing */
export const css = (c: THREE.Color, a = 1) => {
  const s = c.getStyle(THREE.SRGBColorSpace)
  return a >= 1 ? s : s.replace('rgb(', 'rgba(').replace(')', `, ${a})`)
}

export function mix(a: THREE.Color, b: THREE.Color, t: number) {
  return a.clone().lerp(b, t)
}
