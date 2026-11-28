import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fromRgb, mixColor, parseHex, rgbaToHex, toRgba } from '../src/core/color'
import { modsToString } from '../src/core/derive'
import { parse } from '../src/core/lang/parser'
import { deriveSource, run } from '../src/core/run'
import { sceneHash } from '../src/core/scene'
import { toSvg } from '../src/render/svg'

const derived = (src: string, opts = {}) => modsToString(deriveSource(src, opts))
const count = (text: string, ch: string) => text.split(ch).length - 1

describe('parser', () => {
  it('reads one capital letter as one module, as in ABOP', () => {
    const { program, diagnostics } = parse('axiom: FF+[+F]-Bud Bud2(1, 2)f')
    expect(diagnostics).toEqual([])
    expect(program.axiom!.map((m) => m.name)).toEqual(['F', 'F', '+', '[', '+', 'F', ']', '-', 'Bud', 'Bud2', 'f'])
    expect(program.axiom![9].args.length).toBe(2)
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
