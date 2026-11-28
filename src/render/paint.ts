// The painter. It turns a scene into fill and stroke commands. The canvas renderer
// and the SVG renderer use the same commands, so the two pictures are the same.

import { type RGBA, fromRgb, oklch, rgbaToCss, toRgba } from '../core/color'
import type { Poly, Scene, Seg } from '../core/scene'

export interface LinearPaint {
  x0: number
  y0: number
  x1: number
  y1: number
  stops: [number, string][]
}
export type Paint = string | LinearPaint

/** A path is a list of numbers: `0, x, y` moves, `1, x, y` draws a line, and `2` closes the path. */
export type Path = number[]

export interface Painter {
  fill(path: Path, paint: Paint): void
  /** Strokes with round caps and round joins. */
  stroke(path: Path, color: string, width: number): void
}

export interface PaintOptions {
  /** The size of one screen pixel in plant units. The painter uses it for hairlines. */
  unitsPerPx: number
}

// The light comes from the upper left of the picture (y is up).
const LIGHT_X = -0.53
const LIGHT_Y = 0.85
const CAP_STEPS = 6

const shadeCache = new Map<string, string>()

/** Changes the lightness of a color, and returns a CSS color. */
function shade(c: RGBA, dl: number, alpha = 1): string {
  const key = `${c[0]},${c[1]},${c[2]},${c[3]},${dl},${alpha}`
  let out = shadeCache.get(key)
  if (!out) {
    const col = fromRgb(c[0], c[1], c[2], c[3] * alpha)
    out = rgbaToCss(dl === 0 ? [c[0], c[1], c[2], c[3] * alpha] : toRgba(oklch(Math.max(0, Math.min(1, col.l + dl)), col.c, col.h, col.a)))
    if (shadeCache.size > 20000) shadeCache.clear()
    shadeCache.set(key, out)
  }
  return out
}

/**
 * The outline of a segment with round ends. `r0` and `r1` are the radius at each end.
 * `ex` adds to both. An end with no cap is cut square.
 */
function capsule(s: Seg, ex: number, capStart: boolean, capEnd: boolean): Path | null {
  const dx = s.x1 - s.x0
  const dy = s.y1 - s.y0
  const len = Math.hypot(dx, dy)
  const r0 = s.w0 / 2 + ex
  const r1 = s.w1 / 2 + ex
  const path: Path = []
  if (len < 1e-9) {
    // The segment points at the viewer. Draw a disc.
    const r = Math.max(r0, r1)
    for (let k = 0; k < CAP_STEPS * 2; k++) {
      const a = (Math.PI * k) / CAP_STEPS
      path.push(k ? 1 : 0, s.x0 + Math.cos(a) * r, s.y0 + Math.sin(a) * r)
    }
    path.push(2)
    return path
  }
  const ux = dx / len
  const uy = dy / len
  const nx = -uy
  const ny = ux
  // The end cap: from the left side, around the front, to the right side.
  if (capEnd) {
    for (let k = 0; k <= CAP_STEPS; k++) {
      const a = (Math.PI * k) / CAP_STEPS
      const c = Math.cos(a)
      const si = Math.sin(a)
      path.push(path.length ? 1 : 0, s.x1 + (nx * c + ux * si) * r1, s.y1 + (ny * c + uy * si) * r1)
    }
  } else {
    path.push(0, s.x1 + nx * r1, s.y1 + ny * r1, 1, s.x1 - nx * r1, s.y1 - ny * r1)
  }
  if (capStart) {
    for (let k = 0; k <= CAP_STEPS; k++) {
      const a = (Math.PI * k) / CAP_STEPS
      const c = Math.cos(a)
      const si = Math.sin(a)
      path.push(1, s.x0 - (nx * c + ux * si) * r0, s.y0 - (ny * c + uy * si) * r0)
    }
  } else {
    path.push(1, s.x0 - nx * r0, s.y0 - ny * r0, 1, s.x0 + nx * r0, s.y0 + ny * r0)
  }
  path.push(2)
  return path
}

