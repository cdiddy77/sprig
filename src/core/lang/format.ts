// The formatter. It writes a program again in the standard layout:
//
// - A line has a maximum of 60 characters.
// - A rule that is too long for one line has one module on each line.
// - The modules in a branch `[ ]`, a polygon `{ }`, or a `repeat` block are
//   indented, so the indent shows the scope.
//
// The formatter changes only white space, redundant parentheses, and the line
// breaks of comments. It does not change the picture: it reads its result
// again and compares the two programs.

import { isRepeat, type CallExpr, type Expr, type Item, type ModuleExpr, type Program, type Span } from './ast'
import { BIN, KEYWORDS, UNARY_BP, parse, type ParseResult } from './parser'

/** The maximum length of a line. */
export const FORMAT_WIDTH = 60
/** The indent of one scope. */
const STEP = 2
/** The indent of the remainder of a long expression. */
const HANG = 4

export interface FormatResult {
  text: string
  /** False if the formatter did not get the same program back. Then `text` is the source with no change. */
  ok: boolean
  /** The number of lines that are longer than the maximum. The formatter cannot divide these lines. */
  long: number
}

// ---- documents ----
//
// A document is a tree that has more than one layout. The printer selects the
// layout that fits the width. This is the method of Wadler and of Prettier.

type Doc =
  | string
  | Doc[]
  | { k: 'indent'; n: number; d: Doc }
  /** A group is on one line if it fits. If not, each `line` in it is a new line. */
  | { k: 'group'; d: Doc }
  /** A new line, or the text `flat` if the group is on one line. */
  | { k: 'line'; flat: string }
  /** Always a new line. */
  | { k: 'hard' }
  /** Items and separators in turn. The printer puts as many items on a line as possible. */
  | { k: 'fill'; parts: Doc[] }
  /** A comment on its own line. The printer divides it if it is too long. */
  | { k: 'cmt'; text: string }

const LINE: Doc = { k: 'line', flat: ' ' }
const SOFT: Doc = { k: 'line', flat: '' }
const HARD: Doc = { k: 'hard' }
const indent = (n: number, d: Doc): Doc => ({ k: 'indent', n, d })
const group = (d: Doc): Doc => ({ k: 'group', d })
const fill = (parts: Doc[]): Doc => ({ k: 'fill', parts })

const hardCache = new WeakMap<object, boolean>()
function hasHard(d: Doc): boolean {
  if (typeof d === 'string') return false
  let v = hardCache.get(d)
  if (v !== undefined) return v
  if (Array.isArray(d)) v = d.some(hasHard)
  else if (d.k === 'hard') v = true
  else if (d.k === 'indent' || d.k === 'group') v = hasHard(d.d)
  else if (d.k === 'fill') v = d.parts.some(hasHard)
  else v = false
  hardCache.set(d, v)
  return v
}

/** The length of a document on one line. */
function flatWidth(d: Doc): number {
  if (typeof d === 'string') return d.length
  if (Array.isArray(d)) return d.reduce((sum: number, x) => sum + flatWidth(x), 0)
  if (d.k === 'indent' || d.k === 'group') return flatWidth(d.d)
  if (d.k === 'line') return d.flat.length
  if (d.k === 'fill') return d.parts.reduce((sum: number, x) => sum + flatWidth(x), 0)
  return Infinity
}

type Cmd = [indent: number, flat: boolean, doc: Doc]

/** True if `next`, and the text after it to the next possible line break, fits in `rem` characters. */
function fits(next: Cmd, rest: Cmd[], rem: number, mustBeFlat: boolean): boolean {
  let ri = rest.length
  const cmds: Cmd[] = [next]
  while (rem >= 0) {
    if (cmds.length === 0) {
      if (ri === 0) return true
      cmds.push(rest[--ri])
      continue
    }
    const [ind, flat, d] = cmds.pop()!
    if (typeof d === 'string') rem -= d.length
    else if (Array.isArray(d)) for (let i = d.length - 1; i >= 0; i--) cmds.push([ind, flat, d[i]])
    else if (d.k === 'indent') cmds.push([ind, flat, d.d])
    else if (d.k === 'group') {
      const hard = hasHard(d.d)
      if (hard && mustBeFlat) return false
      cmds.push([ind, flat && !hard, d.d])
    } else if (d.k === 'fill') for (let i = d.parts.length - 1; i >= 0; i--) cmds.push([ind, flat, d.parts[i]])
    else if (d.k === 'line') {
      if (!flat) return true
      rem -= d.flat.length
    } else return true
  }
  return false
}

