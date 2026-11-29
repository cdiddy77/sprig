// The library of ready parts. A part is a rule (or a shape) with a name, and the
// parameters that it uses. The app puts the code of a part into the program, so
// the user can read it and change it. This module has no DOM code.

import { blankComments, depthAt, findAtDepth0, statementAt } from './help'

export interface Part {
  id: string
  title: string
  /** One sentence for the menu. Text between backticks is code. */
  text: string
  /** The module that the app writes into the program, for example `Stem(2, 0.06)`. */
  call: string
  /** The name that the code defines: a module name, or a shape name with `@` before it. */
  defines: string
  /** The `param` lines that the code uses. */
  params: string[]
  /** The rules or the shape, with comments. */
  code: string
  /** The ids of the parts that the code uses. */
  needs: string[]
  /** The minimum value of `steps` for the full growth of the part. */
  steps?: number
}

const PARAMS = {
  parts: 'param parts = 5 in 1..12 step 1 "Parts in a stem"',
  bend: 'param bend = 12 in 0..45 "Random bend"',
  bark: 'param bark = #a08363 "Stem color"',
  green: 'param green = #7fb069 "Leaf color"',
  pink: 'param pink = #ec8fa6 "Petal color"',
  open: 'param open = 55 in 0..120 "Leaf angle"',
  droop: 'param droop = 5 in 0..15 "Frond curve"',
  levels: 'param levels = 5 in 1..8 step 1 "Levels"',
  fork: 'param fork = 30 in 5..80 "Fork angle"',
  shorter: 'param shorter = 0.8 in 0.5..0.95 "Length ratio"',
  thinner: 'param thinner = 0.7 in 0.4..0.95 "Width ratio"',
}

