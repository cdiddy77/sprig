// The interpret stage. A 3D turtle reads the module string and makes the scene.
// The picture is an orthographic view along the z axis: x is right, y is up, and z
// points to the viewer. The symbols and the rotations are the same as in ABOP.

import { type Color, type RGBA, isColor, parseHex, toRgba } from './color'
import type { Mod } from './derive'
import { type Env, type Value, evalColor, evalExpr, evalNumber } from './eval'
import { SprigError, type ShapeDecl } from './lang/ast'
import { paintOrder, type OrderItem, type V3 } from './order'
import { makeEnv, type Resolved } from './resolve'
import type { Bounds, Poly, Prim, Scene, Seg } from './scene'

const D2R = Math.PI / 180
const DEFAULT_COLOR = parseHex('#cfe3c8')!
const FILL_SAMPLES = 9
const OUTLINE_STEPS = 18

interface State {
  p: V3
  h: V3
  l: V3
  u: V3
  width: number
  /** The width at the end of the last segment in this branch, or -1. */
  lastWidth: number
  color: Color
  /** The index of the segment that ends at the turtle position, or -1. */
  lastSeg: number
}

/** Turns the pair of axes `a` and `b` by an angle in radians. */
function rot(a: V3, b: V3, angle: number): void {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  for (let k = 0; k < 3; k++) {
    const x = a[k]
    const y = b[k]
    a[k] = x * c + y * s
    b[k] = -x * s + y * c
  }
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** Turns the vector `v` around the unit axis `k` by an angle in radians (Rodrigues' formula). */
function turnAround(v: V3, k: V3, angle: number): void {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const kv = cross(k, v)
  const d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c)
  for (let i = 0; i < 3; i++) v[i] = v[i] * c + kv[i] * s + k[i] * d
}

/**
 * The growth of the newest modules. `step` is the derivation step that made them.
 * `s` goes from 0 to 1 during that step: 0 is the start of the growth, and 1 is full size.
 */
export interface Growth {
  step: number
  s: number
}

export function interpret(mods: Mod[], r: Resolved, growth?: Growth): Scene {
  const env = makeEnv(r)
  const prims: Prim[] = []
  const order: OrderItem[] = []
  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const grow = (x: number, y: number, pad: number) => {
    if (x - pad < bounds.minX) bounds.minX = x - pad
    if (x + pad > bounds.maxX) bounds.maxX = x + pad
    if (y - pad < bounds.minY) bounds.minY = y - pad
    if (y + pad > bounds.maxY) bounds.maxY = y + pad
  }

  let s: State = { p: [0, 0, 0], h: [0, 1, 0], l: [-1, 0, 0], u: [0, 0, 1], width: 0, lastWidth: -1, color: DEFAULT_COLOR, lastSeg: -1 }
  const stack: State[] = []
  let polygon: V3[] | null = null
  const polygons: (V3[] | null)[] = []
  const colorCache = new Map<Color, RGBA>()
  const rgba = (c: Color): RGBA => {
    let v = colorCache.get(c)
    if (!v) colorCache.set(c, (v = toRgba(c)))
    return v
  }

  const num = (m: Mod, def: number): number => {
    const v = m.args[0]
    if (v === undefined) return def
    if (typeof v !== 'number') throw new SprigError(`\`${m.name}\` needs a number.`, { from: m.at, to: m.at + 1 })
    return v
  }
  /** The value of a module that grows: from its start value (0 for a new part) to its full value. */
  const grown = (m: Mod, def: number, g: number): number => {
    const v = num(m, def)
    if (g >= 1) return v
    const start = m.from ? m.from[0] : 0
    return start + (v - start) * g
  }

  const addPoly = (pts3: V3[], poly: Omit<Poly, 'k' | 'pts'>, normal: V3) => {
    const pts: number[] = []
    let cx = 0
    let cy = 0
    let cz = 0
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const p of pts3) {
      pts.push(p[0], p[1])
      cx += p[0]
      cy += p[1]
      cz += p[2]
      if (p[0] < minX) minX = p[0]
      if (p[0] > maxX) maxX = p[0]
      if (p[1] < minY) minY = p[1]
      if (p[1] > maxY) maxY = p[1]
      grow(p[0], p[1], 0)
    }
    const n = pts3.length
    prims.push({ k: 1, pts, ...poly })
    order.push({ z: cz / n, plane: { c: [cx / n, cy / n, cz / n], n: normal, minX, minY, maxX, maxY } })
  }

  for (let i = 0; i < mods.length; i++) {
    const m = mods[i]
    // `g` is 1 for a part at full size, and less than 1 for a part that grows now.
    const g = growth !== undefined && m.birth === growth.step ? growth.s : 1
    switch (m.name) {
      case 'F':
      case 'f': {
        const full = num(m, 1)
        const len = grown(m, 1, g)
        const a = s.p
        const b: V3 = [a[0] + s.h[0] * len, a[1] + s.h[1] * len, a[2] + s.h[2] * len]
        if (m.name === 'F') {
          // A segment that grows is also thinner.
          const thin = g < 1 ? Math.sqrt(Math.max(0, full !== 0 ? len / full : g)) : 1
          const w1 = s.width
          const w0 = s.lastWidth >= 0 ? s.lastWidth : w1
          const seg: Seg = { k: 0, x0: a[0], y0: a[1], x1: b[0], y1: b[1], w0: w0 * thin, w1: w1 * thin, color: rgba(s.color), caps: 2, birth: m.birth }
          if (s.lastSeg >= 0) (prims[s.lastSeg] as Seg).caps &= ~2
          else seg.caps |= 1
          s.lastSeg = prims.length
          s.lastWidth = w1
          prims.push(seg)
          order.push({ z: (a[2] + b[2]) / 2 })
          grow(a[0], a[1], w0 / 2)
          grow(b[0], b[1], w1 / 2)
        } else {
          s.lastSeg = -1
        }
        s.p = b
        if (r.tropism) {
          // ABOP section 2.2: the heading turns toward the tropism vector.
          const axis = cross(s.h, r.tropism.dir)
          const torque = Math.hypot(axis[0], axis[1], axis[2])
          if (torque > 1e-9) {
            const k: V3 = [axis[0] / torque, axis[1] / torque, axis[2] / torque]
            const angle = r.tropism.strength * torque
            turnAround(s.h, k, angle)
            turnAround(s.l, k, angle)
            turnAround(s.u, k, angle)
          }
        }
        break
      }
      case '+':
        rot(s.h, s.l, grown(m, r.angle, g) * D2R)
        break
      case '-':
        rot(s.h, s.l, -grown(m, r.angle, g) * D2R)
        break
      case '&':
        rot(s.h, s.u, grown(m, r.angle, g) * D2R)
        break
      case '^':
        rot(s.h, s.u, -grown(m, r.angle, g) * D2R)
        break
      case '\\':
        rot(s.l, s.u, grown(m, r.angle, g) * D2R)
        break
      case '/':
        rot(s.l, s.u, -grown(m, r.angle, g) * D2R)
        break
      case '|':
        rot(s.h, s.l, Math.PI)
        break
      case '$': {
        // Roll until the left axis is horizontal.
        const l = cross([0, 1, 0], s.h)
        const len = Math.hypot(l[0], l[1], l[2])
        if (len > 1e-6) {
          s.l = [l[0] / len, l[1] / len, l[2] / len]
          s.u = cross(s.h, s.l)
        }
        break
      }
      case '[':
        stack.push(s)
        s = { ...s, p: [...s.p], h: [...s.h], l: [...s.l], u: [...s.u], lastWidth: -1 }
        break
      case ']': {
        const top = stack.pop()
        if (!top) throw new SprigError('This `]` has no `[` before it.', { from: m.at, to: m.at + 1 })
        s = top
        break
      }
      case '!':
        s.width = m.args.length ? Math.max(0, m.from ? grown(m, 0, g) : num(m, 0)) : s.width * 0.75
        break
      case 'C':
        // `C(color)` sets the color. A module `C` with other values is a plain module.
        if (isColor(m.args[0])) s.color = m.args[0]
        break
      case '{':
        polygons.push(polygon)
        polygon = []
        break
      case '.':
        if (polygon) polygon.push([...s.p])
        break
      case '}':
        if (polygon && polygon.length >= 3) {
          addPoly(polygon, { fill: rgba(s.color), grad: null, across: null, facing: 1, stroke: null, strokeW: 0, birth: m.birth }, newell(polygon))
        }
        polygon = polygons.pop() ?? null
        break
      case '%': {
        // Cut: ignore the remainder of this branch.
        let depth = 0
        let j = i + 1
        for (; j < mods.length; j++) {
          if (mods[j].name === '[') depth++
          else if (mods[j].name === ']' && depth-- === 0) break
        }
        i = j - 1
        break
      }
      default:
        if (m.name[0] === '@') {
          const decl = r.program.shapes.get(m.name.slice(1))
          if (decl) placeShape(decl, m, s, env, rgba, addPoly, g)
        }
    }
  }

  if (prims.length === 0) return { background: r.background, look: r.look, prims: [], bounds: { minX: -1, minY: -1, maxX: 1, maxY: 1 } }
  return { background: r.background, look: r.look, prims: paintOrder(order).map((i) => prims[i]), bounds }
}

