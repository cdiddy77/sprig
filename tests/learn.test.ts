import { describe, expect, it } from 'vitest'
import { FUNCTION_NAMES } from '../src/core/eval'
import { run } from '../src/core/run'
import { HELP_FUNCTIONS, HELP_GROUPS, describeAt } from '../src/learn/help'
import { LESSONS, stripComments } from '../src/learn/lessons'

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
    })
  }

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