export function paintScene(p: Painter, scene: Scene, o: PaintOptions): void {
  const { shading, outline } = scene.look
  const hair = o.unitsPerPx
  const outlineW = outline * 2.2 * hair
  const ink = 'rgba(12,16,14,0.92)'

  // Thin segments with the same color go into one path. This is much faster.
  let batch: Path = []
  let batchColor = ''
  let batchWidth = 0
  const flush = () => {
    if (batch.length) p.stroke(batch, batchColor, batchWidth)
    batch = []
  }

  for (const prim of scene.prims) {
    if (prim.k === 0) {
      const w = Math.max(prim.w0, prim.w1)
      if (w < 2.5 * hair) {
        const color = rgbaToCss(prim.color)
        const width = Math.max(w, hair)
        if (color !== batchColor || width !== batchWidth) {
          flush()
          batchColor = color
          batchWidth = width
        }
        batch.push(0, prim.x0, prim.y0, 1, prim.x1, prim.y1)
        continue
      }
      flush()
      paintSeg(p, prim, shading, outlineW, ink)
    } else {
      flush()
      paintPoly(p, prim, shading, outlineW, ink, hair)
    }
  }
  flush()
}

function paintSeg(p: Painter, s: Seg, shading: number, outlineW: number, ink: string): void {
  if (outlineW > 0) {
    const under = capsule(s, outlineW, (s.caps & 1) !== 0, (s.caps & 2) !== 0)
    if (under) p.fill(under, ink)
  }
  const body = capsule(s, 0, true, true)
  if (!body) return
  if (shading <= 0) return p.fill(body, rgbaToCss(s.color))

  // Round shading: a gradient across the width. The side toward the light is lighter.
  const dx = s.x1 - s.x0
  const dy = s.y1 - s.y0
  const len = Math.hypot(dx, dy) || 1
  let nx = -dy / len
  let ny = dx / len
  if (nx * LIGHT_X + ny * LIGHT_Y < 0) {
    nx = -nx
    ny = -ny
  }
  const r = Math.max(s.w0, s.w1) / 2
  p.fill(body, {
    x0: s.x0 - nx * r,
    y0: s.y0 - ny * r,
    x1: s.x0 + nx * r,
    y1: s.y0 + ny * r,
    stops: [
      [0, shade(s.color, -0.2 * shading)],
      [0.42, shade(s.color, -0.02 * shading)],
      [0.74, shade(s.color, 0.09 * shading)],
      [1, shade(s.color, 0.01 * shading)],
    ],
  })
}

function paintPoly(p: Painter, poly: Poly, shading: number, outlineW: number, ink: string, hair: number): void {
  const path: Path = []
  for (let i = 0; i < poly.pts.length; i += 2) path.push(i ? 1 : 0, poly.pts[i], poly.pts[i + 1])
  path.push(2)

  // A shape that turns away from the viewer is a little darker.
  const dim = shading * -0.1 * (1 - poly.facing)
  if (poly.grad) {
    const n = poly.grad.stops.length
    p.fill(path, {
      x0: poly.grad.x0,
      y0: poly.grad.y0,
      x1: poly.grad.x1,
      y1: poly.grad.y1,
      stops: poly.grad.stops.map((c, i) => [i / (n - 1), shade(c, dim)]),
    })
  } else {
    p.fill(path, shade(poly.fill, dim))
  }

  if (shading > 0 && poly.across) {
    // A soft shadow on the side away from the light, and a soft light on the other side.
    let [x0, y0, x1, y1] = poly.across
    if ((x1 - x0) * LIGHT_X + (y1 - y0) * LIGHT_Y < 0) [x0, y0, x1, y1] = [x1, y1, x0, y0]
    p.fill(path, {
      x0,
      y0,
      x1,
      y1,
      stops: [
        [0, `rgba(10,6,30,${+(0.34 * shading).toFixed(3)})`],
        [0.5, 'rgba(10,6,30,0)'],
        [0.62, 'rgba(255,255,255,0)'],
        [1, `rgba(255,255,255,${+(0.16 * shading).toFixed(3)})`],
      ],
    })
  }
  if (poly.stroke) p.stroke(path, rgbaToCss(poly.stroke), Math.max(poly.strokeW, hair))
  else if (outlineW > 0) p.stroke(path, ink, outlineW)
  else if (shading > 0) p.stroke(path, shade(poly.fill, -0.22, 0.55 * shading), hair)
}