/** Divides a comment that is longer than `width` at its spaces. */
export function wrapComment(text: string, width: number): string[] {
  text = text.trimEnd()
  if (text.length <= width) return [text]
  const prefix = /^\/+ ?/.exec(text)![0]
  const lines: string[] = []
  let cur = ''
  for (const word of text.slice(prefix.length).split(/\s+/)) {
    if (!word) continue
    if (cur && prefix.length + cur.length + 1 + word.length > width) {
      lines.push(prefix + cur)
      cur = word
    } else cur = cur ? cur + ' ' + word : word
  }
  if (cur) lines.push(prefix + cur)
  return lines.length ? lines : [text]
}

function print(doc: Doc, width: number): string {
  const out: string[] = []
  let col = 0
  const stack: Cmd[] = [[0, false, doc]]
  const newline = (ind: number) => {
    out.push('\n' + ' '.repeat(ind))
    col = ind
  }
  while (stack.length) {
    const [ind, flat, d] = stack.pop()!
    if (typeof d === 'string') {
      out.push(d)
      col += d.length
    } else if (Array.isArray(d)) {
      for (let i = d.length - 1; i >= 0; i--) stack.push([ind, flat, d[i]])
    } else if (d.k === 'indent') {
      stack.push([ind + d.n, flat, d.d])
    } else if (d.k === 'group') {
      const one: Cmd = [ind, true, d.d]
      stack.push(flat || (!hasHard(d.d) && fits(one, stack, width - col, false)) ? one : [ind, false, d.d])
    } else if (d.k === 'line') {
      if (flat) {
        out.push(d.flat)
        col += d.flat.length
      } else newline(ind)
    } else if (d.k === 'hard') {
      newline(ind)
    } else if (d.k === 'cmt') {
      const lines = wrapComment(d.text, width - col)
      out.push(lines.join('\n' + ' '.repeat(col)))
      col += lines[lines.length - 1].length
    } else {
      const parts = d.parts
      if (!parts.length) continue
      const rem = width - col
      const cFlat: Cmd = [ind, true, parts[0]]
      const cBreak: Cmd = [ind, false, parts[0]]
      if (parts.length === 1) {
        // After the last item, the text continues. Thus measure with the text that follows.
        stack.push(fits(cFlat, stack, rem, false) ? cFlat : cBreak)
        continue
      }
      const cFits = fits(cFlat, [], rem, true)
      const sFlat: Cmd = [ind, true, parts[1]]
      const sBreak: Cmd = [ind, false, parts[1]]
      if (parts.length === 2) {
        if (cFits) stack.push(sFlat, cFlat)
        else stack.push(sBreak, cBreak)
        continue
      }
      const remaining: Cmd = [ind, flat, fill(parts.slice(2))]
      const two: Cmd = [ind, true, [parts[0], parts[1], parts[2]]]
      const both = parts.length === 3 ? fits(two, stack, rem, false) : fits(two, [], rem, true)
      if (both) stack.push(remaining, sFlat, cFlat)
      else if (cFits) stack.push(remaining, sBreak, cFlat)
      else stack.push(remaining, sBreak, cBreak)
    }
  }
  return out.join('').replace(/[ \t]+$/gm, '')
}

// ---- one statement ----

/** The formatter does not know this layout, for example a comment in an expression. The statement stays as it is. */
const UNSUPPORTED = new Error('unsupported')

/** Where a line break is permitted in an expression. A line break is only permitted between parentheses. */
type Brk = 'never' | 'inner' | 'yes'

/** One part of a module string. */
type Node =
  | { k: 'atom'; doc: Doc; tight: boolean; slash: 0 | 1 | 2 }
  | { k: 'group'; open: Doc; close: string; kids: Node[]; tight: boolean; tightOpen: boolean; tightClose: boolean }
  /** A comment. `own` is true if the comment is on its own line. */
  | { k: 'cmt'; text: string; own: boolean }

class Statement {
  private ci = 0

  constructor(
    private readonly src: string,
    private readonly program: Program,
    private readonly comments: Span[],
    private readonly width: number,
  ) {}

  // ---- expressions ----

