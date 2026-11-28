// Help for the language: the meaning of each symbol, statement, and function.
// The editor shows the help for the symbol at the cursor. The list of symbols
// in the app shows all of it. This module has no DOM code.

/** `head` is code, for example `+(a)`. In `text`, the parts between backticks are code. */
export interface Help {
  head: string
  text: string
}

export interface HelpGroup {
  title: string
  items: Help[]
}

type Table = Record<string, Help>

const h = (head: string, text: string): Help => ({ head, text })

const TURTLE: Table = {
  F: h('F(l)', 'Move forward by `l` and draw a segment. With no value, the length is 1.'),
  f: h('f(l)', 'Move forward by `l` and do not draw.'),
  '+': h('+(a)', 'Turn left by `a` degrees. With no value, the `angle` line gives the angle.'),
  '-': h('-(a)', 'Turn right by `a` degrees. With no value, the `angle` line gives the angle.'),
  '&': h('&(a)', 'Pitch down by `a` degrees. In the picture, the turtle turns toward you.'),
  '^': h('^(a)', 'Pitch up by `a` degrees. In the picture, the turtle turns away from you.'),
  '\\': h('\\(a)', 'Roll left by `a` degrees. The direction stays the same, but the plane of the next turns changes.'),
  '/': h('/(a)', 'Roll right by `a` degrees. The direction stays the same, but the plane of the next turns changes.'),
  '|': h('|', 'Turn around.'),
  $: h('$', 'Roll until the left side of the turtle is level.'),
  '[': h('[', 'Start a branch. The turtle remembers its position and its direction.'),
  ']': h(']', 'End the branch. The turtle goes back to the start of the branch.'),
  '!': h('!(w)', 'Set the stem width to `w`. With no value, the width becomes 75% of the last width.'),
  C: h('C(color)', 'Set the color of the stems that follow.'),
  '{': h('{', 'Start a filled polygon.'),
  '.': h('.', 'Add the position of the turtle to the polygon.'),
  '}': h('}', 'Close the polygon and fill it.'),
  '%': h('%', 'Ignore the remainder of the branch.'),
}

const SHAPE_USE = h('@Name(values)', 'Put a shape here, along the direction of the turtle. A `shape` line defines the shape.')

const RULES: Table = {
  '->': h('A -> B C', 'A rule. In each growth step, it replaces the module on the left with the modules on the right.'),
  ':': h('A(n) : n > 0 -> …', 'A condition. The rule applies only when the condition is true.'),
  alt: h('| w: …', 'An alternative with the weight `w`. sprig selects one alternative of the rule with the seed. A larger weight is more probable.'),
  repeat: h('repeat(n) { … }', 'Put the modules between `{` and `}` in the string `n` times. Each time gets different random values. `repeat(n, i) { … }` also gives a counter `i` that goes from 0 to `n - 1`.'),
}

const BLOCK_END = h('}', 'The end of a `repeat` block.')
const COUNTER_TEXT = 'The counter of a `repeat` block. It is 0 in the first turn, and it increases by 1 in each turn.'

const STATEMENTS: Table = {
  sprig: h('sprig 0.1', 'The language version of the program.'),
  seed: h('seed 7', 'The seed for all random values. The same seed always gives the same plant.'),
  steps: h('steps 40', 'The maximum number of growth steps. The growth also stops when no rule applies.'),
  angle: h('angle 25', 'The angle for a turn symbol that has no value.'),
  tropism: h('tropism (0, -1, 0) strength 0.05', 'After each `F`, the turtle turns toward this direction. `(0, -1, 0)` is down.'),
  strength: h('strength 0.05', 'The strength of the tropism. 0 is off.'),
  background: h('background #1b2a1f', 'The background color. Two colors, with a comma between them, make a soft gradient from the center.'),
  look: h('look shading 0.8', 'A setting for the look of the picture: `shading` or `outline`.'),
  shading: h('shading 0.8', 'The amount of soft shading, from 0 to 1.'),
  outline: h('outline 1', 'The width of a dark outline, from 0 to 1.'),
  param: h('param name = 40 in 0..90 step 1 "Label"', 'A value with a name and a control in the Controls panel. The value can be a number, a color, or `true` or `false`.'),
  in: h('in 0..90', 'The range of the slider.'),
  step: h('step 1', 'The step of the slider. A step of 1 makes a slider for whole numbers.'),
  const: h('const name = value', 'A value with a name and no control.'),
  palette: h('palette name = #color, #color @0.5, #color', 'A gradient with a name. `name(0.3)` gives the color at 30%. `@0.5` puts a color at a position.'),
  axiom: h('axiom: …', 'The start string. The rules replace its modules in each growth step.'),
}

