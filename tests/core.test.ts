import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fromRgb, mixColor, parseHex, rgbaToHex, toRgba } from '../src/core/color'
import { modsToString } from '../src/core/derive'
import type { ModuleExpr } from '../src/core/lang/ast'
import { parse } from '../src/core/lang/parser'
import { clearCaches, deriveSource, run } from '../src/core/run'
import { sceneHash } from '../src/core/scene'
import { growthBounds } from '../src/render/canvas'
import { toSvg } from '../src/render/svg'
import { crc32, zipStore } from '../src/app/zip'

const derived = (src: string, opts = {}) => modsToString(deriveSource(src, opts))
const count = (text: string, ch: string) => text.split(ch).length - 1

describe('parser', () => {
  it('reads one capital letter as one module, as in ABOP', () => {
    const { program, diagnostics } = parse('axiom: FF+[+F]-Bud Bud2(1, 2)f')
    expect(diagnostics).toEqual([])
    expect(program.axiom!.map((m) => m.name)).toEqual(['F', 'F', '+', '[', '+', 'F', ']', '-', 'Bud', 'Bud2', 'f'])
    expect((program.axiom![9] as ModuleExpr).args.length).toBe(2)
  })

  it('reads `//` as a comment only at the start of a line or after a space', () => {
    const { program } = parse('// a comment\naxiom: F//F // two rolls, then a comment\n')
    expect(program.axiom!.map((m) => m.name).join('')).toBe('F//F')
  })

  it('continues a successor on the next line, and stops at the next statement', () => {
    const { program, diagnostics } = parse('axiom: A\nA -> F\n  [+A]\n  [-A]\nB -> F\nangle 20\n')
    expect(diagnostics).toEqual([])
    expect(program.productions.length).toBe(2)
    expect(program.productions[0].alts[0].mods.length).toBe(9)
    expect(program.angle).not.toBeNull()
  })

  it('tells a stochastic alternative from the turtle symbol `|`', () => {
    const { program, diagnostics } = parse('axiom: A\nA ->\n  | 2: F|F\n  | 1: A\n')
    expect(diagnostics).toEqual([])
    expect(program.productions[0].alts.map((a) => a.mods.map((m) => m.name).join(''))).toEqual(['F|F', 'A'])
  })

  it('reads a parameter with a range, a step, and a label', () => {
    const { program, diagnostics } = parse('param n = 7 in 3..12 step 1 "Buds"\naxiom: F')
    expect(diagnostics).toEqual([])
    const d = program.decls[0]
    expect(d.kind === 'param' && d.label).toBe('Buds')
  })

  it('gives the position of an error and continues with the next statement', () => {
    const src = 'angle 20 +\nparam a = 1\naxiom: F(b)\n'
    const r = run(src)
    expect(r.ok).toBe(false)
    expect(r.diagnostics.length).toBe(2)
    expect(src.slice(r.diagnostics[1].from, r.diagnostics[1].to)).toBe('b')
  })

  it('rejects a module name in an expression', () => {
    expect(parse('axiom: F(Len)').diagnostics[0].message).toMatch(/module name/)
  })
})

describe('derivation', () => {
  it('makes the algae string of ABOP section 1.2', () => {
    expect(derived('steps 5\naxiom: B\nA -> AB\nB -> A')).toBe('ABAABABA')
    expect(derived('steps 7\naxiom: A\nA -> AB\nB -> A').length).toBe(34)
  })

  it('makes 4^n segments for the Koch curve', () => {
    expect(count(derived('steps 4\naxiom: F\nF -> F+F--F+F'), 'F')).toBe(256)
  })

  it('makes the bracketed plant of ABOP figure 1.24 (d)', () => {
    const src = 'steps 2\naxiom: X\nX -> F[+X]F[-X]+X\nF -> FF'
    expect(derived(src)).toBe('FF[+F[+X]F[-X]+X]FF[-F[+X]F[-X]+X]+F[+X]F[-X]+X')
  })

  it('uses conditions and arithmetic on module values', () => {
    const src = 'steps 10\naxiom: A(3)\nA(n) : n > 0 -> F(n * 2) A(n - 1)\nA(n) : n == 0 -> B'
    expect(derived(src)).toBe('F(6)F(4)F(2)B')
  })

  it('stops when no production applies', () => {
    const r = run('steps 50\naxiom: A(3)\nA(n) : n > 0 -> F A(n - 1)')
    expect(r.steps).toBe(3)
  })

  it('stops with an error at the module limit', () => {
    const r = run('steps 40\naxiom: F\nF -> FF', { maxModules: 1000 })
    expect(r.ok).toBe(false)
    expect(r.diagnostics[0].message).toMatch(/more than 1,000 modules/)
  })
})