  private expr(e: Expr, brk: Brk, parentBp = 0, side: 'l' | 'r' | 'u' | '' = ''): Doc {
    let need = false
    if (e.t === 'bin') {
      const { bp, right } = BIN[e.op]
      need = bp < parentBp || (bp === parentBp && (side === 'l' ? !!right : side === 'r' ? !right : false))
    } else if (e.t === 'un') {
      need = side === 'l' && parentBp > UNARY_BP
    }
    const wrap = need || !!e.paren
    const inner: Brk = brk === 'never' ? 'never' : 'yes'
    const b = wrap ? inner : brk
    let d: Doc
    switch (e.t) {
      case 'num':
      case 'color':
      case 'str':
        d = this.src.slice(e.span.from, e.span.to)
        break
      case 'bool':
        d = String(e.v)
        break
      case 'var':
        d = e.name
        break
      case 'un':
        d = [e.op, this.expr(e.e, b, UNARY_BP, 'u')]
        break
      case 'bin':
        d = this.binary(e, b)
        break
      case 'call':
        d = [e.name, '(', this.list(this.callArgs(e, inner), inner), ')']
        break
      case 'vec':
        d = ['(', this.list(e.items.map((x) => this.expr(x, inner)), inner), ')']
        break
    }
    if (!wrap) return d
    return ['(', b === 'yes' ? indent(HANG, d) : d, ')']
  }

  private binary(e: Extract<Expr, { t: 'bin' }>, brk: Brk): Doc {
    const { bp, right } = BIN[e.op]
    if (brk !== 'yes') return [this.expr(e.l, brk, bp, 'l'), ` ${e.op} `, this.expr(e.r, brk, bp, 'r')]
    if (right) return fill([[this.expr(e.l, brk, bp, 'l'), ` ${e.op}`], LINE, this.expr(e.r, brk, bp, 'r')])
    // `a + b - c` is a chain. A long chain has as many operands on a line as possible.
    const ops: string[] = []
    const operands: Expr[] = []
    let cur: Expr = e
    while (cur.t === 'bin' && BIN[cur.op].bp === bp && (cur === e || !cur.paren)) {
      ops.unshift(cur.op)
      operands.unshift(cur.r)
      cur = cur.l
    }
    const parts: Doc[] = [[this.expr(cur, brk, bp, 'l'), ` ${ops[0]}`]]
    operands.forEach((x, i) => {
      const d = this.expr(x, brk, bp, 'r')
      parts.push(LINE, i < ops.length - 1 ? [d, ` ${ops[i + 1]}`] : d)
    })
    return fill(parts)
  }

  /** The arguments of a call, in the sequence of the source text. */
  private callArgs(e: CallExpr, brk: Brk): Doc[] {
    const all: { at: number; d: Doc }[] = [
      ...e.args.map((a) => ({ at: a.span.from, d: this.expr(a, brk) })),
      ...e.named.map((n) => ({ at: n.e.span.from, d: [n.name, ': ', this.expr(n.e, brk)] as Doc })),
    ]
    return all.sort((a, b) => a.at - b.at).map((a) => a.d)
  }

  /** Items with commas between them. */
  private list(items: Doc[], brk: Brk): Doc {
    if (brk !== 'yes') return items.map((d, i) => (i ? [', ', d] : d))
    // If the first of some items does not fit after the `(`, it starts on a new line.
    const parts: Doc[] = items.length > 1 ? ['', SOFT] : []
    items.forEach((d, i) => {
      if (i) parts.push(LINE)
      parts.push(i < items.length - 1 ? [d, ','] : d)
    })
    return indent(HANG, fill(parts))
  }

  // ---- comments ----

  /** Gets the comments that start before `pos`. */
  private take(pos: number): Node[] {
    const out: Node[] = []
    while (this.ci < this.comments.length && this.comments[this.ci].from < pos) {
      const c = this.comments[this.ci++]
      const lineStart = this.src.lastIndexOf('\n', c.from - 1) + 1
      out.push({ k: 'cmt', text: this.src.slice(c.from, c.to).trimEnd(), own: this.src.slice(lineStart, c.from).trim() === '' })
    }
    return out
  }

  /** A comment before `pos` is in a place that the formatter does not know. */
  private noComment(pos: number): void {
    if (this.ci < this.comments.length && this.comments[this.ci].from < pos) throw UNSUPPORTED
  }

  // ---- module strings ----

  private atom(m: ModuleExpr): Doc {
    // `F()` keeps its parentheses. Without them, `F()f` becomes `Ff`, and that is one name.
    if (!m.args.length) return this.src[m.span.to - 1] === ')' ? m.name + '()' : m.name
    return [m.name, '(', this.list(m.args.map((a) => this.expr(a, 'yes')), 'yes'), ')']
  }

