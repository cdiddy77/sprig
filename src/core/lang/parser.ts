// The parser. It reads the source text directly, without a separate token stream.
// This is necessary because one character has two meanings. For example, `+` is a
// turtle symbol in a module string and an operator in an expression.

import { parseHex } from '../color'
import { hashCombine, hashString } from '../hash'
import {
  SprigError,
  type Alt,
  type CallExpr,
  type Diagnostic,
  type Expr,
  type Item,
  type ModuleExpr,
  type Program,
  type RepeatExpr,
  type Span,
} from './ast'

export const KEYWORDS = [
  'sprig',
  'seed',
  'steps',
  'angle',
  'tropism',
  'background',
  'param',
  'const',
  'palette',
  'look',
  'axiom',
  'shape',
]
const KEYWORD_SET = new Set(KEYWORDS)
/** The words that have a meaning in a module string. A value cannot have these names. */
export const BLOCK_WORDS = ['repeat']
const RANDOM_FUNCTIONS = new Set(['rand', 'gauss', 'pick', 'vary'])
/** Built-in values. A program cannot give these names to its own values. */
const RESERVED = new Set(['time', 'pi', 'golden'])

/** The one-character turtle symbols. `F`, `f`, `C` and `@Name` are also turtle commands. */
export const TURTLE_SYMBOLS = '+-&^\\/|$[]!{.}%'

/** The turtle symbols that a production can replace, for example `!(w) -> !(w * 1.2)`. */
const RULE_SYMBOLS = '+-&^\\/!'