export const PARTS: Part[] = [
  {
    id: 'stem',
    title: 'Stem',
    text: 'A stem in parts. Each part bends by a random angle in a range that a slider sets.',
    call: 'Stem(2, 0.06)',
    defines: 'Stem',
    params: [PARAMS.parts, PARAMS.bend, PARAMS.bark],
    code: `// Stem(l, w) is a stem with the length l and the width w.
// It has \`parts\` parts. After each part, the stem bends by
// a random angle from -bend to +bend.
Stem(l, w) ->
  C(bark)
  repeat(parts) {
    !(w)
    F(l / parts)
    +(0 ~ bend)
    &(0 ~ bend)
  }`,
    needs: [],
  },
  {
    id: 'leaf',
    title: 'Leaf',
    text: 'One leaf. The other parts use this shape for their leaves.',
    call: '[ &(50) @Leaf(0.6) ]',
    defines: '@Leaf',
    params: [PARAMS.green],
    code: `// @Leaf(s) is a leaf with the length s. \`u\` is the position
// along the leaf.
shape Leaf(s) = petal(length: s, width: s * 0.42, tip: 0.9)
  fill vary(
      mix(darken(green, 0.14), lighten(green, 0.1), u),
      0.05, 0.02, 14)`,
    needs: [],
  },
  {
    id: 'whorl',
    title: 'Whorl',
    text: 'A ring of leaves around one point of the stem.',
    call: 'Whorl(5, 0.6)',
    defines: 'Whorl',
    params: [PARAMS.open],
    code: `// Whorl(n, s) is a ring of n leaves with the length s.
// Each turn of the block makes one leaf, then rolls to the
// place of the next leaf.
Whorl(n, s) -> repeat(n) {
  [ &(open ~ 8) @Leaf(s ~ s * 0.15) ]
  /(360 / n)
}`,
    needs: ['leaf'],
  },
  {
    id: 'spiral',
    title: 'Spiral',
    text: 'A stem with leaves in a spiral. The leaves get smaller toward the tip.',
    call: 'Spiral(14, 2, 0.6)',
    defines: 'Spiral',
    params: [PARAMS.green, PARAMS.open],
    code: `// Spiral(n, l, s) is a stem with the length l and n leaves.
// s is the length of the first leaf. i counts the leaves.
// Each leaf is at the golden angle from the leaf below it.
Spiral(n, l, s) ->
  C(darken(green, 0.2))
  repeat(n, i) {
    F(l / n)
    /(golden)
    [ &(open ~ 6) @Leaf(s * (1 - 0.6 * i / n)) ]
  }`,
    needs: ['leaf'],
  },
  {
    id: 'frond',
    title: 'Frond',
    text: 'A fern leaf: a curved stem with pairs of narrow leaves.',
    call: 'Frond(18, 3)',
    defines: 'Frond',
    params: [PARAMS.green, PARAMS.droop],
    code: `// Frond(n, l) is a fern leaf with the length l and n pairs
// of narrow leaves. i counts the pairs. The pairs get
// smaller toward the tip.
Frond(n, l) ->
  C(darken(green, 0.2))
  repeat(n, i) {
    F(l / n)
    &(droop ~ 2)
    [ +(62 ~ 4) @Pinna(l * 0.3 * (1 - 0.85 * i / n)) ]
    [ -(62 ~ 4) @Pinna(l * 0.3 * (1 - 0.85 * i / n)) ]
  }

// @Pinna(s) is one narrow leaf of a frond. s is its length.
shape Pinna(s) = petal(length: s, width: s * 0.2, tip: 0.8,
    widest: 0.3)
  fill vary(
      mix(darken(green, 0.16), lighten(green, 0.06), u),
      0.04, 0.02, 8)`,
    needs: [],
  },
  {
    id: 'flower',
    title: 'Flower',
    text: 'A flower with two rings of petals.',
    call: 'Flower(8, 0.5)',
    defines: 'Flower',
    params: [PARAMS.pink],
    code: `// Flower(n, s) is a flower with n petals with the length s,
// and a ring of small petals in its center.
Flower(n, s) ->
  repeat(n) { [ &(54 ~ 6) @Petal(s ~ s * 0.1) ] /(360 / n) }
  /(180 / n)
  repeat(n) { [ &(26 ~ 5) @Petal(s * 0.6) ] /(360 / n) }

// @Petal(s) is a petal with the length s.
shape Petal(s) = petal(length: s, width: s * 0.5, tip: 0.35,
    widest: 0.62)
  fill vary(mix(darken(pink, 0.12), lighten(pink, 0.12), u),
      0.04, 0.02, 8)`,
    needs: [],
  },
  {
    id: 'tree',
    title: 'Tree',
    text: 'A stem that divides again and again. It uses the Stem part, and it has leaves at its tips.',
    call: 'Tree(levels, 1.6, 0.16)',
    defines: 'Tree',
    params: [PARAMS.levels, PARAMS.fork, PARAMS.shorter, PARAMS.thinner],
    code: `// Tree(n, l, w) is a stem with a fork at its end. Each side
// of the fork is a smaller tree. n counts the levels that
// are left. The second rule puts leaves at the last level.
Tree(n, l, w) : n > 0 ->
  Stem(l, w)
  /(rand(0, 360))
  [ &(fork ~ 8) Tree(n - 1, l * shorter, w * thinner) ]
  [ ^(fork ~ 8) Tree(n - 1, l * shorter, w * thinner) ]
Tree(n, l, w) : n == 0 -> Whorl(3, l * 0.9)`,
    needs: ['stem', 'whorl'],
    steps: 12,
  },
]

export const partById = (id: string): Part | undefined => PARTS.find((p) => p.id === id)

const esc = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Tells if the program has a rule (or a shape) with the name that the part defines. */
export function hasPart(source: string, part: Part): boolean {
  const text = blankComments(source)
  if (part.defines[0] === '@') return new RegExp(`^[ \\t]*shape[ \\t]+${esc(part.defines.slice(1))}\\b`, 'm').test(text)
  return text.split('\n').some((line) => new RegExp(`^\\s*${esc(part.defines)}\\s*(\\(|:|->)`).test(line) && findAtDepth0(line, '->', 0, line.length) >= 0)
}

