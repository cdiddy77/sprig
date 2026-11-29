import { describe, expect, it } from 'vitest'
import { FORMAT_WIDTH, format } from '../src/core/lang/format'
import { FUNCTION_NAMES } from '../src/core/eval'
import { run } from '../src/core/run'
import { HELP_FUNCTIONS, HELP_GROUPS, describeAt } from '../src/learn/help'
import { LESSONS, stripComments } from '../src/learn/lessons'
import { PARTS, hasPart, insertPart, partById } from '../src/learn/parts'
import { readdirSync, readFileSync } from 'node:fs'

describe('lessons', () => {
  it('have different ids', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length)
  })

  for (const [i, lesson] of LESSONS.entries()) {
    describe(`${i + 1}. ${lesson.title}`, () => {
      it('has a start program that runs and does not do the task', () => {
        const result = run(lesson.start)
        expect(result.diagnostics).toEqual([])
        expect(result.ok).toBe(true)
        expect(lesson.check(stripComments(lesson.start), result)).toBe(false)
      })

      it('has an answer that runs and does the task', () => {
        const result = run(lesson.answer)
        expect(result.diagnostics).toEqual([])
        expect(result.ok).toBe(true)
        expect(lesson.check(stripComments(lesson.answer), result)).toBe(true)
      })

      it('starts from the same line as its answer', () => {
        expect(lesson.start.split('\n')[1]).toBe(`// Lesson ${i + 1}. ${lesson.title}.`)
        expect(lesson.answer.split('\n')[1]).toBe(lesson.start.split('\n')[1])
      })

      it('has code in the standard layout, so the Format button does not change it', () => {
        for (const code of [lesson.start, lesson.answer]) {
          expect(format(code).text).toBe(code)
          expect(Math.max(...code.split('\n').map((l) => l.length))).toBeLessThanOrEqual(FORMAT_WIDTH)
        }
      })

      it('accepts the answer in a different layout', () => {
        // A narrow layout puts most modules on their own lines.
        const narrow = format(lesson.answer, 32)
        expect(narrow.ok).toBe(true)
        const result = run(narrow.text)
        expect(result.ok).toBe(true)
        expect(lesson.check(stripComments(narrow.text), result)).toBe(true)
      })
    })
  }

  it('reads an axiom that has more than one line', () => {
    const source = 'sprig 0.1\naxiom:\n  F\n  F\n  +\n  F\n  +\n  F\n  +\n  F\n'
    expect(LESSONS[0].check(source, run(source))).toBe(true)
  })

  it('does not see a comment as code', () => {
    expect(stripComments('F // F -> F F\n// x\nF//F')).toBe('F \n\nF//F')
  })
})