const NUM = /(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/y
const IDENT = /[a-z][A-Za-z0-9_]*/y
const NAME = /[A-Z][a-z0-9_]*/y
const HEX = /#[0-9a-fA-F]+/y
const OPS = ['->', '..', '||', '&&', '==', '!=', '<=', '>=', '<', '>', '+', '-', '*', '/', '%', '^', '!', '~', '(', ')', ',', ':', '@', '=', '|']
export const BIN: Record<string, { bp: number; right?: boolean }> = {
  '||': { bp: 1 },
  '&&': { bp: 2 },
  '==': { bp: 3 },
  '!=': { bp: 3 },
  '<': { bp: 3 },
  '<=': { bp: 3 },
  '>': { bp: 3 },
  '>=': { bp: 3 },
  '~': { bp: 4 },
  '+': { bp: 5 },
  '-': { bp: 5 },
  '*': { bp: 6 },
  '/': { bp: 6 },
  '%': { bp: 6 },
  '^': { bp: 8, right: true },
}
export const UNARY_BP = 7

interface Tok extends Span {
  type: 'num' | 'color' | 'ident' | 'name' | 'str' | 'op' | 'nl' | 'eof'
  text: string
}

export interface ParseResult {
  program: Program
  diagnostics: Diagnostic[]
  /** The place of each statement that has no error, from its first character to its last character. */
  statements: Span[]
  /** The place of each comment, in the sequence of the text. */
  comments: Span[]
}

export function parse(src: string): ParseResult {
  const p = new Parser(src)
  p.parse()
  const comments = [...p.comments].map(([to, from]) => ({ from, to })).sort((a, b) => a.from - b.from)
  return { program: p.program, diagnostics: p.diags, statements: p.statements, comments }
}

class Parser {
  pos = 0
  /** The parenthesis depth. Inside parentheses, a new line is plain white space. */
  depth = 0
  diags: Diagnostic[] = []
  statements: Span[] = []
  /** The comments. The key is the end of a comment, and the value is its start. */
  comments = new Map<number, number>()
  program: Program = {
    version: null,
    seed: null,
    steps: null,
    angle: null,
    tropism: null,
    background: [],
    decls: [],
    looks: [],
    axiom: null,
    productions: [],
    shapes: new Map(),
  }
  private siteKey = 0
  private siteN = 0
  private prodCount = new Map<string, number>()
  private globalNames = new Set<string>()
  /** The local names at this place: the values of the rule, and the counters of the `repeat` blocks. */
  private locals: string[] = []

  constructor(readonly src: string) {}

  parse(): void {
    for (;;) {
      this.ws(true)
      if (this.pos >= this.src.length) break
      const start = this.pos
      try {
        this.depth = 0
        this.statement()
        const end = this.pos
        const t = this.tok()
        if (t.type !== 'nl' && t.type !== 'eof') throw new SprigError(`Unexpected \`${t.text}\`.`, t)
        this.statements.push({ from: start, to: this.codeEnd(start, end) })
      } catch (e) {
        if (!(e instanceof SprigError)) throw e
        const from = Math.min(e.span.from, this.src.length)
        this.diags.push({ message: e.message, from, to: Math.max(from, Math.min(e.span.to, this.src.length)), severity: 'error' })
        this.depth = 0
        this.recover(Math.max(start, this.pos))
      }
    }
  }

  /** The end of the code in a range. The white space and the comments at the end of the range are not code. */
  private codeEnd(from: number, to: number): number {
    for (;;) {
      while (to > from && /\s/.test(this.src[to - 1])) to--
      const start = this.comments.get(to)
      if (start === undefined || start < from) return to
      to = start
    }
  }

  // ---- white space and lines ----

  /** A comment starts with `//` at the start of a line or after a space. Thus `F//F` has two rolls. */
  private commentAt(i: number): boolean {
    return this.src[i] === '/' && this.src[i + 1] === '/' && (i === 0 || /\s/.test(this.src[i - 1]))
  }

  private lineEnd(i: number): number {
    const j = this.src.indexOf('\n', i)
    return j < 0 ? this.src.length : j
  }

  private ws(newlines = this.depth > 0): void {
    const s = this.src
    for (;;) {
      const c = s[this.pos]
      if (c === ' ' || c === '\t' || c === '\r' || (newlines && c === '\n')) this.pos++
      else if (c === '/' && this.commentAt(this.pos)) {
        const end = this.lineEnd(this.pos)
        this.comments.set(end, this.pos)
        this.pos = end
      } else break
    }
  }

  /** True if a line has `->` outside parentheses. Such a line starts a production. */
  private lineHasArrow(i: number): boolean {
    const s = this.src
    let d = 0
    for (let k = i; k < s.length; k++) {
      const c = s[k]
      if (c === '\n') break
      if (c === '/' && this.commentAt(k)) break
      if (c === '(') d++
      else if (c === ')') d--
      else if (c === '-' && s[k + 1] === '>' && d <= 0) return true
    }
    return false
  }

  /** `i` is the first character of a line that is not white space. */
  private isStatementStart(i: number): boolean {
    IDENT.lastIndex = i
    const m = IDENT.exec(this.src)
    if (m && KEYWORD_SET.has(m[0])) return true
    return this.lineHasArrow(i)
  }

  private recover(from: number): void {
    let i = this.lineEnd(from)
    while (i < this.src.length) {
      this.pos = i + 1
      this.ws(false)
      if (this.pos >= this.src.length) return
      if (this.src[this.pos] !== '\n' && this.isStatementStart(this.pos)) return
      i = this.lineEnd(this.pos)
    }
    this.pos = this.src.length
  }

  // ---- tokens for expressions ----

  private tok(): Tok {
    this.ws()
    const s = this.src
    const i = this.pos
    if (i >= s.length) return { type: 'eof', text: 'end of file', from: i, to: i }
    const c = s[i]
    if (c === '\n') return { type: 'nl', text: 'end of line', from: i, to: i + 1 }
    let m: RegExpExecArray | null
    NUM.lastIndex = i
    if ((m = NUM.exec(s))) return { type: 'num', text: m[0], from: i, to: i + m[0].length }
    if (c === '#') {
      HEX.lastIndex = i
      m = HEX.exec(s)
      if (!m) throw new SprigError('Expected a color, for example `#e2706b`.', { from: i, to: i + 1 })
      return { type: 'color', text: m[0], from: i, to: i + m[0].length }
    }
    IDENT.lastIndex = i
    if ((m = IDENT.exec(s))) return { type: 'ident', text: m[0], from: i, to: i + m[0].length }
    NAME.lastIndex = i
    if ((m = NAME.exec(s))) return { type: 'name', text: m[0], from: i, to: i + m[0].length }
    if (c === '"') {
      const j = s.indexOf('"', i + 1)
      if (j < 0 || j > this.lineEnd(i)) throw new SprigError('This text has no closing `"`.', { from: i, to: this.lineEnd(i) })
      return { type: 'str', text: s.slice(i + 1, j), from: i, to: j + 1 }
    }
    for (const op of OPS) if (s.startsWith(op, i)) return { type: 'op', text: op, from: i, to: i + op.length }
    throw new SprigError(`Unexpected character \`${c}\`.`, { from: i, to: i + 1 })
  }

  private eatOp(text: string): boolean {
    const t = this.tok()
    if (t.type === 'op' && t.text === text) {
      this.pos = t.to
      return true
    }
    return false
  }

  private expectOp(text: string): void {
    const t = this.tok()
    if (t.type !== 'op' || t.text !== text) throw new SprigError(`Expected \`${text}\`, but found \`${t.text}\`.`, t)
    this.pos = t.to
  }

  private expectIdent(what = 'a name'): Tok {
    const t = this.tok()
    if (t.type === 'name') throw new SprigError(`Expected ${what}. It must start with a lowercase letter.`, t)
    if (t.type !== 'ident') throw new SprigError(`Expected ${what}, but found \`${t.text}\`.`, t)
    this.pos = t.to
    return t
  }

  private readName(what: string): Tok {
    this.ws(false)
    NAME.lastIndex = this.pos
    const m = NAME.exec(this.src)
    if (!m) throw new SprigError(`Expected ${what}. It must start with a capital letter.`, { from: this.pos, to: this.pos + 1 })
    const t: Tok = { type: 'name', text: m[0], from: this.pos, to: this.pos + m[0].length }
    this.pos = t.to
    return t
  }

  private setSite(name: string, n = 0): void {
    this.siteKey = hashCombine(hashString(name), n)
    this.siteN = 0
  }

  private newSite(): number {
    return hashCombine(this.siteKey, this.siteN++)
  }

  // ---- statements ----

  private statement(): void {
    const s = this.src
    const from = this.pos
    IDENT.lastIndex = from
    const m = IDENT.exec(s)
    const word = m ? m[0] : ''
    if (!KEYWORD_SET.has(word)) {
      if (from < s.length && (/[A-Zf@]/.test(s[from]) || RULE_SYMBOLS.includes(s[from])) && this.lineHasArrow(from)) return this.production()
      throw new SprigError('Expected a statement, for example `axiom: F` or `F -> F[+F]F`.', { from, to: this.lineEnd(from) })
    }
    this.pos += word.length
    const prog = this.program
    this.setSite('stmt:' + word)
    switch (word) {
      case 'sprig': {
        const t = this.tok()
        if (t.type !== 'num') throw new SprigError('Expected a version number, for example `sprig 0.1`.', t)
        this.pos = t.to
        prog.version = t.text
        return
      }
      case 'seed': {
        const t = this.tok()
        if (t.type !== 'num' || !/^\d+$/.test(t.text)) throw new SprigError('The seed must be a whole number, for example `seed 7`.', t)
        this.pos = t.to
        prog.seed = { value: Number(t.text), span: { from: t.from, to: t.to } }
        return
      }
      case 'steps':
        prog.steps = this.expr()
        return
      case 'angle':
        prog.angle = this.expr()
        return
      case 'background':
        prog.background = [this.expr()]
        if (this.eatOp(',')) prog.background.push(this.expr())
        return
      case 'tropism': {
        const dir = this.expr()
        let strength: Expr | null = null
        const t = this.tok()
        if (t.type === 'ident' && t.text === 'strength') {
          this.pos = t.to
          strength = this.expr()
        }
        prog.tropism = { dir, strength }
        return
      }
      case 'look': {
        const name = this.expectIdent('a look setting, for example `shading`')
        prog.looks.push({ name: name.text, value: this.expr(), span: { from, to: this.pos } })
        return
      }
      case 'param':
      case 'const': {
        const name = this.declName()
        this.expectOp('=')
        this.setSite('decl:' + name)
        const value = this.expr()
        if (word === 'const') {
          prog.decls.push({ kind: 'const', name, value, span: { from, to: this.pos } })
          return
        }
        let min: Expr | null = null
        let max: Expr | null = null
        let step: Expr | null = null
        let label: string | null = null
        let t = this.tok()
        if (t.type === 'ident' && t.text === 'in') {
          this.pos = t.to
          min = this.expr()
          this.expectOp('..')
          max = this.expr()
          t = this.tok()
        }
        if (t.type === 'ident' && t.text === 'step') {
          this.pos = t.to
          step = this.expr()
          t = this.tok()
        }
        if (t.type === 'str') {
          this.pos = t.to
          label = t.text
        }
        prog.decls.push({ kind: 'param', name, value, min, max, step, label, span: { from, to: this.pos } })
        return
      }
      case 'palette': {
        const name = this.declName()
        this.expectOp('=')
        this.setSite('decl:' + name)
        const stops: { color: Expr; at: Expr | null }[] = []
        do {
          this.ws(true)
          const color = this.expr()
          const at = this.eatOp('@') ? this.expr() : null
          stops.push({ color, at })
        } while (this.eatOp(','))
        prog.decls.push({ kind: 'palette', name, stops, span: { from, to: this.pos } })
        return
      }
      case 'axiom': {
        this.eatOp(':')
        this.setSite('axiom')
        this.locals = []
        if (prog.axiom) throw new SprigError('A program can have only one axiom.', { from, to: from + word.length })
        prog.axiom = this.moduleString()
        return
      }
      case 'shape':
        return this.shape(from)
    }
  }

  private declName(): string {
    const t = this.expectIdent()
    if (KEYWORD_SET.has(t.text) || BLOCK_WORDS.includes(t.text)) throw new SprigError(`\`${t.text}\` is a keyword. Use a different name.`, t)
    if (RESERVED.has(t.text)) throw new SprigError(`\`${t.text}\` is a built-in value. Use a different name.`, t)
    if (this.globalNames.has(t.text)) throw new SprigError(`The name \`${t.text}\` is already in use.`, t)
    this.globalNames.add(t.text)
    return t.text
  }

  private formals(): string[] {
    const out: string[] = []
    if (this.src[this.pos] !== '(') return out
    this.pos++
    this.depth++
    if (!this.eatOp(')')) {
      do out.push(this.expectIdent('a parameter name').text)
      while (this.eatOp(','))
      this.expectOp(')')
    }
    this.depth--
    return out
  }

  private shape(from: number): void {
    const name = this.readName('a shape name')
    if (this.program.shapes.has(name.text)) throw new SprigError(`The shape \`${name.text}\` is already defined.`, name)
    const formals = this.formals()
    this.expectOp('=')
    this.setSite('shape:' + name.text)
    const outline = this.expr()
    if (outline.t !== 'call') throw new SprigError('Expected an outline, for example `petal(length: 1, width: 0.4)`.', outline.span)
    let fill: Expr | null = null
    let stroke: Expr | null = null
    let strokeWidth: Expr | null = null
    for (;;) {
      const save = this.pos
      this.ws(true)
      IDENT.lastIndex = this.pos
      const w = IDENT.exec(this.src)?.[0]
      if (w === 'fill') {
        this.pos += 4
        fill = this.expr()
      } else if (w === 'stroke') {
        this.pos += 6
        stroke = this.expr()
        const t = this.tok()
        if (t.type === 'ident' && t.text === 'width') {
          this.pos = t.to
          strokeWidth = this.expr()
        }
      } else {
        this.pos = save
        break
      }
    }
    this.program.shapes.set(name.text, { name: name.text, formals, outline, fill, stroke, strokeWidth, span: { from, to: this.pos } })
  }

  private production(): void {
    const from = this.pos
    // The module that the rule replaces: a module name, a shape (`@Name`), `f`, or a turtle symbol.
    const c = this.src[from]
    let name: string
    if (c === '@') {
      this.pos++
      name = '@' + this.readName('a shape name').text
    } else if (c === 'f' || RULE_SYMBOLS.includes(c)) {
      this.pos++
      name = c
    } else {
      name = this.readName('a module name').text
    }
    const formals = this.formals()
    this.locals = [...formals]
    const n = this.prodCount.get(name) ?? 0
    this.prodCount.set(name, n + 1)
    const key = hashCombine(hashString(name), n)
    this.siteKey = key
    this.siteN = 0
    const cond = this.eatOp(':') ? this.expr() : null
    this.expectOp('->')
    const headEnd = this.pos
    const alts: Alt[] = []
    let weight = this.altHeader()
    if (weight) {
      while (weight) {
        alts.push({ weight, mods: this.moduleString() })
        weight = this.altHeader()
      }
    } else {
      alts.push({ weight: null, mods: this.moduleString() })
    }
    this.program.productions.push({ name, formals, cond, alts, key, span: { from, to: headEnd } })
  }

  /**
   * Reads the start of a stochastic alternative: `| weight :`.
   * A `|` that does not have this form is the turtle symbol "turn around".
   */
  private altHeader(): Expr | null {
    const save = this.pos
    this.ws(false)
    if (this.pos >= this.src.length || this.src[this.pos] === '\n') this.ws(true)
    if (this.src[this.pos] !== '|') {
      this.pos = save
      return null
    }
    this.pos++
    const depth = this.depth
    const site = this.siteN
    try {
      const e = this.expr()
      if (this.eatOp(':')) return e
    } catch (err) {
      if (!(err instanceof SprigError)) throw err
    }
    // This is not an alternative. The random functions in the text that the parser read get no number here.
    this.depth = depth
    this.siteN = site
    this.pos = save
    return null
  }

  private peekAltHeader(): boolean {
    const save = this.pos
    const n = this.siteN
    const found = this.altHeader() !== null
    this.pos = save
    this.siteN = n
    return found
  }

  // ---- module strings ----

  private moduleString(): Item[] {
    const out: Item[] = []
    const s = this.src
    for (;;) {
      this.ws(false)
      if (this.pos >= s.length) break
      const c = s[this.pos]
      if (c === '\n') {
        // The string continues on the next line, unless that line starts a new statement.
        const save = this.pos
        this.ws(true)
        if (this.pos >= s.length || this.isStatementStart(this.pos) || (s[this.pos] === '|' && this.peekAltHeader())) {
          this.pos = save
          break
        }
        continue
      }
      if (c === '|' && this.peekAltHeader()) break
      out.push(this.item())
    }
    return out
  }

  private item(): Item {
    const s = this.src
    if (s.startsWith('repeat', this.pos) && !/[A-Za-z0-9_]/.test(s[this.pos + 6] ?? '')) return this.repeat()
    return this.module()
  }

  /** Reads `repeat(n) { … }` or `repeat(n, i) { … }`. */
  private repeat(): RepeatExpr {
    const s = this.src
    const from = this.pos
    const word: Span = { from, to: from + 6 }
    this.pos += 6
    this.ws(false)
    if (s[this.pos] !== '(') throw new SprigError('Expected a number of times after `repeat`, for example `repeat(3) { F + }`.', word)
    this.pos++
    this.depth++
    const count = this.expr()
    let index: string | null = null
    if (this.eatOp(',')) {
      const t = this.expectIdent('a name for the counter, for example `repeat(3, i)`')
      if (KEYWORD_SET.has(t.text) || BLOCK_WORDS.includes(t.text)) throw new SprigError(`\`${t.text}\` is a keyword. Use a different name.`, t)
      if (RESERVED.has(t.text)) throw new SprigError(`\`${t.text}\` is a built-in value. Use a different name.`, t)
      if (this.locals.includes(t.text)) throw new SprigError(`The name \`${t.text}\` is already in use here. Use a different name for the counter.`, t)
      index = t.text
    }
    this.expectOp(')')
    this.depth--
    this.ws(false)
    if (s[this.pos] !== '{') throw new SprigError('Expected `{` after `repeat(…)`, for example `repeat(3) { F + }`.', { from, to: this.pos })
    this.pos++
    const head: Span = { from, to: this.pos }
    if (index) this.locals.push(index)
    const body = this.block(head)
    if (index) this.locals.pop()
    return { name: 'repeat', count, index, body, bodyFrom: head.to, span: { from, to: this.pos } }
  }

  /** Reads the body of a `repeat` block, to its closing `}`. `head` is the place of the start of the block. */
  private block(head: Span): Item[] {
    const out: Item[] = []
    const s = this.src
    const open = new SprigError('This `repeat` block has no closing `}`.', head)
    // The number of polygons (`{ . }`) that are open in the body. Their `}` does not close the block.
    let polygons = 0
    for (;;) {
      this.ws(false)
      if (this.pos >= s.length) throw open
      const c = s[this.pos]
      if (c === '\n') {
        this.ws(true)
        if (this.pos >= s.length || this.isStatementStart(this.pos)) throw open
        continue
      }
      if (c === '}' && polygons === 0) {
        this.pos++
        return out
      }
      const it = this.item()
      if (it.name === '{') polygons++
      else if (it.name === '}') polygons--
      out.push(it)
    }
  }

  private module(): ModuleExpr {
    const s = this.src
    const from = this.pos
    const c = s[from]
    let name: string
    if (c >= 'A' && c <= 'Z') {
      NAME.lastIndex = from
      name = NAME.exec(s)![0]
      this.pos += name.length
    } else if (c === 'f' && !/[a-eg-z]/.test(s[from + 1] ?? '')) {
      name = 'f'
      this.pos++
    } else if (c === '@') {
      NAME.lastIndex = from + 1
      const m = NAME.exec(s)
      if (!m) throw new SprigError('Expected a shape name after `@`, for example `@Leaf`.', { from, to: from + 1 })
      name = '@' + m[0]
      this.pos = from + 1 + m[0].length
    } else if (TURTLE_SYMBOLS.includes(c)) {
      name = c
      this.pos++
    } else if (/[a-z]/.test(c)) {
      IDENT.lastIndex = from
      const w = IDENT.exec(s)![0]
      throw new SprigError(`\`${w}\` is not a module. A module name starts with a capital letter.`, { from, to: from + w.length })
    } else {
      throw new SprigError(`\`${c}\` is not a turtle symbol.`, { from, to: from + 1 })
    }
    const args: Expr[] = []
    if (s[this.pos] === '(') {
      this.pos++
      this.depth++
      if (!this.eatOp(')')) {
        do args.push(this.expr())
        while (this.eatOp(','))
        this.expectOp(')')
      }
      this.depth--
    }
    return { name, args, span: { from, to: this.pos } }
  }

  // ---- expressions ----

  private expr(minBp = 0): Expr {
    let left = this.prefix()
    for (;;) {
      const t = this.tok()
      if (t.type !== 'op') break
      const info = BIN[t.text]
      if (!info || info.bp < minBp) break
      this.pos = t.to
      const site = t.text === '~' ? this.newSite() : 0
      const right = this.expr(info.right ? info.bp : info.bp + 1)
      left = { t: 'bin', op: t.text, l: left, r: right, site, span: { from: left.span.from, to: right.span.to } }
    }
    return left
  }

  private prefix(): Expr {
    const t = this.tok()
    const span: Span = { from: t.from, to: t.to }
    switch (t.type) {
      case 'num':
        this.pos = t.to
        return { t: 'num', v: Number(t.text), span }
      case 'color': {
        const c = parseHex(t.text)
        if (!c) throw new SprigError('A color has 3, 4, 6, or 8 hex digits, for example `#e2706b`.', t)
        this.pos = t.to
        return { t: 'color', v: c, span }
      }
      case 'str':
        this.pos = t.to
        return { t: 'str', v: t.text, span }
      case 'ident':
        this.pos = t.to
        if (t.text === 'true' || t.text === 'false') return { t: 'bool', v: t.text === 'true', span }
        if (this.src[this.pos] === '(') return this.call(t)
        return { t: 'var', name: t.text, span }
      case 'name':
        throw new SprigError(`A module name (\`${t.text}\`) cannot be in an expression. A variable starts with a lowercase letter.`, t)
      case 'op':
        if (t.text === '(') {
          this.pos = t.to
          this.depth++
          const first = this.expr()
          if (this.eatOp(',')) {
            const items = [first]
            do items.push(this.expr())
            while (this.eatOp(','))
            this.expectOp(')')
            this.depth--
            return { t: 'vec', items, span: { from: t.from, to: this.pos } }
          }
          this.expectOp(')')
          this.depth--
          first.paren = true
          return first
        }
        if (t.text === '-' || t.text === '!') {
          this.pos = t.to
          const e = this.expr(UNARY_BP)
          return { t: 'un', op: t.text, e, span: { from: t.from, to: e.span.to } }
        }
    }
    if (t.type === 'eof' || t.type === 'nl') throw new SprigError('Expected a value here.', { from: t.from, to: t.from + 1 })
    throw new SprigError(`Unexpected \`${t.text}\`.`, t)
  }

  private call(name: Tok): CallExpr {
    this.pos++
    this.depth++
    // Only a random function gets a site. Thus a new call of `sin` in a rule does
    // not change the random values of that rule.
    const site = RANDOM_FUNCTIONS.has(name.text) ? this.newSite() : 0
    const args: Expr[] = []
    const named: { name: string; e: Expr }[] = []
    if (!this.eatOp(')')) {
      do {
        const save = this.pos
        const a = this.tok()
        if (a.type === 'ident') {
          this.pos = a.to
          if (this.eatOp(':')) {
            named.push({ name: a.text, e: this.expr() })
            continue
          }
        }
        this.pos = save
        args.push(this.expr())
      } while (this.eatOp(','))
      this.expectOp(')')
    }
    this.depth--
    return { t: 'call', name: name.text, args, named, site, span: { from: name.from, to: this.pos } }
  }
}