  /** Makes the parts of a module string. Each `[ ]` and `{ }` pair becomes one group. */
  private nodes(items: Item[], end: number): Node[] {
    const src = this.src
    const plain = (it: Item): it is ModuleExpr => !isRepeat(it) && it.args.length === 0 && src[it.span.to - 1] !== ')'
    const pair = new Map<number, number>()
    const opens: number[] = []
    items.forEach((it, i) => {
      if (!plain(it)) return
      if (it.name === '[' || it.name === '{') opens.push(i)
      else if (it.name === ']' || it.name === '}') {
        const o = opens[opens.length - 1]
        if (o !== undefined && items[o].name === (it.name === ']' ? '[' : '{')) {
          pair.set(o, i)
          opens.pop()
        }
      }
    })
    const build = (lo: number, hi: number, prev: number): Node[] => {
      const out: Node[] = []
      let i = lo
      while (i < hi) {
        const it = items[i]
        out.push(...this.take(it.span.from))
        const tight = it.span.from === prev
        if (isRepeat(it)) {
          this.noComment(it.bodyFrom)
          const head: Doc[] = [this.expr(it.count, 'yes')]
          if (it.index) head.push(it.index)
          const open: Doc = ['repeat(', this.list(head, 'yes'), ') {']
          const kids = this.nodes(it.body, it.span.to - 1)
          out.push({ k: 'group', open, close: '}', kids, tight, tightOpen: false, tightClose: false })
          prev = it.span.to
          i++
        } else if (pair.has(i)) {
          const j = pair.get(i)!
          const kids = build(i + 1, j, it.span.to)
          kids.push(...this.take(items[j].span.from))
          const tightOpen = (j > i + 1 ? items[i + 1].span.from : items[j].span.from) === it.span.to
          const tightClose = items[j].span.from === (j > i + 1 ? items[j - 1].span.to : it.span.to)
          out.push({ k: 'group', open: it.name, close: items[j].name, kids, tight, tightOpen, tightClose })
          prev = items[j].span.to
          i = j + 1
        } else {
          const slash = it.name !== '/' ? 0 : plain(it) ? 1 : 2
          out.push({ k: 'atom', doc: this.atom(it), tight, slash })
          this.noComment(it.span.to)
          prev = it.span.to
          i++
        }
      }
      return out
    }
    const out = build(0, items.length, -1)
    out.push(...this.take(end))
    return out
  }

  /**
   * The layout of the parts of a module string. Modules with no space between
   * them in the source stay together. `first` is the separator before the first part.
   * `hard` is true if a new line is necessary after the last part.
   */
  private layout(kids: Node[], first: Doc): { d: Doc[]; hard: boolean } {
    const d: Doc[] = []
    let hard = false
    let started = false
    let i = 0
    while (i < kids.length) {
      const n = kids[i]
      if (n.k === 'cmt') {
        if (n.own) d.push(hard ? HARD : started ? LINE : first, { k: 'cmt', text: n.text })
        else d.push(' ', n.text)
        hard = started = true
        i++
        continue
      }
      let j = i + 1
      for (; j < kids.length; j++) {
        const prev = kids[j - 1]
        const next = kids[j]
        if (next.k === 'cmt' || !next.tight) break
        // `//` after a space starts a comment. Thus two rolls always get a space between them.
        if (prev.k === 'atom' && prev.slash === 1 && next.k === 'atom' && next.slash > 0) break
      }
      d.push(hard ? HARD : started ? LINE : first, this.chunk(kids.slice(i, j)))
      hard = false
      started = true
      i = j
    }
    return { d, hard }
  }

  /** Modules with no space between them. A line break is only between them if they are too long for one line. */
  private chunk(nodes: Node[]): Doc {
    if (nodes.length === 1) return this.node(nodes[0])
    const parts: Doc[] = []
    nodes.forEach((n, i) => {
      if (i) parts.push(SOFT)
      parts.push(this.node(n))
    })
    return fill(parts)
  }

  private node(n: Node): Doc {
    if (n.k === 'atom') return n.doc
    if (n.k === 'cmt') return n.text
    if (!n.kids.length) return [n.open, n.tightClose ? '' : ' ', n.close]
    const { d, hard } = this.layout(n.kids, n.tightOpen ? SOFT : LINE)
    return group([n.open, indent(STEP, d), hard ? HARD : n.tightClose ? SOFT : LINE, n.close])
  }

