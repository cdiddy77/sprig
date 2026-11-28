// The resolve stage. It gives a value to each parameter, constant, palette, and setting.

import { type Color, type RGBA, isColor, parseHex, rgbaToHex, toRgba } from './color'
import { CONSTANTS, type Env, type Palette, type Value, evalColor, evalExpr, evalNumber, functionArity, typeName } from './eval'
import { SprigError, isRepeat, type Expr, type Item, type Production, type Program } from './lang/ast'

export type ParamValue = number | string | boolean

/** The data that the panel needs to make one control. */
export interface ParamInfo {
  name: string
  label: string
  type: 'number' | 'int' | 'color' | 'bool'
  value: ParamValue
  min: number
  max: number
  step: number
}

export interface Resolved {
  program: Program
  globals: Map<string, Value>
  palettes: Map<string, Palette>
  params: ParamInfo[]
  seed: number
  steps: number
  angle: number
  tropism: { dir: [number, number, number]; strength: number } | null
  background: RGBA[]
  look: { shading: number; outline: number }
  productions: Map<string, Production[]>
}

export interface ResolveOptions {
  overrides?: Record<string, ParamValue>
  seed?: number
  /** The value of the built-in name `time`, in seconds. */
  time?: number
}

const LOOK_NAMES = ['shading', 'outline']
export const DEFAULT_BACKGROUND: RGBA = [0.063, 0.086, 0.07, 1]

export function makeEnv(r: Pick<Resolved, 'globals' | 'palettes' | 'seed'>): Env {
  return { globals: r.globals, palettes: r.palettes, names: [], values: [], seed: r.seed, moduleId: 0 }
}

export function resolve(program: Program, opts: ResolveOptions = {}): Resolved {
  const globals = new Map<string, Value>([['time', opts.time ?? 0]])
  const palettes = new Map<string, Palette>()
  const seed = opts.seed ?? program.seed?.value ?? 1
  const env = makeEnv({ globals, palettes, seed })
  const params: ParamInfo[] = []

  for (const d of program.decls) {
    if (d.kind === 'const') {
      globals.set(d.name, evalExpr(d.value, env))
    } else if (d.kind === 'palette') {
      palettes.set(d.name, makePalette(d.stops, env))
    } else {
      let v = evalExpr(d.value, env)
      const over = opts.overrides?.[d.name]
      const label = d.label ?? d.name
      if (isColor(v)) {
        if (typeof over === 'string') v = parseHex(over) ?? v
        params.push({ name: d.name, label, type: 'color', value: rgbaToHex(toRgba(v as Color)), min: 0, max: 0, step: 0 })
      } else if (typeof v === 'boolean') {
        if (typeof over === 'boolean') v = over
        params.push({ name: d.name, label, type: 'bool', value: v, min: 0, max: 1, step: 1 })
      } else if (typeof v === 'number') {
        if (typeof over === 'number') v = over
        let min = v > 0 ? 0 : v < 0 ? 2 * v : 0
        let max = v > 0 ? 2 * v : v < 0 ? 0 : 1
        if (d.min && d.max) {
          min = evalNumber(d.min, env, 'The start of the range')
          max = evalNumber(d.max, env, 'The end of the range')
          if (max <= min) throw new SprigError('The end of the range must be larger than the start.', d.max.span)
        }
        const step = d.step ? evalNumber(d.step, env, 'The step') : 0
        if (step < 0) throw new SprigError('The step must be larger than 0.', d.step!.span)
        const isInt = step > 0 && Number.isInteger(step) && Number.isInteger(min)
        params.push({ name: d.name, label, type: isInt ? 'int' : 'number', value: v, min, max, step })
      } else {
        throw new SprigError(`A parameter must be a number, a color, or true or false. This value is ${typeName(v)}.`, d.value.span)
      }
      globals.set(d.name, v)
    }
  }

  const num = (e: Expr | null, what: string, def: number) => (e ? evalNumber(e, env, what) : def)
  const steps = Math.max(0, Math.floor(num(program.steps, 'The number of steps', 5)))
  const angle = num(program.angle, 'The angle', 25)

  let tropism: Resolved['tropism'] = null
  if (program.tropism) {
    const d = evalExpr(program.tropism.dir, env)
    if (typeof d !== 'object' || isColor(d) || d.v.length !== 3) {
      throw new SprigError('The tropism direction needs three numbers, for example `(0, -1, 0)`.', program.tropism.dir.span)
    }
    const len = Math.hypot(d.v[0], d.v[1], d.v[2]) || 1
    tropism = { dir: [d.v[0] / len, d.v[1] / len, d.v[2] / len], strength: num(program.tropism.strength, 'The tropism strength', 0.1) }
  }

  const background = program.background.map((e) => toRgba(evalColor(e, env, 'The background')))
  if (background.length === 0) background.push(DEFAULT_BACKGROUND)

  const look = { shading: 0.6, outline: 0 }
  for (const l of program.looks) {
    if (!LOOK_NAMES.includes(l.name)) throw new SprigError(`\`${l.name}\` is not a look setting. Use ${LOOK_NAMES.map((n) => '`' + n + '`').join(' or ')}.`, l.span)
    look[l.name as 'shading' | 'outline'] = Math.max(0, Math.min(1, evalNumber(l.value, env, 'A look setting')))
  }

  const productions = new Map<string, Production[]>()
  for (const p of program.productions) {
    const list = productions.get(p.name)
    if (list) list.push(p)
    else productions.set(p.name, [p])
  }

  return { program, globals, palettes, params, seed, steps, angle, tropism, background, look, productions }
}