/** The part and the parts that it needs. A part comes after the parts that it needs. */
function withNeeds(part: Part, out: Part[] = []): Part[] {
  for (const id of part.needs) {
    const need = partById(id)
    if (need) withNeeds(need, out)
  }
  if (!out.includes(part)) out.push(part)
  return out
}

const WORD = /[A-Za-z0-9_]/
const STATEMENT_LINE = /^\s*(sprig|seed|steps|angle|tropism|background|look|param|const|palette|shape|axiom)\b/
const isStatementLine = (line: string) => STATEMENT_LINE.test(line) || findAtDepth0(line, '->', 0, line.length) >= 0

/**
 * Finds the place for a new module near the cursor. Returns -1 if the cursor is
 * not in the axiom or on the right side of a rule. `text` has no comments.
 */
function placeAt(text: string, pos: number): number {
  const lineFrom = text.lastIndexOf('\n', pos - 1) + 1
  const lineEnd = text.indexOf('\n', pos)
  if (text.slice(lineFrom, lineEnd < 0 ? text.length : lineEnd).trim() === '') return -1
  const st = statementAt(text, pos)
  let start: number
  if (st.kind === 'axiom') {
    const word = text.indexOf('axiom', st.from) + 5
    const colon = /^\s*:/.exec(text.slice(word))
    start = word + (colon ? colon[0].length : 0)
  } else if (st.kind === 'rule') {
    const end = text.indexOf('\n', st.from)
    start = findAtDepth0(text, '->', st.from, end < 0 ? text.length : end) + 2
  } else {
    return -1
  }
  if (pos < start) return -1
  // Go to the end of the module that has the cursor.
  let at = pos
  if (at > 0 && WORD.test(text[at - 1])) while (at < text.length && WORD.test(text[at])) at++
  if (text[at] === '(' && at > 0 && /[A-Za-z+\-&^\\/!]/.test(text[at - 1])) {
    let depth = 0
    for (; at < text.length; at++) {
      if (text[at] === '(') depth++
      else if (text[at] === ')' && --depth === 0) break
    }
    at = Math.min(text.length, at + 1)
  }
  if (depthAt(text, st.from, at) !== 0) return -1
  // The start of an alternative (`| 3:`) is not a place for a module.
  const from = Math.max(text.lastIndexOf('\n', at - 1) + 1, start)
  if (/^\s*\|[^:\n[\]]*$/.test(text.slice(from, at))) return -1
  // At the end of a line, the place is immediately after the last module.
  const end = text.indexOf('\n', at)
  if (text.slice(at, end < 0 ? text.length : end).trim() === '') at = from + text.slice(from, at).trimEnd().length
  return at
}

/** Finds the end of the axiom, or -1. `text` has no comments. */
function axiomEnd(text: string): number {
  const m = /^[ \t]*axiom\b/m.exec(text)
  if (!m) return -1
  let lineFrom = m.index
  for (;;) {
    const lineEnd = text.indexOf('\n', lineFrom)
    if (lineEnd < 0) return text.trimEnd().length
    const nextEnd = text.indexOf('\n', lineEnd + 1)
    const next = text.slice(lineEnd + 1, nextEnd < 0 ? text.length : nextEnd)
    if (next.trim() === '' || isStatementLine(next)) return lineFrom + text.slice(lineFrom, lineEnd).trimEnd().length
    lineFrom = lineEnd + 1
  }
}

/** The offset of the end of the last line that matches the pattern, or -1. */
function lastLineEnd(text: string, pattern: RegExp): number {
  let at = -1
  let offset = 0
  for (const line of text.split('\n')) {
    if (pattern.test(line)) at = offset + line.trimEnd().length
    offset += line.length + 1
  }
  return at
}