  /** `head` and the module string after it. `at` is the indent of the head. */
  private tail(head: Doc, kids: Node[], at = 0): Doc {
    if (!kids.length) return head
    if (kids.length === 1 && kids[0].k === 'group') {
      // One block that is too long for a line starts on the line of the head: `axiom: repeat(3) {`.
      const block = this.node(kids[0])
      if (at + STEP + flatWidth(block) > this.width) return [head, ' ', block]
    }
    return group([head, indent(STEP, this.layout(kids, LINE).d)])
  }

  // ---- statements ----

  doc(): Doc {
    const p = this.program
    const src = this.src
    const word = /^[a-z][A-Za-z0-9_]*/.exec(src)?.[0] ?? ''
    if (!KEYWORDS.includes(word)) return this.production()
    if (word === 'axiom') return this.tail('axiom:', this.nodes(p.axiom!, src.length))
    // In the other statements, the formatter does not know where a comment goes.
    if (this.comments.length) throw UNSUPPORTED
    const ex = (e: Expr) => this.expr(e, 'inner')
    switch (word) {
      case 'sprig':
        return `sprig ${p.version}`
      case 'seed':
        return `seed ${src.slice(p.seed!.span.from, p.seed!.span.to)}`
      case 'steps':
        return ['steps ', ex(p.steps!)]
      case 'angle':
        return ['angle ', ex(p.angle!)]
      case 'background':
        return ['background ', p.background.map((e, i) => (i ? [', ', ex(e)] : ex(e)))]
      case 'tropism':
        return ['tropism ', ex(p.tropism!.dir), p.tropism!.strength ? [' strength ', ex(p.tropism!.strength)] : '']
      case 'look':
        return ['look ', p.looks[0].name, ' ', ex(p.looks[0].value)]
      case 'shape':
        return this.shape()
    }
    const d = p.decls[0]
    if (d.kind === 'const') return ['const ', d.name, ' = ', ex(d.value)]
    if (d.kind === 'param') {
      return [
        'param ',
        d.name,
        ' = ',
        ex(d.value),
        d.min && d.max ? [' in ', ex(d.min), '..', ex(d.max)] : '',
        d.step ? [' step ', ex(d.step)] : '',
        d.label === null ? '' : ` "${d.label}"`,
      ]
    }
    const stops = d.stops.map((s, i) => [i ? [',', LINE] : '', ex(s.color), s.at ? [' @', ex(s.at)] : ''])
    return group(['palette ', d.name, ' =', indent(STEP, [LINE, stops])])
  }

  private formals(names: string[]): string {
    return names.length ? `(${names.join(', ')})` : ''
  }

  private shape(): Doc {
    const s = [...this.program.shapes.values()][0]
    const clauses: { at: number; d: Doc }[] = []
    if (s.fill) clauses.push({ at: s.fill.span.from, d: ['fill ', this.expr(s.fill, 'inner')] })
    if (s.stroke) {
      const width: Doc = s.strokeWidth ? [' width ', this.expr(s.strokeWidth, 'inner')] : ''
      clauses.push({ at: s.stroke.span.from, d: ['stroke ', this.expr(s.stroke, 'inner'), width] })
    }
    clauses.sort((a, b) => a.at - b.at)
    const head: Doc = ['shape ', s.name, this.formals(s.formals), ' = ', this.expr(s.outline, 'inner')]
    return [head, indent(STEP, clauses.map((c) => [HARD, c.d]))]
  }

  private production(): Doc {
    const p = this.program.productions[0]
    // The head must be on one line: the parser finds a rule by the `->` on its first line.
    const head: Doc = [p.name, this.formals(p.formals), p.cond ? [' : ', this.expr(p.cond, 'never')] : '', ' ->']
    this.noComment(p.span.to)
    if (p.alts[0].weight === null) return this.tail(head, this.nodes(p.alts[0].mods, this.src.length))
    // A rule with alternatives has one alternative on each line.
    const lines: Doc[] = []
    let before: Node[] = []
    let headNote: Doc = ''
    p.alts.forEach((alt, k) => {
      const weight = alt.weight!
      const notes = this.take(weight.span.from)
      // A comment at the end of a line is for the alternative, or the head, before it.
      const note = notes[0]
      if (note && note.k === 'cmt' && !note.own) {
        notes.shift()
        if (k === 0) headNote = [' ', note.text]
        else before.push(note)
      }
      if (k > 0) lines.push(this.alt(p.alts[k - 1].weight!, before))
      for (const n of notes) if (n.k === 'cmt') lines.push({ k: 'cmt', text: n.text })
      const last = alt.mods[alt.mods.length - 1]
      before = this.nodes(alt.mods, k === p.alts.length - 1 ? this.src.length : last ? last.span.to : weight.span.to)
    })
    lines.push(this.alt(p.alts[p.alts.length - 1].weight!, before))
    return [head, headNote, indent(STEP, lines.map((l) => [HARD, l]))]
  }