describe('randomness', () => {
  const src = `
    param lean = 40 in 0..90
    param size = 1 in 0..2
    axiom: A(6)
    A(n) : n > 0 ->
      | 3: F(size ~ 0.2) [ +(lean) F(rand(1, 2)) ] A(n - 1)
      | 1: F(size ~ 0.2) A(n - 1)
  `
  const lengths = (text: string) => [...text.matchAll(/\+\([^)]*\)F\(([^)]*)\)/g)].map((m) => m[1])

  it('gives the same result for the same seed', () => {
    expect(derived(src, { seed: 5 })).toBe(derived(src, { seed: 5 }))
  })

  it('gives a different result for a different seed', () => {
    expect(derived(src, { seed: 5 })).not.toBe(derived(src, { seed: 6 }))
  })

  it('does not change other random values when one parameter changes', () => {
    const a = derived(src, { seed: 5, overrides: { lean: 40 } })
    const b = derived(src, { seed: 5, overrides: { lean: 70 } })
    expect(a).not.toBe(b)
    expect(lengths(a).length).toBeGreaterThan(0)
    expect(lengths(a)).toEqual(lengths(b))
  })

  it('keeps values in the range of `~`', () => {
    const text = derived('steps 1\naxiom: A\nA -> ' + 'F(10 ~ 2)'.repeat(200))
    const values = [...text.matchAll(/F\(([^)]*)\)/g)].map((m) => Number(m[1]))
    expect(Math.min(...values)).toBeGreaterThanOrEqual(8)
    expect(Math.max(...values)).toBeLessThanOrEqual(12)
    expect(new Set(values).size).toBeGreaterThan(150)
  })
})

describe('color', () => {
  it('converts sRGB to OKLCH and back', () => {
    for (const hex of ['#000000', '#ffffff', '#e2706b', '#4b2bd1', '#16261c']) {
      expect(rgbaToHex(toRgba(parseHex(hex)!))).toBe(hex)
    }
  })

  it('mixes white and a color without a hue change', () => {
    const violet = parseHex('#4b2bd1')!
    const mid = mixColor(fromRgb(1, 1, 1), violet, 0.5)
    expect(Math.abs(mid.h - violet.h)).toBeLessThan(0.01)
  })
})

describe('examples', () => {
  const dir = join(__dirname, '..', 'examples')
  const files = readdirSync(dir).filter((f) => f.endsWith('.sprig'))

  it('has the bromeliad study', () => {
    expect(files).toContain('bromeliad.sprig')
  })

  for (const file of files) {
    it(`${file} runs, and gives the same scene each time`, () => {
      const src = readFileSync(join(dir, file), 'utf8')
      const a = run(src)
      expect(a.diagnostics).toEqual([])
      expect(a.scene!.prims.length).toBeGreaterThan(0)
      const b = run(src)
      expect(sceneHash(a.scene!)).toBe(sceneHash(b.scene!))
      expect(toSvg(a.scene!, { width: 400, height: 400 })).toMatch(/^<svg[^]*<\/svg>\s*$/)
    })
  }

  it('gives a different bromeliad for a different seed', () => {
    const src = readFileSync(join(dir, 'bromeliad.sprig'), 'utf8')
    expect(sceneHash(run(src, { seed: 1 }).scene!)).not.toBe(sceneHash(run(src, { seed: 2 }).scene!))
  })
})