const SHAPES: Table = {
  shape: h('shape Name(values) = outline', 'A flat shape with an outline and a fill. `@Name(values)` puts it in the plant.'),
  petal: h('petal(length, width, tip, widest)', 'An outline with a tip. `tip`: 1 is a sharp point, 0 is a round end. `widest`: the position of the widest part, from 0 to 1.'),
  ellipse: h('ellipse(length, width)', 'An outline with round ends.'),
  fill: h('fill color', 'The color of the shape. The value can use `u`, the position along the shape.'),
  stroke: h('stroke color width 0.01', 'A line around the shape.'),
  width: h('width 0.01', 'The width of the line around the shape.'),
}

const OUTLINE_VALUES: Table = {
  length: h('length:', 'The length of the shape.'),
  width: h('width:', 'The width of the shape at its widest part.'),
  tip: h('tip:', 'The form of the tip. 1 is a sharp point, 0 is a round end.'),
  widest: h('widest:', 'The position of the widest part, from 0 (the base) to 1 (the tip).'),
}

const OPERATORS: Table = {
  '~': h('a ~ b', 'A random value from `a - b` to `a + b`.'),
  '+': h('a + b', 'Add.'),
  '-': h('a - b', 'Subtract. `-a` is the negative value.'),
  '*': h('a * b', 'Multiply.'),
  '/': h('a / b', 'Divide.'),
  '%': h('a % b', 'The remainder of `a / b`.'),
  '^': h('a ^ b', '`a` to the power `b`.'),
  '==': h('a == b', 'True if the values are equal.'),
  '!=': h('a != b', 'True if the values are not equal.'),
  '<': h('a < b', 'True if `a` is less than `b`.'),
  '<=': h('a <= b', 'True if `a` is less than or equal to `b`.'),
  '>': h('a > b', 'True if `a` is more than `b`.'),
  '>=': h('a >= b', 'True if `a` is more than or equal to `b`.'),
  '&&': h('a && b', 'True if `a` and `b` are true.'),
  '||': h('a || b', 'True if `a` or `b` is true.'),
  '!': h('!a', 'True if `a` is false.'),
}

const MATH: Table = {
  sin: h('sin(a)', 'The sine of an angle in degrees. The value moves between -1 and 1.'),
  cos: h('cos(a)', 'The cosine of an angle in degrees.'),
  tan: h('tan(a)', 'The tangent of an angle in degrees.'),
  asin: h('asin(x)', 'The angle, in degrees, that has the sine `x`.'),
  acos: h('acos(x)', 'The angle, in degrees, that has the cosine `x`.'),
  atan: h('atan(x)', 'The angle, in degrees, that has the tangent `x`.'),
  atan2: h('atan2(y, x)', 'The angle, in degrees, of the direction `(x, y)`.'),
  sqrt: h('sqrt(x)', 'The square root.'),
  abs: h('abs(x)', 'The value with no sign.'),
  floor: h('floor(x)', 'The nearest whole number below `x`.'),
  ceil: h('ceil(x)', 'The nearest whole number above `x`.'),
  round: h('round(x)', 'The nearest whole number.'),
  exp: h('exp(x)', 'The number e to the power `x`.'),
  log: h('log(x)', 'The natural logarithm.'),
  pow: h('pow(a, b)', '`a` to the power `b`.'),
  min: h('min(a, b, …)', 'The smallest value.'),
  max: h('max(a, b, …)', 'The largest value.'),
  clamp: h('clamp(x, lo, hi)', 'The value `x`, but not less than `lo` and not more than `hi`.'),
  smooth: h('smooth(lo, hi, x)', 'A soft step: 0 when `x` is below `lo`, 1 when `x` is above `hi`.'),
  if: h('if(test, a, b)', '`a` if the test is true, and `b` if it is false.'),
  mix: h('mix(a, b, t)', 'A mix of two numbers or two colors. `t` is 0 for `a` and 1 for `b`.'),
}

