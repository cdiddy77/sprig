// Colors. The core keeps each color in OKLCH, because OKLCH gives even gradients.
// The conversion constants are from Björn Ottosson's OKLab definition.

export interface Color {
  kind: 'color'
  /** Lightness, 0 to 1. */
  l: number
  /** Chroma, 0 to about 0.4. */
  c: number
  /** Hue in degrees, 0 to 360. */
  h: number
  /** Alpha, 0 to 1. */
  a: number
}

/** Gamma-encoded sRGB with alpha. Each value is from 0 to 1. */
export type RGBA = [number, number, number, number]

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const srgbToLin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
const linToSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)

export function oklch(l: number, c: number, h: number, a = 1): Color {
  return { kind: 'color', l, c: Math.max(0, c), h: ((h % 360) + 360) % 360, a }
}

export function isColor(v: unknown): v is Color {
  return typeof v === 'object' && v !== null && (v as Color).kind === 'color'
}

/** Makes a color from gamma-encoded sRGB values (0 to 1). */
export function fromRgb(r: number, g: number, b: number, a = 1): Color {
  const lr = srgbToLin(r)
  const lg = srgbToLin(g)
  const lb = srgbToLin(b)
  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_
  const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
  const c = Math.hypot(A, B)
  let h = (Math.atan2(B, A) * 180) / Math.PI
  if (h < 0) h += 360
  return { kind: 'color', l: L, c, h: c < 1e-5 ? 0 : h, a }
}

function toLinear(L: number, c: number, h: number): [number, number, number] {
  const hr = (h * Math.PI) / 180
  const A = c * Math.cos(hr)
  const B = c * Math.sin(hr)
  const l_ = L + 0.3963377774 * A + 0.2158037573 * B
  const m_ = L - 0.1055613458 * A - 0.0638541728 * B
  const s_ = L - 0.0894841775 * A - 1.291485548 * B
  const l = l_ * l_ * l_
  const m = m_ * m_ * m_
  const s = s_ * s_ * s_
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

const inGamut = (rgb: [number, number, number]) =>
  rgb[0] >= -0.0005 && rgb[0] <= 1.0005 && rgb[1] >= -0.0005 && rgb[1] <= 1.0005 && rgb[2] >= -0.0005 && rgb[2] <= 1.0005

/** Converts to sRGB. A color outside the sRGB gamut loses chroma, not hue or lightness. */
export function toRgba(col: Color): RGBA {
  const L = clamp01(col.l)
  const c = Math.max(0, col.c)
  let rgb = toLinear(L, c, col.h)
  if (!inGamut(rgb)) {
    let lo = 0
    let hi = c
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2
      if (inGamut(toLinear(L, mid, col.h))) lo = mid
      else hi = mid
    }
    rgb = toLinear(L, lo, col.h)
  }
  return [clamp01(linToSrgb(rgb[0])), clamp01(linToSrgb(rgb[1])), clamp01(linToSrgb(rgb[2])), clamp01(col.a)]
}

export function parseHex(text: string): Color | null {
  let s = text.startsWith('#') ? text.slice(1) : text
  if (!/^[0-9a-fA-F]+$/.test(s)) return null
  if (s.length === 3 || s.length === 4) s = [...s].map((ch) => ch + ch).join('')
  if (s.length !== 6 && s.length !== 8) return null
  const n = (i: number) => parseInt(s.slice(i, i + 2), 16) / 255
  return fromRgb(n(0), n(2), n(4), s.length === 8 ? n(6) : 1)
}

/** Interpolates in OKLCH. The hue goes the short way around the circle. */
export function mixColor(a: Color, b: Color, t: number): Color {
  let ha = a.h
  let hb = b.h
  // A grey has no hue of its own. It takes the hue of the other color.
  if (a.c < 1e-4) ha = hb
  else if (b.c < 1e-4) hb = ha
  let dh = hb - ha
  if (dh > 180) dh -= 360
  else if (dh < -180) dh += 360
  return oklch(a.l + (b.l - a.l) * t, a.c + (b.c - a.c) * t, ha + dh * t, a.a + (b.a - a.a) * t)
}

const to255 = (v: number) => Math.round(clamp01(v) * 255)

export function rgbaToHex(c: RGBA): string {
  const hex = (v: number) => to255(v).toString(16).padStart(2, '0')
  return '#' + hex(c[0]) + hex(c[1]) + hex(c[2])
}

export function rgbaToCss(c: RGBA): string {
  if (c[3] >= 0.999) return rgbaToHex(c)
  return `rgba(${to255(c[0])},${to255(c[1])},${to255(c[2])},${+c[3].toFixed(3)})`
}

export function hslToColor(h: number, s: number, l: number): Color {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return fromRgb(f(0), f(8), f(4))
}