export interface Insertion {
  /** The new text of the program. */
  text: string
  /** The range of the new module in the new text. */
  from: number
  to: number
  /** A message for the user. Text between backticks is code. */
  note: string
}

/**
 * Puts a part into a program: its module at the cursor, its parameters after the
 * other parameters, and its code at the end. The function does not add a
 * parameter or a rule that the program already has.
 */
export function insertPart(source: string, pos: number, part: Part): Insertion {
  const text = blankComments(source)
  const all = withNeeds(part)
  const fresh = all.filter((p) => !hasPart(source, p))

  // The place of the module: at the cursor, or at the end of the axiom, or in a new axiom.
  let at = placeAt(text, Math.max(0, Math.min(pos, text.length)))
  let where = 'at the cursor'
  if (at < 0) {
    at = axiomEnd(text)
    where = 'at the end of the axiom'
  }

  // The lines for the top of the program: the `steps` line, the parameters, and a new axiom.
  const declared = new Set([...text.matchAll(/^[ \t]*(?:param|const|palette)[ \t]+([a-z][A-Za-z0-9_]*)/gm)].map((m) => m[1]))
  const lines: string[] = []
  for (const p of fresh) {
    for (const line of p.params) {
      const name = /^param (\w+)/.exec(line)![1]
      if (!declared.has(name)) {
        declared.add(name)
        lines.push(line)
      }
    }
  }
  const needSteps = Math.max(0, ...all.map((p) => p.steps ?? 0))
  const stepsLine = /^[ \t]*steps[ \t]+(.*)$/m.exec(text)
  let note = ''
  if (needSteps > 0 && !stepsLine) lines.unshift(`steps ${needSteps * 2}`)
  else if (needSteps > 0 && /^\d+(\.\d+)?\s*$/.test(stepsLine![1]) && Number(stepsLine![1]) < needSteps) {
    note = ` The part needs \`steps ${needSteps}\` or more for its full growth.`
  }
  if (at < 0) {
    if (lines.length > 0) lines.push('')
    lines.push(`axiom: ${part.call}`)
    where = 'in a new axiom'
  }

  // 1. The code of the parts that the program does not have, at the end.
  let out = source
  if (fresh.length > 0) {
    const body = source.trimEnd()
    out = (body ? body + '\n\n' : '') + fresh.map((p) => p.code).join('\n\n') + '\n'
  }

  // 2. The module.
  let from = -1
  let shift = 0
  if (at >= 0) {
    const lead = at > 0 && !/\s/.test(out[at - 1]) ? ' ' : ''
    const tail = at < out.length && !/\s/.test(out[at]) ? ' ' : ''
    out = out.slice(0, at) + lead + part.call + tail + out.slice(at)
    from = at + lead.length
    shift = lead.length + part.call.length + tail.length
  }

  // 3. The lines for the top: after the last parameter, or before the axiom, or after the first lines.
  if (lines.length > 0) {
    let top = lastLineEnd(text, /^[ \t]*(param|const)\b/)
    let block = '\n' + lines.join('\n')
    if (top < 0) {
      const axiom = /^[ \t]*axiom\b/m.exec(text)
      if (axiom) {
        top = axiom.index
        block = lines.join('\n') + '\n\n'
      } else {
        top = lastLineEnd(text, /^[ \t]*(sprig|seed|steps|angle|tropism|background|look)\b/)
        if (top < 0) {
          top = 0
          block = lines.join('\n') + '\n\n'
        }
      }
    }
    if (at >= 0 && top > at) top += shift
    out = out.slice(0, top) + block + out.slice(top)
    if (from >= top) from += block.length
    if (at < 0) from = top + block.indexOf('axiom: ') + 'axiom: '.length
  }

  const names = fresh.map((p) => `\`${p.defines}\``)
  const added = names.length === 0 ? '' : ` The code of ${names.join(', ')} is at the end of the program.`
  return { text: out, from, to: from + part.call.length, note: `\`${part.call}\` is ${where}.${added}${note}` }
}
