// The pipeline: source text to scene. This module has no DOM code. It runs in a
// Web Worker and in Node.

import { derive, deriveAdvance, deriveStart, type DeriveState, type Mod } from './derive'
import { SprigError, type Diagnostic, type Program } from './lang/ast'
import { parse } from './lang/parser'
import { check, resolve, type ParamInfo, type ParamValue, type Resolved } from './resolve'
import type { Scene } from './scene'
import { interpret } from './turtle'

export interface RunOptions {
  /** Parameter values that replace the values in the source. */
  overrides?: Record<string, ParamValue>
  /** A seed that replaces the seed in the source. */
  seed?: number
  /** Stop the derivation after this number of steps. */
  maxSteps?: number
  /**
   * The growth time, in derivation steps. It can be a fraction: at 3.5, the parts
   * of step 4 are at half of their growth. With no value, the plant is fully grown.
   */
  grow?: number
  /** The value of the built-in name `time`, in seconds. */
  time?: number
  maxModules?: number
  /** The maximum time for the run, in milliseconds. */
  timeLimit?: number
}

export interface RunStats {
  modules: number
  prims: number
  parseMs: number
  deriveMs: number
  interpretMs: number
}

export interface RunResult {
  ok: boolean
  diagnostics: Diagnostic[]
  scene: Scene | null
  params: ParamInfo[]
  seed: number
  /** The number of derivation steps that the run used. */
  steps: number
  /** True if the program reads `time`. Then the picture changes with the time. */
  usesTime: boolean
  stats: RunStats
}

interface Parsed {
  program: Program
  diagnostics: Diagnostic[]
  usesTime: boolean
}

let lastSource: string | null = null
let lastParse: Parsed | null = null
/** The last derivation. The growth animation continues it and does not start again for each frame. */
let lastDerive: { key: string; st: DeriveState } | null = null

/** Parses the source. The function keeps the last result, because the app often runs the same text again. */
export function parseCached(source: string): Parsed {
  if (source !== lastSource || !lastParse) {
    const { program, diagnostics } = parse(source)
    const { errors, usesTime } = check(program)
    for (const e of errors) diagnostics.push(toDiagnostic(e))
    lastParse = { program, diagnostics, usesTime }
    lastSource = source
  }
  return lastParse
}

/** Forgets the stored results. Tests use this function. */
export function clearCaches(): void {
  lastSource = lastParse = lastDerive = null
}

function toDiagnostic(e: SprigError): Diagnostic {
  return { message: e.message, from: e.span.from, to: Math.max(e.span.to, e.span.from), severity: 'error' }
}

const now = () => performance.now()

export function run(source: string, opts: RunOptions = {}): RunResult {
  const stats: RunStats = { modules: 0, prims: 0, parseMs: 0, deriveMs: 0, interpretMs: 0 }
  const t0 = now()
  const { program, diagnostics, usesTime } = parseCached(source)
  stats.parseMs = now() - t0
  const fail = (list: Diagnostic[], r?: Resolved): RunResult => ({
    ok: false,
    diagnostics: list,
    scene: null,
    params: r?.params ?? [],
    seed: r?.seed ?? opts.seed ?? 1,
    steps: 0,
    usesTime,
    stats,
  })
  if (diagnostics.length > 0) return fail(diagnostics)
  if (!program.axiom) {
    return fail([{ message: 'The program has no axiom. Add a line such as `axiom: F`.', from: 0, to: 0, severity: 'error' }])
  }

  // The growth time `grow` is in the step `toStep`, at the part `s` of that step.
  const toStep = opts.grow !== undefined ? Math.ceil(Math.max(0, opts.grow)) : opts.maxSteps ?? Infinity
  const s = opts.grow !== undefined ? Math.max(0, opts.grow) - (toStep - 1) : 1

  let r: Resolved | undefined
  try {
    const t1 = now()
    const time = usesTime ? opts.time ?? 0 : 0
    const key = JSON.stringify([opts.overrides ?? {}, opts.seed ?? null, time, opts.maxModules ?? 0]) + source
    let st: DeriveState
    if (lastDerive && lastDerive.key === key && lastDerive.st.step <= toStep) {
      st = lastDerive.st
    } else {
      st = deriveStart(resolve(program, { overrides: opts.overrides, seed: opts.seed, time }))
    }
    r = st.r
    lastDerive = null
    deriveAdvance(st, toStep, { maxModules: opts.maxModules, deadline: opts.timeLimit ? Date.now() + opts.timeLimit : undefined })
    lastDerive = { key, st }
    const t2 = now()
    const scene = interpret(st.mods, r, s < 1 && st.step === toStep ? { step: toStep, s } : undefined)
    stats.deriveMs = t2 - t1
    stats.interpretMs = now() - t2
    stats.modules = st.mods.length
    stats.prims = scene.prims.length
    return { ok: true, diagnostics: [], scene, params: r.params, seed: r.seed, steps: st.step, usesTime, stats }
  } catch (e) {
    if (e instanceof SprigError) return fail([toDiagnostic(e)], r)
    throw e
  }
}

/** Runs the parse, resolve, and derive stages only. Tests use this function. */
export function deriveSource(source: string, opts: RunOptions = {}): Mod[] {
  const { program, diagnostics } = parseCached(source)
  if (diagnostics.length > 0) throw new Error(diagnostics[0].message)
  return derive(resolve(program, opts), { maxSteps: opts.maxSteps, maxModules: opts.maxModules }).mods
}