describe('help', () => {
  /** The help head for the place of `§` in the text. The `§` mark is not part of the program. */
  const at = (marked: string): string | null => {
    const pos = marked.indexOf('§')
    return describeAt(marked.replace('§', ''), pos)?.head ?? null
  }
  const textAt = (marked: string): string => describeAt(marked.replace('§', ''), marked.indexOf('§'))?.text ?? ''

  it('has an entry for each function of the language', () => {
    expect([...HELP_FUNCTIONS].sort()).toEqual([...FUNCTION_NAMES].sort())
  })

  it('has no empty group', () => {
    for (const g of HELP_GROUPS) expect(g.items.length).toBeGreaterThan(0)
    for (const g of HELP_GROUPS) for (const item of g.items) expect(item.head && item.text).toBeTruthy()
  })

  it('knows a turtle symbol from an operator', () => {
    expect(at('axiom: F §+ F')).toBe('+(a)')
    expect(at('axiom: F +(10 §+ 5) F')).toBe('a + b')
    expect(at('axiom: F §/(30) F')).toBe('/(a)')
    expect(at('axiom: F(1 §/ 3)')).toBe('a / b')
    expect(at('axiom: §!(0.1) F')).toBe('!(w)')
    expect(at('axiom: F §[ + F ]')).toBe('[')
    expect(at('axiom: F(1 §~ 0.2)')).toBe('a ~ b')
  })

  it('explains the parts of a rule', () => {
    const rule = 'A(n) : n > 0 && n < 9 -> F +(15) A(n - 1)'
    expect(at(rule.replace('->', '§->'))).toBe('A -> B C')
    expect(at(rule.replace(' :', ' §:'))).toBe('A(n) : n > 0 -> …')
    expect(at(rule.replace('&&', '§&&'))).toBe('a && b')
    expect(at(rule.replace('n - 1', '§n - 1'))).toBe('n')
    expect(textAt(rule.replace('n - 1', '§n - 1'))).toContain('Value 1 of the module `A`')
    expect(at(rule.replace('n - 1', 'n §- 1'))).toBe('a - b')
    expect(textAt('§' + rule)).toContain('This rule replaces it.')
    expect(textAt('axiom: A(3)\n' + rule.replace('A(n - 1)', '§A(n - 1)'))).toContain('One rule replaces it.')
    expect(at(rule.replace(' F ', ' §F '))).toBe('F(l)')
  })

  it('explains a repeat block, its braces, and its counter', () => {
    const rule = 'A(n) -> F repeat(n, i) { +(i * 10) { F . F . } [ F(i) ] } F'
    expect(at(rule.replace('repeat', 're§peat'))).toBe('repeat(n) { … }')
    expect(at(rule.replace(') {', ') §{'))).toBe('repeat(n) { … }')
    expect(at(rule.replace('} F', '§} F'))).toBe('}')
    expect(textAt(rule.replace('} F', '§} F'))).toContain('The end of a `repeat` block')
    expect(textAt(rule.replace('{ F .', '§{ F .'))).toContain('Start a filled polygon')
    expect(textAt(rule.replace('. }', '. §}'))).toContain('Close the polygon')
    expect(textAt(rule.replace('(i *', '(§i *'))).toContain('The counter of a `repeat` block')
    expect(textAt(rule.replace('n, i)', 'n, §i)'))).toContain('The counter of a `repeat` block')
    expect(textAt(rule.replace('repeat(n', 'repeat(§n'))).toContain('Value 1 of the module `A`')
    expect(textAt('axiom: { F . F §}')).toContain('Close the polygon')
    expect(at('axiom: repeat(3) {\n  F §+ F\n}')).toBe('+(a)')
    expect(at('axiom: repeat(3) {\n  F + F\n§}')).toBe('}')
  })

  it('reads the cursor after a symbol', () => {
    expect(at('axiom: F +§ F')).toBe('+(a)')
    expect(at('axiom: F + F§')).toBe('F(l)')
    expect(at('axiom: F\n§\nF -> F F')).toBe(null)
  })

  it('knows an alternative from a turn', () => {
    const rule = 'B ->\n  | 3: F [ - F ]\n  | 1: F | F'
    expect(at(rule.replace('| 3', '§| 3'))).toBe('| w: …')
    expect(at(rule.replace('3:', '§3:'))).toBe('| w: …')
    expect(at(rule.replace('F | F', 'F §| F'))).toBe('|')
    expect(at(rule.replace('- F', '§- F'))).toBe('-(a)')
  })

  it('explains statements, names, and shapes', () => {
    const program = [
      'param bend = 12 in 0..40 "Random in bend"',
      'const half = bend / 2',
      'palette leaf = #2f5d34, #7fb069 @0.5',
      'axiom: +(bend) F(half) C(leaf(0.5)) @Leaf(1)',
      'shape Leaf(len) = petal(length: len, width: len * 0.45)',
      '  fill mix(leaf(0), leaf(1), u)',
      '  stroke #000000 width 0.01',
    ].join('\n')
    const mark = (find: string, offset = 0) => {
      const i = program.indexOf(find) + offset
      return program.slice(0, i) + '§' + program.slice(i)
    }
    expect(at(mark('param'))).toBe(at('§param x = 1'))
    expect(at(mark('in 0'))).toBe('in 0..90')
    expect(at(mark('Random in', 7))).toBe(null)
    expect(textAt(mark('+(bend)', 2))).toContain('A parameter of this program')
    expect(textAt(mark('F(half)', 2))).toContain('The `const half` line sets it')
    expect(at(mark('C(leaf', 2))).toBe('leaf(t)')
    expect(at(mark('C(leaf'))).toBe('C(color)')
    expect(textAt(mark('@Leaf'))).toContain('Put the shape `Leaf` here')
    expect(at(mark('petal'))).toBe('petal(length, width, tip, widest)')
    expect(at(mark('width: len'))).toBe('width:')
    expect(textAt(mark('len * 0.45'))).toContain('A value of the shape `Leaf`')
    expect(at(mark('fill'))).toBe('fill color')
    expect(at(mark('mix('))).toBe('mix(a, b, t)')
    expect(at(mark(', u)', 2))).toBe('u')
    expect(at(mark('width 0.01'))).toBe('width 0.01')
    expect(at(mark('#2f5d34'))).toBe('#2f5d34')
  })

  it('gives no help in a comment', () => {
    expect(at('axiom: F // a §+ comment')).toBe(null)
  })

  it('gives help or null at each position of each lesson, and does not fail', () => {
    for (const lesson of LESSONS) for (let i = 0; i <= lesson.answer.length; i++) describeAt(lesson.answer, i)
  })
})