describe('growth and time', () => {
  const double = 'steps 6\naxiom: F\nF -> FF'
  const segs = (src: string, opts = {}) => run(src, opts).scene!.prims.filter((p) => p.k === 0)
  const totalLength = (src: string, grow: number) => segs(src, { grow }).reduce((sum, p) => sum + Math.hypot(p.x1 - p.x0, p.y1 - p.y0), 0)

  it('gives the picture of a step at a whole growth time', () => {
    const bromeliad = readFileSync(join(__dirname, '..', 'examples', 'bromeliad.sprig'), 'utf8')
    for (const src of [double, 'steps 5\naxiom: F\nF -> F+F--F+F', bromeliad]) {
      clearCaches()
      const a = sceneHash(run(src, { grow: 3 }).scene!)
      clearCaches()
      expect(a).toBe(sceneHash(run(src, { maxSteps: 3 }).scene!))
    }
  })

  it('grows with no jump when a segment divides', () => {
    expect(totalLength(double, 2)).toBeCloseTo(4, 9)
    expect(totalLength(double, 2.0001)).toBeCloseTo(4, 2)
    expect(totalLength(double, 2.5)).toBeCloseTo(6, 9)
    expect(totalLength(double, 3)).toBeCloseTo(8, 9)
  })

  it('opens a new branch from an angle of 0, and from a length of 0', () => {
    const [, branch] = segs('steps 1\naxiom: A\nA -> F[-(90)F(2)]', { grow: 0.5 })
    // At half of the growth: the length is 1 of 2, and the angle is 45 of 90 degrees.
    expect(Math.hypot(branch.x1 - branch.x0, branch.y1 - branch.y0)).toBeCloseTo(1, 9)
    expect(branch.x1 - branch.x0).toBeCloseTo(Math.SQRT1_2, 9)
    expect(branch.y1 - branch.y0).toBeCloseTo(Math.SQRT1_2, 9)
  })

  it('starts a value from the old value when a module replaces one of the same kind', () => {
    const [seg] = segs('steps 3\naxiom: +(10) F\n+(a) -> +(a + 20)', { grow: 0.5 })
    expect((Math.atan2(seg.x0 - seg.x1, seg.y1 - seg.y0) * 180) / Math.PI).toBeCloseTo(20, 9)
  })

  it('gives the same picture when it continues a stored derivation', () => {
    const src = readFileSync(join(__dirname, '..', 'examples', 'wild-tree.sprig'), 'utf8')
    const fresh = (opts: object) => {
      clearCaches()
      return sceneHash(run(src, opts).scene!)
    }
    const want = [{ grow: 2.5 }, { grow: 9.2 }, { grow: 4.7 }, {}, { grow: 30 }].map((o) => [o, fresh(o)] as const)
    clearCaches()
    for (const [opts, hash] of want) expect(sceneHash(run(src, opts).scene!)).toBe(hash)
  })

  it('knows if a program reads `time`', () => {
    const still = 'axiom: F +(30) F'
    const moving = 'axiom: F +(30 * sin(time * 90)) F'
    expect(run(still).usesTime).toBe(false)
    expect(run(moving).usesTime).toBe(true)
    expect(sceneHash(run(still, { time: 0 }).scene!)).toBe(sceneHash(run(still, { time: 1 }).scene!))
    expect(sceneHash(run(moving, { time: 0 }).scene!)).not.toBe(sceneHash(run(moving, { time: 1 }).scene!))
    expect(sceneHash(run(moving, { time: 1 }).scene!)).toBe(sceneHash(run(moving, { time: 1 }).scene!))
  })

  it('does not let a program use the name `time` for its own value', () => {
    expect(run('param time = 1\naxiom: F').diagnostics[0].message).toMatch(/built-in/)
  })
})

describe('zip', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })

  it('writes one entry for each file', async () => {
    const bytes = new Uint8Array(await zipStore([{ name: 'a.txt', data: new Uint8Array([1, 2, 3]) }, { name: 'b.txt', data: new Uint8Array(0) }]).arrayBuffer())
    const view = new DataView(bytes.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    const end = bytes.length - 22
    expect(view.getUint32(end, true)).toBe(0x06054b50)
    expect(view.getUint16(end + 10, true)).toBe(2)
    expect(view.getUint32(view.getUint32(end + 16, true), true)).toBe(0x02014b50)
  })
})

describe('growth camera', () => {
  const full = { minX: -4, minY: 0, maxX: 4, maxY: 10 }
  const at = (p: number) => ({ minX: -4 * p, minY: 0, maxX: 4 * p, maxY: 10 * p })
  const height = (p: number) => {
    const b = growthBounds(at(p), full)
    return (10 * p) / (b.maxY - b.minY)
  }

  it('shows the full bounds for the full plant', () => {
    const b = growthBounds(full, full)
    for (const k of ['minX', 'minY', 'maxX', 'maxY'] as const) expect(b[k]).toBeCloseTo(full[k], 9)
  })

  it('keeps the plant in the picture, and never makes it smaller when it grows', () => {
    let last = 0
    for (let p = 0.01; p <= 1; p += 0.01) {
      const b = growthBounds(at(p), full)
      expect(b.minY).toBeLessThanOrEqual(1e-9)
      expect(b.maxY).toBeGreaterThanOrEqual(10 * p - 1e-9)
      expect(height(p)).toBeGreaterThanOrEqual(last)
      last = height(p)
    }
    expect(height(0.08)).toBeGreaterThan(0.3)
  })
})