const RANDOM: Table = {
  rand: h('rand(a, b)', 'A random value from `a` to `b`. `rand()` is a value from 0 to 1.'),
  gauss: h('gauss(mean, spread)', 'A random value near the mean, with a normal distribution.'),
  pick: h('pick(x, y, z)', 'One of the values, selected at random.'),
  vary: h('vary(color, dl, dc, dh)', 'The color with a small random change of lightness, chroma, and hue.'),
}

const COLORS: Table = {
  oklch: h('oklch(l, c, h)', 'A color from lightness (0 to 1), chroma (0 to about 0.3), and hue (degrees).'),
  rgb: h('rgb(r, g, b)', 'A color from red, green, and blue values from 0 to 255.'),
  hsl: h('hsl(h, s, l)', 'A color from hue (degrees), saturation, and lightness (0 to 1).'),
  lighten: h('lighten(color, x)', 'The color with more lightness. `x` is from 0 to 1.'),
  darken: h('darken(color, x)', 'The color with less lightness. `x` is from 0 to 1.'),
  hue: h('hue(color, degrees)', 'The color with its hue turned by an angle.'),
  alpha: h('alpha(color, a)', 'The color with the opacity `a`, from 0 to 1.'),
}

const VALUES: Table = {
  time: h('time', 'The time in seconds. The play button runs the time. Use it to make a part move.'),
  pi: h('pi', 'The number 3.14159…'),
  golden: h('golden', 'The golden angle, 137.5 degrees. Leaves and seeds often use this angle between neighbors.'),
  u: h('u', 'In a shape, the position along the shape: 0 at the base and 1 at the tip.'),
  v: h('v', 'In a shape, the position across the shape. In this version, the value is always 0.'),
  true: h('true', 'The value "true". A `param` with this value makes a switch.'),
  false: h('false', 'The value "false". A `param` with this value makes a switch.'),
}

const FUNCTIONS: Table = { ...MATH, ...RANDOM, ...COLORS }

/** All help entries in groups, for the list of symbols in the app. */
export const HELP_GROUPS: HelpGroup[] = [
  { title: 'Turtle symbols', items: [...Object.values(TURTLE), SHAPE_USE] },
  { title: 'Rules', items: Object.values(RULES) },
  { title: 'Statements', items: Object.values(STATEMENTS) },
  { title: 'Shapes', items: [SHAPES.shape, SHAPES.petal, SHAPES.ellipse, SHAPES.fill, SHAPES.stroke] },
  { title: 'Operators', items: Object.values(OPERATORS) },
  { title: 'Random values', items: [OPERATORS['~'], ...Object.values(RANDOM)] },
  { title: 'Math', items: Object.values(MATH) },
  { title: 'Colors', items: [h('#e2706b', 'A color as a hex value.'), ...Object.values(COLORS)] },
  { title: 'Built-in values', items: Object.values(VALUES) },
]

/** The names of the functions that have help. A test compares them with the functions of the language. */
export const HELP_FUNCTIONS = Object.keys(FUNCTIONS)

// ---- the help for one position in a program ----

const STATEMENT_START = /^\s*(sprig|seed|steps|angle|tropism|background|look|param|const|palette|shape|axiom)\b/
const WORD = /[A-Za-z0-9_]/

