// The derive stage. It rewrites the module string, one step at a time.

import { isColor } from './color'
import { type Env, type Value, evalExpr, evalNumber } from './eval'
import { hash4, hashCombine, unit } from './hash'
import { SprigError, isRepeat, type Item, type ModuleExpr, type Production } from './lang/ast'
import { makeEnv, type Resolved } from './resolve'

export interface Mod {
  name: string
  args: Value[]
  /**
   * The identity of the module. It comes from the identity of the parent module and
   * the place in the successor. It does not depend on parameter values. The random
   * functions use it, so a change to one parameter does not change other random values.
   */
  id: number
  /** The derivation step that made the module. The growth animation uses this value. */
  birth: number
  /** The source offset of the module, for error messages. */
  at: number
  /**
   * The number values at the start of the growth of this module. A module has them
   * when it replaces a module of the same kind. For example, in `F -> FF` each new
   * `F` starts with half of the length of the old `F`, so the growth has no jump.
   */
  from?: number[]
}

export interface DeriveOptions {
  maxSteps?: number
  maxModules?: number
  /** A time from `Date.now()`. The derivation stops with an error after this time. */
  deadline?: number
}

export interface Derivation {
  mods: Mod[]
  /** The number of steps that changed the string. */
  steps: number
}

/** A derivation that can continue. The growth animation adds one step at a time. */
export interface DeriveState {
  r: Resolved
  env: Env
  mods: Mod[]
  /** The number of steps that changed the string. */
  step: number
  /** True when no production applies, so more steps change nothing. */
  done: boolean
}

const AXIOM_KEY = 0x5eed
const CHOICE_SITE = 0x51ed
const MAX_MODULES = 500_000

export function deriveStart(r: Resolved): DeriveState {
  const axiom = r.program.axiom ?? []
  const env = makeEnv(r)
  const mods: Mod[] = []
  expand(axiom, env, AXIOM_KEY, 0, mods, MAX_MODULES)
  return { r, env, mods, step: 0, done: mods.length === 0 }
}

/** Continues a derivation until the given step, the `steps` limit, or the end of the growth. */
export function deriveAdvance(st: DeriveState, toStep: number, opts: DeriveOptions = {}): void {
  const { r, env } = st
  const limit = Math.min(r.steps, toStep)
  const maxModules = opts.maxModules ?? MAX_MODULES
  const first = r.program.axiom?.[0]
  while (!st.done && st.step < limit) {
    if (opts.deadline && Date.now() > opts.deadline) throw tooSlow(first)
    const step = st.step + 1
    const mods = st.mods
    const next: Mod[] = []
    let changed = false
    for (let i = 0; i < mods.length; i++) {
      const m = mods[i]
      const prods = r.productions.get(m.name)
      const p = prods && match(prods, m, env)
      if (!p) {
        next.push(m)
        continue
      }
      changed = true
      const altIndex = p.alts.length > 1 ? choose(p, m, env, r.seed) : 0
      const succ = p.alts[altIndex].mods
      const base = hashCombine(hashCombine(m.id, p.key), altIndex)
      const start = next.length
      expand(succ, env, base, step, next, maxModules)
      linkGrowth(m, next, start)
      if (next.length > maxModules) {
        throw new SprigError(
          `The plant has more than ${maxModules.toLocaleString('en-US')} modules at step ${step}. Make \`steps\` smaller, or change the rules.`,
          p.span,
        )
      }
      if ((i & 8191) === 8191 && opts.deadline && Date.now() > opts.deadline) throw tooSlow(first)
    }
    if (!changed) {
      st.done = true
      break
    }
    st.mods = next
    st.step = step
  }
}

export function derive(r: Resolved, opts: DeriveOptions = {}): Derivation {
  const st = deriveStart(r)
  deriveAdvance(st, opts.maxSteps ?? Infinity, opts)
  return { mods: st.mods, steps: st.step }
}

const isNumber = (v: Value): v is number => typeof v === 'number'
const drawLength = (m: Mod): number => (m.args.length === 0 ? 1 : isNumber(m.args[0]) ? m.args[0] : 0)

/**
 * Gives start values to the new modules that continue the old module `parent`.
 * Only the modules that are not in a branch (`[ ]`) of the successor continue it.
 */