/** The normal of a polygon (Newell's method). */
function newell(pts: V3[]): V3 {
  const n: V3 = [0, 0, 0]
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    n[0] += (a[1] - b[1]) * (a[2] + b[2])
    n[1] += (a[2] - b[2]) * (a[0] + b[0])
    n[2] += (a[0] - b[0]) * (a[1] + b[1])
  }
  const len = Math.hypot(n[0], n[1], n[2]) || 1
  return [n[0] / len, n[1] / len, n[2] / len]
}

// ---- shapes ----

interface OutlineDef {
  params: string[]
  defaults: number[]
  /** The half width at the position `u` (0 at the base, 1 at the tip), as a part of the full width. */
  half(u: number, a: number[]): number
}

const OUTLINES: Record<string, OutlineDef> = {
  petal: {
    params: ['length', 'width', 'tip', 'widest'],
    defaults: [1, 0.4, 0.8, 0.4],
    half(u, [, , tip, widest]) {
      const w = Math.min(0.95, Math.max(0.05, widest))
      const base = Math.sin(Math.PI * Math.pow(u, Math.log(0.5) / Math.log(w)))
      // A `tip` of 1 gives a sharp point. A `tip` of 0 gives a round end.
      return 0.5 * Math.pow(Math.max(0, base), 1 - 0.5 * (1 - Math.min(1, Math.max(0, tip))) * u)
    },
  },
  ellipse: {
    params: ['length', 'width'],
    defaults: [1, 0.5],
    half: (u) => Math.sqrt(Math.max(0, u * (1 - u))),
  },
}