describe('repeat', () => {
  const errors = (src: string) => run(src).diagnostics.map((d) => d.message)

  it('puts the body in the string the given number of times', () => {
    expect(derived('axiom: A repeat(3) { F + } B')).toBe('AF+F+F+B')
    expect(derived('axiom: repeat(0) { F } B')).toBe('B')
    expect(derived('axiom: repeat(-2) { F } B')).toBe('B')
    expect(derived('axiom: repeat(2.7) { F }')).toBe('FF')
  })

  it('works in a rule, with the values of the rule and the parameters', () => {
    const src = 'param parts = 4\nsteps 1\naxiom: Stem(2)\nStem(l) -> repeat(parts) { F(l / parts) }'
    expect(derived(src)).toBe('F(0.5)F(0.5)F(0.5)F(0.5)')
    expect(derived(src, { overrides: { parts: 2 } })).toBe('F(1)F(1)')
  })

  it('gives the counter to the body', () => {
    expect(derived('axiom: repeat(3, i) { F(i) }')).toBe('F(0)F(1)F(2)')
    expect(derived('steps 1\naxiom: A(10)\nA(x) -> repeat(2, i) { F(x + i) }')).toBe('F(10)F(11)')
  })

  it('nests, and the inner block can use the two counters', () => {
    expect(derived('axiom: repeat(2, i) { repeat(2, k) { F(i * 10 + k) } + }')).toBe('F(0)F(1)+F(10)F(11)+')
  })

  it('can continue on more than one line, with branches', () => {
    const src = 'steps 1\naxiom: A\nA -> F repeat(2) {\n  [ +F ]\n  /(90)\n}\n  F'
    expect(derived(src)).toBe('F[+F]/(90)[+F]/(90)F')
  })

  it('keeps the polygon symbols `{` and `}` in the body', () => {
    expect(derived('axiom: repeat(2) { { F . + F . } }')).toBe('{F.+F.}{F.+F.}')
  })

  it('applies the rules to the modules that it makes', () => {
    expect(derived('steps 2\naxiom: A\nA -> repeat(2) { B }\nB -> F')).toBe('FF')
  })

  it('gives different random values to each turn', () => {
    const turns = deriveSource('seed 3\naxiom: repeat(6) { +(0 ~ 30) }').map((m) => m.args[0] as number)
    expect(new Set(turns).size).toBe(6)
    for (const a of turns) expect(Math.abs(a)).toBeLessThanOrEqual(30)
  })

  it('keeps the random values of the first turns when the count changes', () => {
    const src = 'param n = 3\nseed 5\nsteps 1\naxiom: A\nA -> repeat(n) { +(0 ~ 30) F }'
    const three = derived(src)
    const five = derived(src, { overrides: { n: 5 } })
    expect(five.startsWith(three)).toBe(true)
    expect(derived(src)).toBe(three)
    expect(derived(src, { seed: 6 })).not.toBe(three)
  })

  it('does not change the random values of a program that has no repeat block', () => {
    // These values are from version 0.1. A change here changes the pictures of all programs.
    expect(derived('seed 2\nsteps 2\naxiom: A\nA -> +(0 ~ 30) F A')).toBe(derived('seed 2\nsteps 2\naxiom: A\nA -> +(0 ~ 30) F A repeat(0) { F }'))
  })

  it('gives an error for a block that is not complete', () => {
    expect(errors('axiom: repeat(3) { F\nsteps 2')[0]).toMatch(/no closing `}`/)
    expect(errors('axiom: repeat(3) { F')[0]).toMatch(/no closing `}`/)
    expect(errors('axiom: repeat { F }')[0]).toMatch(/number of times/)
    expect(errors('axiom: repeat(3) F')[0]).toMatch(/Expected `{`/)
  })

  it('gives an error for a bad name or a bad count', () => {
    expect(errors('axiom: A(1)\nA(i) -> repeat(2, i) { F }')[0]).toMatch(/already in use/)
    expect(errors('axiom: repeat(2, i) { repeat(2, i) { F } }')[0]).toMatch(/already in use/)
    expect(errors('axiom: repeat(2, time) { F }')[0]).toMatch(/built-in/)
    expect(errors('param repeat = 3\naxiom: F')[0]).toMatch(/keyword/)
    expect(errors('axiom: repeat(n) { F }')[0]).toMatch(/`n` is not defined/)
    expect(errors('axiom: repeat(2, i) { F } F(i)')[0]).toMatch(/`i` is not defined/)
    expect(errors('axiom: repeat(#ff0000) { F }')[0]).toMatch(/must be a number/)
  })

  it('stops a block that makes too many modules', () => {
    expect(errors('axiom: repeat(1000000000) { F }')[0]).toMatch(/more than/)
    expect(errors('axiom: repeat(1000) { repeat(1000) { F } }')[0]).toMatch(/more than/)
  })

  it('finds `time` in a block', () => {
    expect(run('axiom: repeat(2) { +(time) F }').usesTime).toBe(true)
  })

  it('lets a rule continue after a block, and has alternatives after a block', () => {
    const src = 'seed 1\nsteps 1\naxiom: A\nA ->\n  | 1: repeat(2) { F }\n  | 0: repeat(3) { + }'
    expect(derived(src)).toBe('FF')
  })
})