/** Replaces each comment with spaces, so the positions stay the same. */
export function blankComments(source: string): string {
  return source.replace(/(^|\s)(\/\/[^\n]*)/g, (_m, lead: string, comment: string) => lead + ' '.repeat(comment.length))
}

interface Token {
  text: string
  from: number
  to: number
}

function tokenAt(text: string, pos: number): Token | null {
  const at = (p: number): Token | null => {
    const c = text[p]
    if (c === undefined || /\s/.test(c)) return null
    if (WORD.test(c)) {
      let from = p
      let to = p + 1
      while (from > 0 && WORD.test(text[from - 1])) from--
      while (to < text.length && WORD.test(text[to])) to++
      if (from > 0 && (text[from - 1] === '@' || text[from - 1] === '#')) from--
      return { text: text.slice(from, to), from, to }
    }
    if (c === '@' || c === '#') {
      let to = p + 1
      while (to < text.length && WORD.test(text[to])) to++
      return { text: text.slice(p, to), from: p, to }
    }
    for (const pair of ['->', '==', '!=', '<=', '>=', '&&', '||']) {
      if (text.startsWith(pair, p)) return { text: pair, from: p, to: p + 2 }
      if (p > 0 && text.startsWith(pair, p - 1)) return { text: pair, from: p - 1, to: p + 1 }
    }
    return { text: c, from: p, to: p + 1 }
  }
  // When the cursor is after a symbol, with a space or the end of the line next, use that symbol.
  return at(pos) ?? (pos > 0 && text[pos - 1] !== '\n' ? at(pos - 1) : null)
}

export function depthAt(text: string, from: number, to: number): number {
  let depth = 0
  for (let i = from; i < to; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')') depth--
  }
  return depth
}

/** Finds the first place of `needle` at paren depth 0 in a range of the text. Returns -1 if there is none. */
export function findAtDepth0(text: string, needle: string, from: number, to: number): number {
  let depth = 0
  for (let i = from; i < to; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')') depth--
    else if (depth === 0 && text.startsWith(needle, i)) return i
  }
  return -1
}

interface Names {
  params: Set<string>
  consts: Set<string>
  palettes: Set<string>
}

function namesOf(text: string): Names {
  const names: Names = { params: new Set(), consts: new Set(), palettes: new Set() }
  for (const m of text.matchAll(/^\s*(param|const|palette)\s+([a-z][A-Za-z0-9_]*)/gm)) {
    names[m[1] === 'param' ? 'params' : m[1] === 'const' ? 'consts' : 'palettes'].add(m[2])
  }
  return names
}

const isCapital = (word: string) => /^[A-Z]/.test(word)

const REPEAT_HEAD = /\brepeat\s*\((?:[^()]|\([^()]*\))*\)\s*$/

/**
 * Tells if a brace is a part of a `repeat` block. `{` and `}` are also the
 * turtle symbols for a polygon. `from` is the start of the statement.
 */
function isBlockBrace(text: string, from: number, at: number): boolean {
  const open = (i: number) => REPEAT_HEAD.test(text.slice(from, i))
  if (text[at] === '{') return open(at)
  const stack: boolean[] = []
  let depth = 0
  for (let i = from; i < at; i++) {
    const c = text[i]
    if (c === '(') depth++
    else if (c === ')') depth--
    else if (depth === 0 && c === '{') stack.push(open(i))
    else if (depth === 0 && c === '}') stack.pop()
  }
  return stack[stack.length - 1] ?? false
}