  private alt(weight: Expr, kids: Node[]): Doc {
    return this.tail(['| ', this.expr(weight, 'inner'), ':'], kids, STEP)
  }
}

/** The program without the places in the text. Two texts with the same result here are the same program. */
function essence(program: Program): string {
  return JSON.stringify({ ...program, shapes: [...program.shapes] }, (key, value) => (key === 'span' || key === 'paren' || key === 'bodyFrom' ? undefined : value))
}

const sameProgram = (a: ParseResult, b: ParseResult) =>
  a.diagnostics.length === b.diagnostics.length && a.diagnostics.every((d, i) => d.message === b.diagnostics[i].message) && essence(a.program) === essence(b.program)

const trimLines = (text: string) => text.replace(/[ \t]+$/gm, '')

/** Formats the text of one statement. If the formatter cannot do it, the statement stays as it is. */
function formatStatement(text: string, width: number): string {
  const parsed = parse(text)
  if (parsed.diagnostics.length || parsed.statements.length !== 1) return trimLines(text)
  try {
    const out = print(new Statement(text, parsed.program, parsed.comments, width).doc(), width)
    return sameProgram(parsed, parse(out)) ? out : trimLines(text)
  } catch (e) {
    if (e !== UNSUPPORTED) throw e
    return trimLines(text)
  }
}

// ---- the program ----

/**
 * Writes a program in the standard layout. Text with an error stays as it is.
 * The result is the same program: the random values and the picture do not change.
 */
export function format(source: string, width = FORMAT_WIDTH): FormatResult {
  const src = source.replace(/\r\n?/g, '\n')
  const parsed = parse(src)
  const lines: string[] = []
  /** True if the source has an empty line here. More than one empty line becomes one. */
  let blank = false
  /** The first line of the last statement, as an index of `lines`. */
  let lastStart = -1

  const add = (...text: string[]) => {
    if (blank && lines.length) lines.push('')
    blank = false
    lines.push(...text)
  }
  /** The lines between two statements: empty lines, comments, and text with an error. */
  const between = (gap: string[]) => {
    for (const line of gap) {
      const t = line.trim()
      if (!t) blank = true
      else if (t.startsWith('//')) add(...wrapComment(t, width))
      else add(line.trimEnd())
    }
  }
  /** `rest` is the text after a statement, on its last line. */
  const afterStatement = (rest: string) => {
    const t = rest.trim()
    if (!t) return
    const at = lines.length - 1
    if (!t.startsWith('//')) lines[at] += rest.trimEnd()
    else if (lines[at].length + 1 + t.length <= width) lines[at] += ' ' + t
    // The comment does not fit at the end of the line. Put it before the statement.
    else lines.splice(lastStart, 0, ...wrapComment(t, width))
  }

  let pos = 0
  for (const s of parsed.statements) {
    const gap = src.slice(pos, s.from).split('\n')
    const lead = gap.pop()!
    if (lastStart >= 0) afterStatement(gap.shift() ?? '')
    between(gap)
    if (lead.trim()) add(lead.trimEnd())
    add()
    lastStart = lines.length
    lines.push(...formatStatement(src.slice(s.from, s.to), width).split('\n'))
    pos = s.to
  }
  const end = src.slice(pos).split('\n')
  if (lastStart >= 0) afterStatement(end.shift() ?? '')
  between(end)

  const text = lines.length ? lines.join('\n') + '\n' : ''
  if (!sameProgram(parsed, parse(text))) return { text: source, ok: false, long: 0 }
  return { text, ok: true, long: lines.filter((l) => l.length > width).length }
}

/**
 * Finds the position in `after` that agrees with `pos` in `before`. The two
 * texts are the same but for white space, so the function counts the other characters.
 */
export function mapPosition(before: string, after: string, pos: number): number {
  let count = 0
  for (let i = 0; i < pos && i < before.length; i++) if (!/\s/.test(before[i])) count++
  let i = 0
  for (; i < after.length && count > 0; i++) if (!/\s/.test(after[i])) count--
  return i
}
