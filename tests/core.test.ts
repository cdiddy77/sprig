import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fromRgb, mixColor, parseHex, rgbaToHex, toRgba } from '../src/core/color'
import { modsToString } from '../src/core/derive'
import type { ModuleExpr } from '../src/core/lang/ast'
import { FORMAT_WIDTH, format, mapPosition, wrapComment } from '../src/core/lang/format'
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

describe('format', () => {
  const fmt = (src: string) => {
    const r = format(src)
    expect(r.ok).toBe(true)
    return r.text
  }
  /** The formatter must not change the picture. */
  const samePicture = (src: string) => {
    const a = run(src)
    const b = run(fmt(src))
    expect(a.ok && b.ok).toBe(true)
    expect(sceneHash(b.scene!)).toBe(sceneHash(a.scene!))
  }
  const longest = (text: string) => Math.max(...text.split('\n').map((l) => l.length))

  it('keeps a short rule on one line, and makes the spaces regular', () => {
    expect(fmt('axiom:   F\nF   ->  F [ +(  30 )  F ]   F\n')).toBe('axiom: F\nF -> F [ +(30) F ] F\n')
    expect(fmt('param a=1 in 0..2   step 0.5 "A"\naxiom:F(a*2,1+a)')).toBe('param a = 1 in 0..2 step 0.5 "A"\naxiom: F(a * 2, 1 + a)\n')
  })

  it('puts one module on each line when a rule is too long for one line', () => {
    const src = 'axiom: A(1, 0.1)\nA(l, w) -> !(w) F(l) [ &(45) B(l * 0.6, w * 0.7) ] /(137.5) A(l * 0.9, w * 0.7)\n'
    expect(fmt(src)).toBe(
      ['axiom: A(1, 0.1)', 'A(l, w) ->', '  !(w)', '  F(l)', '  [ &(45) B(l * 0.6, w * 0.7) ]', '  /(137.5)', '  A(l * 0.9, w * 0.7)', ''].join('\n'),
    )
  })

  it('indents the modules of a branch and of a repeat block', () => {
    const src = 'axiom: A\nA -> C(#888888) repeat(4, i) { F(1 + i) [ +(30 + i * 5) F(0.5) @Leaf(0.4 + 0.1 * i) /(90) @Leaf(0.4 + 0.1 * i) ] }\nshape Leaf(s) = petal(length: s)'
    expect(fmt(src)).toBe(`axiom: A
A ->
  C(#888888)
  repeat(4, i) {
    F(1 + i)
    [
      +(30 + i * 5)
      F(0.5)
      @Leaf(0.4 + 0.1 * i)
      /(90)
      @Leaf(0.4 + 0.1 * i)
    ]
  }
shape Leaf(s) = petal(length: s)
`)
    samePicture(src)
  })

  it('starts one long block on the line of the head', () => {
    const src = 'axiom: repeat(6, i) { [ /(i * 60) &(40 + i) F(1) F(0.5 + i * 0.1) F(0.25) ] }'
    expect(fmt(src)).toBe('axiom: repeat(6, i) {\n  [ /(i * 60) &(40 + i) F(1) F(0.5 + i * 0.1) F(0.25) ]\n}\n')
  })

  it('keeps modules together that have no space between them', () => {
    expect(fmt('axiom: X\nX -> F-[[X]+X]+F[+FX]-X\nF -> FF\n')).toBe('axiom: X\nX -> F-[[X]+X]+F[+FX]-X\nF -> FF\n')
    const long = 'axiom: F\nF -> ' + 'F[+F]F[-F]'.repeat(9) + '\n'
    const out = fmt(long)
    expect(longest(out)).toBeLessThanOrEqual(FORMAT_WIDTH)
    expect(fmt(out)).toBe(out)
    samePicture('steps 2\n' + long)
  })

  it('does not make a comment from two rolls', () => {
    expect(fmt('axiom: F//F\n')).toBe('axiom: F/ /F\n')
    // In a long string, the two rolls are on two lines. The text after `F(1) //` is a comment.
    const out = fmt('axiom: F//F ' + 'F(1) '.repeat(14) + '//F\n')
    expect(parse(out).program.axiom!.map((m) => m.name).join('')).toBe('F//F' + 'F'.repeat(14))
    expect(out).toContain('  F/\n  /F\n')
    expect(fmt(out)).toBe(out)
  })

  it('puts each alternative on its own line', () => {
    expect(fmt('axiom: F\nF -> | 2 : F [ + F ] | 1:F\n')).toBe('axiom: F\nF ->\n  | 2: F [ + F ]\n  | 1: F\n')
    const src = 'seed 3\nsteps 4\naxiom: F\nF -> | 2: F [ +(20 ~ 5) F ] [ -(20 ~ 5) F ] F(0.5 ~ 0.1) F(0.25) F(0.1) | 1: F\n'
    expect(fmt(src)).toContain('  | 2:\n    F\n    [ +(20 ~ 5) F ]\n')
    samePicture(src)
  })

  it('keeps the parentheses that the program needs, and the parentheses of the author', () => {
    const src = 'axiom: F((1 + 2) * 3, 1 - (2 - 3), -(1 + 2), 2 ^ 3 ^ 2, (2 ^ 3) ^ 2, (-2) ^ 2, -2 ^ 2, (4 * 5) + 1, 1 ~ 2 + 3, (1 ~ 2) + 3, !(1 > 2) || 3 < 4)\n'
    const out = fmt(src)
    expect(out.replace(/\s+/g, ' ')).toBe(
      'axiom: F((1 + 2) * 3, 1 - (2 - 3), -(1 + 2), 2 ^ 3 ^ 2, (2 ^ 3) ^ 2, (-2) ^ 2, -2 ^ 2, (4 * 5) + 1, 1 ~ 2 + 3, (1 ~ 2) + 3, !(1 > 2) || 3 < 4) ',
    )
    expect(longest(out)).toBeLessThanOrEqual(FORMAT_WIDTH)
  })

  it('divides a long expression only between parentheses', () => {
    const src = 'param wind = 2\nparam levels = 4\nparam bend = 10\naxiom: A(1, 2)\nA(n, k) -> +((0 ~ bend) + wind * (1 - n / (levels + 1)) * sin(time * 80 + n * 60 + k * 25)) F\n'
    const out = fmt(src)
    expect(longest(out)).toBeLessThanOrEqual(FORMAT_WIDTH)
    expect(out).toContain('A(n, k) ->\n  +((0 ~ bend) +\n')
    samePicture(src)
    // The value of a `param` is not between parentheses, so the line stays long.
    const long = format('param speed = 1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11 + 12 + 13 + 14 + 15 + 16\naxiom: F(speed)\n')
    expect(long.ok).toBe(true)
    expect(long.long).toBe(1)
  })

  it('formats a palette and a shape', () => {
    const src =
      'param c = #6f4df0\npalette scale = #ffe6f4, mix(#ffffff, c, 0.12) @0.2, lighten(c, 0.16) @ 0.48, c @0.74, darken(c, 0.1)\naxiom: @Scale(1)\nshape Scale(len) = petal(length: len, width: len * 0.54, tip: 1, widest: 0.42) stroke #000000 width 0.01 fill vary(scale(u), 0.03, 0.01, 8)\n'
    expect(fmt(src)).toBe(`param c = #6f4df0
palette scale =
  #ffe6f4,
  mix(#ffffff, c, 0.12) @0.2,
  lighten(c, 0.16) @0.48,
  c @0.74,
  darken(c, 0.1)
axiom: @Scale(1)
shape Scale(len) = petal(length: len, width: len * 0.54,
    tip: 1, widest: 0.42)
  stroke #000000 width 0.01
  fill vary(scale(u), 0.03, 0.01, 8)
`)
    samePicture(src)
  })

  it('keeps the comments, and divides a long comment', () => {
    const src = `// A title.
// This comment is much longer than sixty characters, so the formatter divides it at a space.


seed 2   // the seed
axiom: A // start
A -> F(1) // forward
  // then a branch
  [ +(30) F(0.5) ]
  F(1)
`
    expect(fmt(src)).toBe(`// A title.
// This comment is much longer than sixty characters, so the
// formatter divides it at a space.

seed 2 // the seed
axiom: A // start
A ->
  F(1) // forward
  // then a branch
  [ +(30) F(0.5) ]
  F(1)
`)
    samePicture(src)
    expect(wrapComment('//   keep   this', 60)).toEqual(['//   keep   this'])
    expect(wrapComment('// ' + 'x'.repeat(80), 60)).toEqual(['// ' + 'x'.repeat(80)])
  })

  it('puts a comment that does not fit at the end of a line before the statement', () => {
    const out = fmt('param lean = 58 in 20..85 "Spike angle" // the angle from the main axis\naxiom: F(lean)\n')
    expect(out).toBe('// the angle from the main axis\nparam lean = 58 in 20..85 "Spike angle"\naxiom: F(lean)\n')
  })

  it('leaves a statement as it is when a comment is in an expression', () => {
    const src = 'axiom: F(1, // the length\n   2)   F\n'
    expect(fmt(src)).toBe('axiom: F(1, // the length\n   2)   F\n')
  })

  it('leaves text with an error as it is, and formats the other statements', () => {
    const src = 'steps   3\naxiom:   F\nparam  = 3\n  F   ->  F  F\n'
    const r = format(src)
    expect(r.ok).toBe(true)
    expect(r.text).toBe('steps 3\naxiom: F\nparam  = 3\nF -> F F\n')
    expect(parse(src).diagnostics.length).toBe(1)
    expect(parse(r.text).diagnostics.map((d) => d.message)).toEqual(parse(src).diagnostics.map((d) => d.message))
    expect(format('').text).toBe('')
    expect(format('\n\n// only a comment\n\n').text).toBe('// only a comment\n')
  })

  it('gives the same random values when `|` (turn around) starts a line', () => {
    // The parser examines `| -(20 ~ 5)` as a possible alternative. This must not use a number for `~`.
    const one = 'seed 3\nsteps 3\naxiom: A\nA -> | -(20 ~ 15) F(1 ~ 0.5) [ +(40 ~ 20) A ] A\n'
    const two = 'seed 3\nsteps 3\naxiom: A\nA ->\n  |\n  -(20 ~ 15) F(1 ~ 0.5) [ +(40 ~ 20) A ] A\n'
    expect(sceneHash(run(two).scene!)).toBe(sceneHash(run(one).scene!))
  })

  it('does not change the random values of a program', () => {
    samePicture(
      'seed 9\nsteps 5\nparam bend = 20\naxiom: !(0.05) A(4)\nA(n) : n > 0 -> F(1 ~ 0.3) [ +(rand(10, 50)) /(pick(0, 90, 180)) A(n - 1) ] [ -(30 ~ 8) C(vary(#7fb069, 0.1, 0.05, 20)) A(n - 1) ] &(gauss(0, bend)) A(n - 1)\n',
    )
  })

  it('leaves each example as it is, and no line of an example is too long', () => {
    const dir = join(__dirname, '..', 'examples')
    for (const file of readdirSync(dir)) {
      const src = readFileSync(join(dir, file), 'utf8')
      const r = format(src)
      expect(r.ok, file).toBe(true)
      expect(r.text, file).toBe(src)
      expect(longest(src), file).toBeLessThanOrEqual(FORMAT_WIDTH)
    }
  })

  it('leaves the code in the README as it is', () => {
    const readme = readFileSync(join(__dirname, '..', 'README.md'), 'utf8')
    // A block with no language name is sprig code, if the parser can read it.
    const blocks: string[] = []
    let inBlock = false
    let lines: string[] | null = null
    for (const line of readme.split('\n')) {
      if (!line.startsWith('```')) lines?.push(line)
      else if (!inBlock) {
        inBlock = true
        lines = line === '```' ? [] : null
      } else {
        const code = lines ? lines.join('\n') + '\n' : ''
        if (code && parse(code).diagnostics.length === 0) blocks.push(code)
        inBlock = false
        lines = null
      }
    }
    expect(blocks.length).toBeGreaterThanOrEqual(6)
    for (const code of blocks) {
      expect(format(code).text).toBe(code)
      expect(longest(code)).toBeLessThanOrEqual(FORMAT_WIDTH)
    }
  })

  it('gives the same result for an example with other white space', () => {
    const dir = join(__dirname, '..', 'examples')
    for (const file of readdirSync(dir)) {
      const src = readFileSync(join(dir, file), 'utf8')
      // Put more spaces in the code, but not in a comment or in a label.
      const wide = src
        .split('\n')
        .map((line) => {
          if (line.trim().startsWith('//')) return line
          const quote = line.indexOf('"')
          const code = quote < 0 ? line : line.slice(0, quote)
          return code.replace(/ /g, '   ') + '  ' + (quote < 0 ? '' : line.slice(quote))
        })
        .join('\n\n\n')
      expect(fmt(wide).replace(/\n\n/g, '\n'), file).toBe(src.replace(/\n\n/g, '\n'))
    }
  })

  it('finds the position of the cursor in the new text', () => {
    const before = 'axiom:   F\nF   ->  F [ +(  30 )  F ]   F\n'
    const after = fmt(before)
    const at = before.indexOf('30')
    expect(after.slice(mapPosition(before, after, at)).startsWith('30')).toBe(true)
    expect(mapPosition(before, after, 0)).toBe(0)
    expect(mapPosition(before, after, before.length)).toBe(after.trimEnd().length)
  })
})