export const OUTLINE_NAMES = Object.keys(OUTLINES)

function placeShape(
  decl: ShapeDecl,
  m: Mod,
  s: State,
  env: Env,
  rgba: (c: Color) => RGBA,
  addPoly: (pts: V3[], poly: Omit<Poly, 'k' | 'pts'>, normal: V3) => void,
  g: number,
): void {
  const def = OUTLINES[decl.outline.name]
  if (!def) {
    throw new SprigError(`\`${decl.outline.name}\` is not an outline. Use ${OUTLINE_NAMES.map((n) => '`' + n + '`').join(' or ')}.`, decl.outline.span)
  }
  // The local names: the shape parameters, then the shape coordinates.
  const nf = decl.formals.length
  const values: Value[] = [...m.args, 0, 0]
  // A shape that replaces a shape of the same kind changes its values. A new shape grows from size 0.
  let scale = g
  if (g < 1 && m.from) {
    for (let k = 0; k < nf; k++) values[k] = m.from[k] + ((m.args[k] as number) - m.from[k]) * g
    scale = 1
  }
  env.names = [...decl.formals, 'u', 'v']
  env.values = values
  env.moduleId = m.id

  const a = def.defaults.slice()
  decl.outline.args.forEach((e, k) => {
    if (k >= a.length) throw new SprigError(`\`${decl.outline.name}\` has only ${a.length} values.`, e.span)
    a[k] = evalNumber(e, env, 'An outline value')
  })
  for (const na of decl.outline.named) {
    const k = def.params.indexOf(na.name)
    if (k < 0) throw new SprigError(`\`${decl.outline.name}\` has no value with the name \`${na.name}\`. It has: ${def.params.join(', ')}.`, na.e.span)
    a[k] = evalNumber(na.e, env, 'An outline value')
  }
  const length = a[0] * scale
  const width = a[1] * scale
  if (!(length > 0) || !(width > 0)) return

  const at = (u: number, side: number): V3 => {
    const d = u * length
    const w = side * width * def.half(u, a)
    return [s.p[0] + s.h[0] * d + s.l[0] * w, s.p[1] + s.h[1] * d + s.l[1] * w, s.p[2] + s.h[2] * d + s.l[2] * w]
  }
  const pts: V3[] = []
  for (let k = 0; k <= OUTLINE_STEPS; k++) pts.push(at(0.5 - 0.5 * Math.cos((Math.PI * k) / OUTLINE_STEPS), 1))
  for (let k = OUTLINE_STEPS - 1; k >= 1; k--) pts.push(at(0.5 - 0.5 * Math.cos((Math.PI * k) / OUTLINE_STEPS), -1))

  // The fill: sample the expression along the shape.
  const stops: RGBA[] = []
  let flat = true
  if (decl.fill) {
    for (let k = 0; k < FILL_SAMPLES; k++) {
      values[nf] = k / (FILL_SAMPLES - 1)
      stops.push(rgba(evalColor(decl.fill, env, 'The fill')))
      if (k > 0 && stops[k] !== stops[0] && stops[k].some((v, c) => v !== stops[0][c])) flat = false
    }
  } else {
    stops.push(rgba(s.color))
  }
  values[nf] = 0.5
  const stroke = decl.stroke ? rgba(evalColor(decl.stroke, env, 'The stroke')) : null
  const strokeW = decl.strokeWidth ? Math.max(0, evalNumber(decl.strokeWidth, env, 'The stroke width')) : 0

  // The gradient in the picture. The lines of equal color must be parallel to the
  // picture of the left axis, so the gradient direction is at a right angle to it.
  const bx = s.p[0]
  const by = s.p[1]
  let gx = s.h[0] * length
  let gy = s.h[1] * length
  const ll = Math.hypot(s.l[0], s.l[1])
  if (ll > 1e-6) {
    const nx = -s.l[1] / ll
    const ny = s.l[0] / ll
    const d = gx * nx + gy * ny
    gx = nx * d
    gy = ny * d
  }
  const edgeOn = Math.hypot(gx, gy) < 1e-6 * length
  const mid = stops[stops.length >> 1]
  const widest = a[3] ?? 0.5
  const cx = bx + s.h[0] * length * widest
  const cy = by + s.h[1] * length * widest
  const hw = width / 2

  addPoly(
    pts,
    {
      fill: mid,
      grad: flat || edgeOn ? null : { x0: bx, y0: by, x1: bx + gx, y1: by + gy, stops },
      across: ll > 1e-6 ? [cx - s.l[0] * hw, cy - s.l[1] * hw, cx + s.l[0] * hw, cy + s.l[1] * hw] : null,
      facing: Math.abs(s.u[2]),
      stroke,
      strokeW,
      birth: m.birth,
    },
    [s.u[0], s.u[1], s.u[2]],
  )
}