function linkGrowth(parent: Mod, next: Mod[], start: number): void {
  const name = parent.name
  if (name === 'F' || name === 'f') {
    // The new segments share the length of the old segment.
    const length = drawLength(parent)
    let depth = 0
    let total = 0
    for (let i = start; i < next.length; i++) {
      const c = next[i]
      if (c.name === '[') depth++
      else if (c.name === ']') depth--
      else if (depth === 0 && (c.name === 'F' || c.name === 'f')) total += drawLength(c)
    }
    if (total <= 0) return
    depth = 0
    for (let i = start; i < next.length; i++) {
      const c = next[i]
      if (c.name === '[') depth++
      else if (c.name === ']') depth--
      else if (depth === 0 && (c.name === 'F' || c.name === 'f')) c.from = [(length * drawLength(c)) / total]
    }
  } else if ((name.length === 1 && '+-&^\\/!'.includes(name)) || name[0] === '@') {
    // A turn, a width, or a shape that replaces one of the same kind starts from the old values.
    if (parent.args.length === 0 || !parent.args.every(isNumber)) return
    let depth = 0
    for (let i = start; i < next.length; i++) {
      const c = next[i]
      if (c.name === '[') depth++
      else if (c.name === ']') depth--
      else if (depth === 0 && c.name === name && c.args.length === parent.args.length && c.args.every(isNumber)) {
        c.from = parent.args as number[]
        return
      }
    }
  }
}

function tooSlow(at: Item | undefined): SprigError {
  return new SprigError('The program took too long, and sprig stopped it. Make `steps` smaller.', at?.span ?? { from: 0, to: 0 })
}

/** Finds the first production that applies to the module. Sets the local names in `env`. */
function match(prods: Production[], m: Mod, env: Env): Production | null {
  for (const p of prods) {
    if (p.formals.length !== m.args.length) continue
    env.names = p.formals
    env.values = m.args
    env.moduleId = m.id
    if (p.cond && !evalExpr(p.cond, env)) continue
    return p
  }
  return null
}

function choose(p: Production, m: Mod, env: Env, seed: number): number {
  let total = 0
  const weights = p.alts.map((alt) => {
    const w = alt.weight ? evalExpr(alt.weight, env) : 1
    if (typeof w !== 'number' || !(w >= 0)) throw new SprigError('A weight must be a number that is 0 or larger.', alt.weight!.span)
    total += w
    return w
  })
  if (total <= 0) throw new SprigError('One weight or more must be larger than 0.', p.span)
  let x = unit(hash4(seed, m.id, p.key, CHOICE_SITE)) * total
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i]
    if (x < 0) return i
  }
  return weights.length - 1
}

/**
 * Adds the modules of a module string to `out`. A `repeat` block adds its body
 * the given number of times. Each turn of the block has its own random values.
 */
function expand(items: Item[], env: Env, base: number, birth: number, out: Mod[], maxModules: number): void {
  for (let j = 0; j < items.length; j++) {
    const it = items[j]
    const id = hashCombine(base, j)
    if (!isRepeat(it)) {
      out.push(instantiate(it, env, id, birth))
      continue
    }
    // A count such as 2.7 gives 2 turns. A count below 1 gives no turns.
    const n = Math.floor(evalNumber(it.count, env, 'The number of times') + 1e-9)
    const tooMany = () =>
      new SprigError(`This \`repeat\` block makes more than ${maxModules.toLocaleString('en-US')} modules. Make the number of times smaller.`, {
        from: it.span.from,
        to: it.span.from + 6,
      })
    if (n > maxModules) throw tooMany()
    const { names, values, moduleId } = env
    for (let i = 0; i < n; i++) {
      // The random functions use `moduleId`. This change gives different values to each turn.
      env.moduleId = hashCombine(moduleId, i + 1)
      if (it.index) {
        env.names = [...names, it.index]
        env.values = [...values, i]
      }
      expand(it.body, env, hashCombine(id, i), birth, out, maxModules)
      if (out.length > maxModules) throw tooMany()
    }
    env.names = names
    env.values = values
    env.moduleId = moduleId
  }
}

function instantiate(m: ModuleExpr, env: Env, id: number, birth: number): Mod {
  const args: Value[] = new Array(m.args.length)
  for (let k = 0; k < args.length; k++) {
    const v = evalExpr(m.args[k], env)
    if (typeof v === 'number' && !Number.isFinite(v)) throw new SprigError('This value is not a finite number.', m.args[k].span)
    args[k] = v
  }
  return { name: m.name, args, id, birth, at: m.span.from }
}

/** Writes a module string as text. Tests and debug views use this function. */
export function modsToString(mods: Mod[], digits = 4): string {
  const fmt = (v: Value): string => {
    if (typeof v === 'number') return String(+v.toFixed(digits))
    if (isColor(v)) return `oklch(${+v.l.toFixed(3)} ${+v.c.toFixed(3)} ${+v.h.toFixed(1)})`
    if (typeof v === 'object') return `(${v.v.join(',')})`
    return String(v)
  }
  return mods.map((m) => (m.args.length ? `${m.name}(${m.args.map(fmt).join(',')})` : m.name)).join('')
}