describe('ready parts', () => {
  const part = (id: string) => partById(id)!
  const countOf = (text: string, re: RegExp) => text.match(re)?.length ?? 0
  /** Inserts a part. The mark `§` in the source is the place of the cursor. */
  const insertAt = (source: string, id: string) => {
    const pos = Math.max(0, source.indexOf('§'))
    return insertPart(source.replace('§', ''), pos, part(id))
  }

  for (const p of PARTS) {
    describe(p.title, () => {
      it('has code in the standard layout', () => {
        const program = insertPart('', 0, p).text
        expect(format(program).text).toBe(program)
        expect(Math.max(...program.split('\n').map((l) => l.length))).toBeLessThanOrEqual(FORMAT_WIDTH)
      })

      it('makes a program that runs from an empty program', () => {
        const ins = insertPart('', 0, p)
        const result = run(ins.text)
        expect(result.diagnostics).toEqual([])
        expect(result.scene!.prims.length).toBeGreaterThan(0)
        expect(ins.text.slice(ins.from, ins.to)).toBe(p.call)
        expect(hasPart(ins.text, p)).toBe(true)
        expect(ins.note).toContain('in a new axiom')
      })

      it('does not add its code and its parameters two times', () => {
        const once = insertPart('', 0, p)
        const twice = insertPart(once.text, 0, p)
        expect(run(twice.text).diagnostics).toEqual([])
        expect(twice.text.length).toBe(once.text.length + p.call.length + 1)
        expect(twice.text.slice(twice.from, twice.to)).toBe(p.call)
        expect(twice.note).not.toContain('The code of')
      })

      it('grows fully with the steps that it gives', () => {
        const text = insertPart('', 0, p).text
        const steps = run(text).steps
        expect(run(text.replace(/^steps \d+\n/, '') + '\nsteps 100').steps).toBe(steps)
      })
    })
  }

  it('works in each example, at the end of the axiom', () => {
    for (const file of readdirSync('examples')) {
      const source = readFileSync(`examples/${file}`, 'utf8')
      for (const p of PARTS) {
        const ins = insertPart(source, 0, p)
        expect(run(ins.text).diagnostics, `${p.id} in ${file}`).toEqual([])
        expect(ins.text.slice(ins.from, ins.to)).toBe(p.call)
        expect(ins.note).toContain('at the end of the axiom')
      }
    }
  })

  it('has the same code as the example that shows the parts', () => {
    const source = readFileSync('examples/part-flowers.sprig', 'utf8')
    for (const id of ['spiral', 'stem', 'flower', 'leaf']) expect(source, id).toContain(part(id).code)
    expect(run(source).diagnostics).toEqual([])
  })

  it('puts the module at the cursor in an axiom or in a rule', () => {
    expect(insertAt('axiom: F§ F', 'stem').text.split('\n')[4]).toBe('axiom: F Stem(2, 0.06) F')
    expect(insertAt('axiom: A\nA -> F §[ +A ] A', 'stem').text).toContain('A -> F Stem(2, 0.06) [ +A ] A')
    expect(insertAt('axiom: A\nA -> F [ +A ]§', 'stem').text).toContain('A -> F [ +A ] Stem(2, 0.06)\n')
    expect(insertAt('axiom: A\nA ->\n  F\n  [ +A ] §\n', 'stem').text).toContain('  [ +A ] Stem(2, 0.06)\n')
    expect(insertAt('axiom: A\nA -> F A', 'stem').note).toContain('at the end of the axiom')
  })

  it('does not put the module in the middle of another module', () => {
    expect(insertAt('axiom: Bra§nch(1, 2) F\nBranch(a, b) -> F', 'stem').text).toContain('axiom: Branch(1, 2) Stem(2, 0.06) F')
    expect(insertAt('axiom: F§(2) F', 'stem').text).toContain('axiom: F(2) Stem(2, 0.06) F')
    expect(insertAt('axiom: +§(20) F', 'stem').text).toContain('axiom: +(20) Stem(2, 0.06) F')
  })

  it('uses the end of the axiom when the cursor is not in a module string', () => {
    const cases = [
      'axiom: F F\nA -> F(1 +§ 2)',
      'axiom: F F\nA(n) : n §> 0 -> F',
      'axiom: F F\n§A -> F',
      'axiom: F F\nA -> F\n§\n',
      'axiom: F F\nA ->\n  | 2§: F\n  | 1: F F',
      'par§am x = 2\naxiom: F F',
    ]
    for (const source of cases) {
      const ins = insertAt(source, 'stem')
      expect(ins.text, source).toContain('axiom: F F Stem(2, 0.06)')
      expect(ins.note).toContain('at the end of the axiom')
      expect(ins.text.slice(ins.from, ins.to)).toBe('Stem(2, 0.06)')
      expect(run(ins.text).diagnostics).toEqual([])
    }
  })

  it('puts the module before a comment at the end of the line', () => {
    const ins = insertAt('axiom: F F   // a comment§\nA -> F', 'stem')
    expect(ins.text).toContain('axiom: F F Stem(2, 0.06)   // a comment\n')
    expect(ins.text.slice(ins.from, ins.to)).toBe('Stem(2, 0.06)')
  })

  it('finds the end of an axiom that has more than one line', () => {
    expect(insertAt('axiom: F\n  [ +F ]\n  F\n\nA -> F', 'stem').text).toContain('axiom: F\n  [ +F ]\n  F Stem(2, 0.06)\n\nA -> F')
  })

  it('puts the parameters after the other parameters, and uses a parameter that is there', () => {
    const ins = insertAt('seed 4\nparam bend = 30 in 0..60 "My bend"\nparam x = 1\n\naxiom: F§\n', 'stem')
    expect(ins.text).toContain('param x = 1\nparam parts = 5 in 1..12 step 1 "Parts in a stem"\nparam bark = #a08363 "Stem color"\n\naxiom: F Stem(2, 0.06)\n')
    expect(countOf(ins.text, /^param bend\b/gm)).toBe(1)
    expect(ins.text.slice(ins.from, ins.to)).toBe('Stem(2, 0.06)')
    expect(run(ins.text).diagnostics).toEqual([])
  })

  it('puts the parameters before the axiom when the program has no parameters', () => {
    const ins = insertAt('sprig 0.1\naxiom: F§\nF -> F F', 'whorl')
    expect(ins.text.startsWith('sprig 0.1\nparam green = #7fb069 "Leaf color"\nparam open = 55 in 0..120 "Leaf angle"\n\naxiom: F Whorl(5, 0.6)\nF -> F F\n\n// @Leaf')).toBe(true)
    expect(ins.text.slice(ins.from, ins.to)).toBe('Whorl(5, 0.6)')
  })

  it('keeps the place of the module when the parameters are below the axiom', () => {
    const ins = insertAt('axiom: F§\nparam x = 1\nF -> F(x)', 'stem')
    expect(ins.text.slice(ins.from, ins.to)).toBe('Stem(2, 0.06)')
    expect(ins.text).toContain('param x = 1\nparam parts')
    expect(run(ins.text).diagnostics).toEqual([])
  })

  it('adds the parts that a part needs, one time', () => {
    const tree = insertPart('', 0, part('tree'))
    for (const id of ['stem', 'leaf', 'whorl', 'tree']) expect(hasPart(tree.text, part(id))).toBe(true)
    const more = insertPart(tree.text, 0, part('whorl'))
    expect(countOf(more.text, /^Whorl\(n, s\) ->/gm)).toBe(1)
    expect(countOf(more.text, /^shape Leaf/gm)).toBe(1)
  })

  it('adds a `steps` line only when the program has none, and tells the user when the value is small', () => {
    expect(insertPart('', 0, part('tree')).text.startsWith('steps 24\n')).toBe(true)
    expect(insertPart('', 0, part('stem')).text).not.toContain('steps')
    const small = insertPart('steps 5\naxiom: F', 0, part('tree'))
    expect(countOf(small.text, /^steps/gm)).toBe(1)
    expect(small.note).toContain('`steps 12` or more')
    expect(insertPart('steps 40\naxiom: F', 0, part('tree')).note).not.toContain('or more')
  })

  it('does not see a rule in a comment as the code of a part', () => {
    expect(hasPart('// Stem(l, w) -> F\naxiom: F', part('stem'))).toBe(false)
    expect(hasPart('axiom: F\n  Stem(l, w) : l > 0 -> F', part('stem'))).toBe(true)
    expect(hasPart('axiom: Stem(1, 2)', part('stem'))).toBe(false)
    expect(hasPart('shape Leaf(s) = ellipse(length: s, width: s)', part('leaf'))).toBe(true)
  })
})
