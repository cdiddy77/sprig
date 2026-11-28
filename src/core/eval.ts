// The expression evaluator.

import { type Color, fromRgb, hslToColor, isColor, mixColor, oklch } from './color'
import { hash4, unit } from './hash'
import { SprigError, type CallExpr, type Expr } from './lang/ast'

export interface Vec {
  kind: 'vec'
  v: number[]
}
export type Value = number | boolean | string | Color | Vec

export interface Palette {
  stops: { at: number; color: Color }[]
}

export interface Env {
  globals: Map<string, Value>
  palettes: Map<string, Palette>
  /** The local names, for example the parameters of a production. */
  names: string[]
  values: Value[]
  seed: number
  /** The identity of the module that is the context of the random functions. */
  moduleId: number
}

export function typeName(v: Value): string {
  if (typeof v === 'number') return 'a number'
  if (typeof v === 'boolean') return 'true or false'
  if (typeof v === 'string') return 'text'
  return isColor(v) ? 'a color' : 'a vector'
}

export function samplePalette(p: Palette, t: number): Color {
  const s = p.stops
  if (t <= s[0].at) return s[0].color
  for (let i = 1; i < s.length; i++) {
    if (t <= s[i].at) {
      const d = s[i].at - s[i - 1].at
      return d <= 0 ? s[i].color : mixColor(s[i - 1].color, s[i].color, (t - s[i - 1].at) / d)
    }
  }
  return s[s.length - 1].color
}

/**
 * A random number from 0 to 1. The value depends only on the seed, the module,
 * the place in the source (`site`), and the index `k`. It does not depend on the
 * order of evaluation.
 */
function rnd(env: Env, site: number, k: number): number {
  return unit(hash4(env.seed, env.moduleId, site, k))
}

const D2R = Math.PI / 180
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x)

type Fn = (a: Value[], env: Env, node: CallExpr) => Value

function nums(a: Value[], node: CallExpr): number[] {
  for (let i = 0; i < a.length; i++) {
    if (typeof a[i] !== 'number') throw new SprigError(`\`${node.name}\` needs a number here, but got ${typeName(a[i])}.`, node.args[i]?.span ?? node.span)
  }
  return a as number[]
}

function col(a: Value[], i: number, node: CallExpr): Color {
  const v = a[i]
  if (!isColor(v)) throw new SprigError(`\`${node.name}\` needs a color here, but got ${typeName(v)}.`, node.args[i]?.span ?? node.span)
  return v
}

const math1 = (f: (x: number) => number): [number, number, Fn] => [1, 1, (a, _e, n) => f(nums(a, n)[0])]

/** Each entry: the minimum and maximum number of arguments, and the function. Angles are in degrees. */
const FUNCS: Record<string, [number, number, Fn]> = {
  sin: math1((x) => Math.sin(x * D2R)),
  cos: math1((x) => Math.cos(x * D2R)),
  tan: math1((x) => Math.tan(x * D2R)),
  asin: math1((x) => Math.asin(x) / D2R),
  acos: math1((x) => Math.acos(x) / D2R),
  atan: math1((x) => Math.atan(x) / D2R),
  sqrt: math1(Math.sqrt),
  abs: math1(Math.abs),
  floor: math1(Math.floor),
  ceil: math1(Math.ceil),
  round: math1(Math.round),
  exp: math1(Math.exp),
  log: math1(Math.log),
  atan2: [2, 2, (a, _e, n) => Math.atan2(nums(a, n)[0], a[1] as number) / D2R],
  pow: [2, 2, (a, _e, n) => Math.pow(nums(a, n)[0], a[1] as number)],
  min: [1, 99, (a, _e, n) => Math.min(...nums(a, n))],
  max: [1, 99, (a, _e, n) => Math.max(...nums(a, n))],
  clamp: [3, 3, (a, _e, n) => clamp(nums(a, n)[0], a[1] as number, a[2] as number)],
  smooth: [
    3,
    3,
    (a, _e, n) => {
      const [lo, hi, x] = nums(a, n)
      const t = clamp((x - lo) / (hi - lo || 1), 0, 1)
      return t * t * (3 - 2 * t)
    },
  ],
  if: [3, 3, (a) => (a[0] ? a[1] : a[2])],
  mix: [
    3,
    3,
    (a, _e, n) => {
      if (typeof a[2] !== 'number') throw new SprigError('The third value of `mix` must be a number.', n.args[2].span)
      if (isColor(a[0]) && isColor(a[1])) return mixColor(a[0], a[1], a[2])
      if (typeof a[0] === 'number' && typeof a[1] === 'number') return a[0] + (a[1] - a[0]) * a[2]
      throw new SprigError('`mix` needs two colors or two numbers.', n.span)
    },
  ],
  // Random functions.
  rand: [
    0,
    2,
    (a, env, n) => {
      const u = rnd(env, n.site, 0)
      if (a.length === 0) return u
      const [lo, hi] = nums(a, n)
      return a.length === 1 ? u * lo : lo + (hi - lo) * u
    },
  ],
  gauss: [
    2,
    2,
    (a, env, n) => {
      const [m, s] = nums(a, n)
      const u1 = (rnd(env, n.site, 0) * 4294967296 + 0.5) / 4294967296
      const u2 = rnd(env, n.site, 1)
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
      return m + s * clamp(z, -3, 3)
    },
  ],
  pick: [1, 99, (a, env, n) => a[Math.min(a.length - 1, Math.floor(rnd(env, n.site, 0) * a.length))]],
  // Color functions.
  oklch: [3, 4, (a, _e, n) => oklch(nums(a, n)[0], a[1] as number, a[2] as number, (a[3] as number) ?? 1)],
  rgb: [3, 3, (a, _e, n) => fromRgb(nums(a, n)[0] / 255, (a[1] as number) / 255, (a[2] as number) / 255)],
  hsl: [3, 3, (a, _e, n) => hslToColor(nums(a, n)[0], a[1] as number, a[2] as number)],
  lighten: [2, 2, (a, _e, n) => ((c) => oklch(c.l + (a[1] as number), c.c, c.h, c.a))(col(a, 0, n))],
  darken: [2, 2, (a, _e, n) => ((c) => oklch(c.l - (a[1] as number), c.c, c.h, c.a))(col(a, 0, n))],
  hue: [2, 2, (a, _e, n) => ((c) => oklch(c.l, c.c, c.h + (a[1] as number), c.a))(col(a, 0, n))],
  alpha: [2, 2, (a, _e, n) => ((c) => oklch(c.l, c.c, c.h, a[1] as number))(col(a, 0, n))],
  vary: [
    2,
    4,
    (a, env, n) => {
      const c = col(a, 0, n)
      const d = (i: number) => (2 * rnd(env, n.site, i) - 1) * ((a[i] as number) ?? 0)
      return oklch(clamp(c.l + d(1), 0, 1), Math.max(0, c.c + d(2)), c.h + d(3), c.a)
    },
  ],
}