function makePalette(stops: { color: Expr; at: Expr | null }[], env: Env): Palette {
  const colors = stops.map((s) => evalColor(s.color, env, 'A palette stop'))
  const at: (number | null)[] = stops.map((s) => (s.at ? evalNumber(s.at, env, 'A palette position') : null))
  if (at[0] === null) at[0] = 0
  if (at[at.length - 1] === null) at[at.length - 1] = 1
  // A stop with no position goes at an even distance between its neighbors.
  for (let i = 1; i < at.length - 1; i++) {
    if (at[i] !== null) continue
    let j = i
    while (at[j] === null) j++
    const a = at[i - 1] as number
    const b = at[j] as number
    for (let k = i; k < j; k++) at[k] = a + ((b - a) * (k - i + 1)) / (j - i + 1)
  }
  return { stops: colors.map((color, i) => ({ color, at: at[i] as number })) }
}

// ---- static checks ----

/**
 * Finds errors that do not depend on values: a name that is not defined, a function
 * that is not known, and a shape that is not defined. These checks give an error
 * while the user types, and not only when a rule runs.
 */
export function check(program: Program): { errors: SprigError[]; usesTime: boolean } {
  const errors: SprigError[] = []
  /** True if the program reads `time`. Then the picture changes with the time. */
  let usesTime = false
  const globals = new Set<string>([...Object.keys(CONSTANTS), 'time'])
  const palettes = new Set<string>()
  for (const d of program.decls) (d.kind === 'palette' ? palettes : globals).add(d.name)

  const expr = (e: Expr | null, scope: string[]): void => {
    if (!e) return
    switch (e.t) {
      case 'var':
        if (e.name === 'time' && !scope.includes('time')) usesTime = true
        if (!scope.includes(e.name) && !globals.has(e.name)) {
          const hint = palettes.has(e.name) ? ` \`${e.name}\` is a palette. Give it a position, for example \`${e.name}(0.5)\`.` : ''
          errors.push(new SprigError(`The name \`${e.name}\` is not defined.${hint}`, e.span))
        }
        break
      case 'un':
        expr(e.e, scope)
        break
      case 'bin':
        expr(e.l, scope)
        expr(e.r, scope)
        break
      case 'vec':
        e.items.forEach((it) => expr(it, scope))
        break
      case 'call':
        if (!palettes.has(e.name) && !functionArity(e.name)) errors.push(new SprigError(`The function \`${e.name}\` is not known.`, e.span))
        e.args.forEach((a) => expr(a, scope))
        break
    }
  }
  const mods = (list: Item[], scope: string[]): void => {
    for (const m of list) {
      if (isRepeat(m)) {
        expr(m.count, scope)
        mods(m.body, m.index ? [...scope, m.index] : scope)
        continue
      }
      m.args.forEach((a) => expr(a, scope))
      if (m.name[0] === '@') {
        const shape = program.shapes.get(m.name.slice(1))
        if (!shape) errors.push(new SprigError(`The shape \`${m.name.slice(1)}\` is not defined.`, m.span))
        else if (shape.formals.length !== m.args.length) {
          errors.push(new SprigError(`The shape \`${shape.name}\` needs ${shape.formals.length} value(s), but got ${m.args.length}.`, m.span))
        }
      }
    }
  }

  for (const d of program.decls) {
    if (d.kind === 'palette') d.stops.forEach((s) => (expr(s.color, []), expr(s.at, [])))
    else expr(d.value, [])
    if (d.kind === 'param') [d.min, d.max, d.step].forEach((e) => expr(e, []))
  }
  ;[program.steps, program.angle, program.tropism?.dir ?? null, program.tropism?.strength ?? null, ...program.background].forEach((e) => expr(e, []))
  program.looks.forEach((l) => expr(l.value, []))
  if (program.axiom) mods(program.axiom, [])
  for (const p of program.productions) {
    expr(p.cond, p.formals)
    for (const alt of p.alts) {
      expr(alt.weight, p.formals)
      mods(alt.mods, p.formals)
    }
  }
  for (const s of program.shapes.values()) {
    const scope = [...s.formals, 'u', 'v']
    s.outline.args.forEach((a) => expr(a, scope))
    s.outline.named.forEach((a) => expr(a.e, scope))
    expr(s.fill, scope)
    expr(s.stroke, scope)
    expr(s.strokeWidth, scope)
  }
  return { errors, usesTime }
}