/** Tells if a name is the counter of a `repeat` block that starts before it in the statement. */
function isCounter(text: string, from: number, tok: Token): boolean {
  const before = text.slice(from, tok.from)
  if (/\brepeat\s*\((?:[^()]|\([^()]*\))*,\s*$/.test(before)) return true
  for (const m of before.matchAll(/\brepeat\s*\((?:[^()]|\([^()]*\))*,\s*([a-z]\w*)\s*\)/g)) if (m[1] === tok.text) return true
  return false
}

function describeValue(tok: Token, text: string, formals: { module: string; names: string[] } | null, inShape: boolean): Help | null {
  const word = tok.text
  if (word[0] === '#') return h(word, 'A color as a hex value.')
  if (/^[0-9]/.test(word)) return null
  if (WORD.test(word[0])) {
    if (formals && formals.names.includes(word)) {
      const place = formals.names.indexOf(word) + 1
      return h(word, `Value ${place} of the module \`${formals.module}\`. The rule gets it from the module that it replaces.`)
    }
    if (inShape && formals === null && (word === 'u' || word === 'v')) return VALUES[word]
    const names = namesOf(text)
    if (names.params.has(word)) return h(word, `A parameter of this program. The \`param ${word}\` line sets its value, and the Controls panel has its control.`)
    if (names.consts.has(word)) return h(word, `A value of this program. The \`const ${word}\` line sets it.`)
    if (names.palettes.has(word)) return h(`${word}(t)`, `A palette of this program. \`${word}(t)\` gives the color at the position \`t\`, from 0 to 1.`)
    return FUNCTIONS[word] ?? VALUES[word] ?? null
  }
  return OPERATORS[word] ?? null
}

/** The start of the statement that has the position `pos`: the offset of its first line, and its kind. */
export function statementAt(text: string, pos: number): { from: number; kind: string } {
  let lineStart = text.lastIndexOf('\n', pos - 1) + 1
  for (;;) {
    const end = text.indexOf('\n', lineStart)
    const line = text.slice(lineStart, end < 0 ? text.length : end)
    const keyword = STATEMENT_START.exec(line)?.[1]
    if (keyword) return { from: lineStart, kind: keyword }
    if (findAtDepth0(line, '->', 0, line.length) >= 0) return { from: lineStart, kind: 'rule' }
    if (lineStart === 0) return { from: 0, kind: '' }
    lineStart = text.lastIndexOf('\n', lineStart - 2) + 1
  }
}

function describeModule(tok: Token, text: string): Help | null {
  const word = tok.text
  if (word[0] === '@') {
    const name = word.slice(1)
    return name ? h(`${word}(values)`, `Put the shape \`${name}\` here, along the direction of the turtle. The \`shape ${name}\` line defines it.`) : SHAPE_USE
  }
  if (TURTLE[word]) return TURTLE[word]
  if (isCapital(word)) {
    // `FF` is two modules, so a name is one capital letter and the lowercase letters after it.
    const name = /^[A-Z][a-z0-9_]*/.exec(word)![0]
    if (TURTLE[name]) return TURTLE[name]
    const rules = text.split('\n').filter((line) => new RegExp(`^\\s*${name}\\s*(\\(|:|->)`).test(line) && line.includes('->')).length
    const what = rules === 0 ? 'No rule replaces it.' : rules === 1 ? 'One rule replaces it.' : `${rules} rules replace it.`
    return h(name, `A module of this program. The turtle draws nothing for it. ${what}`)
  }
  // Two symbols with no space between them, for example `&&`, are two turtle symbols here.
  return TURTLE[word[0]] ?? null
}

/**
 * Returns the help for the symbol at a position of the program, or null. The
 * same character can have two meanings: `+` is a turn in a rule, and it is an
 * addition in a value. Thus the function looks at the place of the symbol in
 * its statement.
 */
export function describeAt(source: string, pos: number): Help | null {
  const text = blankComments(source)
  const tok = tokenAt(text, Math.max(0, Math.min(pos, text.length)))
  if (!tok) return null
  // A label in quotation marks is not code.
  const lineFrom = text.lastIndexOf('\n', tok.from - 1) + 1
  if ((text.slice(lineFrom, tok.from).match(/"/g)?.length ?? 0) % 2 === 1 || tok.text === '"') return null
  const st = statementAt(text, tok.from)
  const inValue = depthAt(text, st.from, tok.from) > 0

  if (st.kind === 'rule' || st.kind === 'axiom') {
    if (tok.text === 'repeat' && !inValue) return RULES.repeat
    if ((tok.text === '{' || tok.text === '}') && !inValue && isBlockBrace(text, st.from, tok.from)) return tok.text === '{' ? RULES.repeat : BLOCK_END
    if (inValue && /^[a-z]/.test(tok.text) && isCounter(text, st.from, tok)) return h(tok.text, COUNTER_TEXT)
    if (st.kind === 'axiom') {
      if (tok.text === 'axiom') return STATEMENTS.axiom
      const colon = text.indexOf(':', st.from)
      if (tok.from <= colon) return STATEMENTS.axiom
      return inValue ? describeValue(tok, text, null, false) : describeModule(tok, text)
    }
    const lineEnd = text.indexOf('\n', st.from)
    const arrow = findAtDepth0(text, '->', st.from, lineEnd < 0 ? text.length : lineEnd)
    const headText = text.slice(st.from, arrow)
    const pred = /^\s*(@?[A-Za-z]\w*|[+\-&^\\/!])\s*(?:\(([^)]*)\))?/.exec(headText)
    const formals = pred ? { module: pred[1], names: (pred[2] ?? '').split(',').map((s) => s.trim()).filter(Boolean) } : null
    if (tok.text === '->') return RULES['->']
    if (tok.from < arrow) {
      const colon = findAtDepth0(text, ':', st.from, arrow)
      if (colon >= 0 && tok.from === colon) return RULES[':']
      if (colon >= 0 && tok.from > colon) return describeValue(tok, text, formals, false)
      if (inValue) return describeValue(tok, text, formals, false)
      const what = describeModule(tok, text)
      return what && h(what.head, `${what.text} This rule replaces it.`)
    }
    if (inValue) return describeValue(tok, text, formals, false)
    // An alternative starts with `|`, a weight, and `:`. Other `|` symbols are for the turtle.
    const altFrom = Math.max(lineFrom, arrow + 2)
    const alt = /^\s*\|\s*[^:|[\]()\n]*:/.exec(text.slice(altFrom))
    if (alt && tok.from < altFrom + alt[0].length) return RULES.alt
    return describeModule(tok, text)
  }

  if (st.kind === 'shape') {
    const decl = /^\s*shape\s+([A-Z]\w*)\s*(?:\(([^)]*)\))?/.exec(text.slice(st.from))
    const formals = decl ? { module: decl[1], names: (decl[2] ?? '').split(',').map((s) => s.trim()).filter(Boolean) } : null
    if (decl && tok.text === decl[1]) return h(`shape ${decl[1]}`, `The name of the shape. \`@${decl[1]}\` puts the shape in the plant.`)
    if (OUTLINE_VALUES[tok.text] && /^\s*:/.test(text.slice(tok.to))) return OUTLINE_VALUES[tok.text]
    if (SHAPES[tok.text]) return SHAPES[tok.text]
    if (formals?.names.includes(tok.text)) return h(tok.text, `A value of the shape \`${formals.module}\`. \`@${formals.module}(…)\` gives the value.`)
    return describeValue(tok, text, null, true)
  }

  if (STATEMENTS[tok.text] && (tok.text === st.kind || ['in', 'step', 'strength', 'shading', 'outline'].includes(tok.text))) return STATEMENTS[tok.text]
  if (['param', 'const', 'palette'].includes(st.kind)) {
    const name = new RegExp(`^\\s*${st.kind}\\s+([a-z]\\w*)`).exec(text.slice(st.from))?.[1]
    if (name === tok.text && tok.from < text.indexOf('=', st.from)) return STATEMENTS[st.kind]
    if (tok.text[0] === '@') return h('@0.5', 'The position of a color in the palette, from 0 to 1.')
  }
  if (st.kind === '') return null
  return describeValue(tok, text, null, false)
}