export const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  /** The golden angle in degrees. */
  golden: 137.50776405003785,
}

export const FUNCTION_NAMES = Object.keys(FUNCS)

export function functionArity(name: string): [number, number] | null {
  const f = FUNCS[name]
  return f ? [f[0], f[1]] : null
}

function needNum(v: Value, e: Expr, op: string): number {
  if (typeof v !== 'number') throw new SprigError(`\`${op}\` needs a number, but got ${typeName(v)}.`, e.span)
  return v
}

export function evalExpr(e: Expr, env: Env): Value {
  switch (e.t) {
    case 'num':
    case 'bool':
    case 'str':
    case 'color':
      return e.v
    case 'var': {
      const i = env.names.lastIndexOf(e.name)
      if (i >= 0) return env.values[i]
      const g = env.globals.get(e.name)
      if (g !== undefined) return g
      const c = CONSTANTS[e.name]
      if (c !== undefined) return c
      throw new SprigError(`The name \`${e.name}\` is not defined.`, e.span)
    }
    case 'un': {
      const v = evalExpr(e.e, env)
      if (e.op === '!') return !v
      return -needNum(v, e.e, '-')
    }
    case 'vec':
      return { kind: 'vec', v: e.items.map((it) => needNum(evalExpr(it, env), it, ',')) }
    case 'bin': {
      const op = e.op
      if (op === '&&') return Boolean(evalExpr(e.l, env)) && Boolean(evalExpr(e.r, env))
      if (op === '||') return Boolean(evalExpr(e.l, env)) || Boolean(evalExpr(e.r, env))
      const lv = evalExpr(e.l, env)
      const rv = evalExpr(e.r, env)
      if (op === '==') return lv === rv
      if (op === '!=') return lv !== rv
      const a = needNum(lv, e.l, op)
      const b = needNum(rv, e.r, op)
      switch (op) {
        case '+':
          return a + b
        case '-':
          return a - b
        case '*':
          return a * b
        case '/':
          return a / b
        case '%':
          return a - b * Math.floor(a / b)
        case '^':
          return Math.pow(a, b)
        case '<':
          return a < b
        case '<=':
          return a <= b
        case '>':
          return a > b
        case '>=':
          return a >= b
        case '~':
          return a + (2 * rnd(env, e.site, 0) - 1) * b
      }
      throw new SprigError(`The operator \`${op}\` is not known.`, e.span)
    }
    case 'call': {
      const pal = env.palettes.get(e.name)
      if (pal) {
        if (e.args.length !== 1) throw new SprigError(`The palette \`${e.name}\` needs one number from 0 to 1.`, e.span)
        return samplePalette(pal, needNum(evalExpr(e.args[0], env), e.args[0], e.name))
      }
      const f = FUNCS[e.name]
      if (!f) throw new SprigError(`The function \`${e.name}\` is not known.`, e.span)
      if (e.args.length < f[0] || e.args.length > f[1]) {
        const want = f[0] === f[1] ? `${f[0]}` : `${f[0]} to ${f[1]}`
        throw new SprigError(`\`${e.name}\` needs ${want} value(s), but got ${e.args.length}.`, e.span)
      }
      const args: Value[] = []
      for (const a of e.args) args.push(evalExpr(a, env))
      const out = f[2](args, env, e)
      if (typeof out === 'number' && Number.isNaN(out)) throw new SprigError(`\`${e.name}\` gave a result that is not a number.`, e.span)
      return out
    }
  }
}

export function evalNumber(e: Expr, env: Env, what: string): number {
  const v = evalExpr(e, env)
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new SprigError(`${what} must be a number.`, e.span)
  return v
}

export function evalColor(e: Expr, env: Env, what: string): Color {
  const v = evalExpr(e, env)
  if (!isColor(v)) throw new SprigError(`${what} must be a color, but got ${typeName(v)}.`, e.span)
  return v
}
