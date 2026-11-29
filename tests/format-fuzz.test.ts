// A random test of the formatter. It makes programs with many layouts and
// examines three properties of each result.

import { expect, test } from 'vitest'
import { format } from '../src/core/lang/format'
import { parse } from '../src/core/lang/parser'

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function gen(r: () => number) {
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const expr = (d: number): string => {
    const k = r()
    if (d <= 0 || k < 0.3) return pick(['1', '2.5', '.5', 'a', 'b', 'n', '137.5', '1e3', 'time', '#ff8800', 'true'])
    if (k < 0.6) return `${expr(d - 1)}${pick([' ', ''])}${pick(['+', '-', '*', '/', '^', '~', '<', '>=', '==', '&&', '||', '%'])}${pick([' ', ''])}${expr(d - 1)}`
    if (k < 0.7) return `(${expr(d - 1)})`
    if (k < 0.78) return `${pick(['-', '!'])}${expr(d - 1)}`
    if (k < 0.9) return `${pick(['sin', 'rand', 'max', 'mix'])}(${expr(d - 1)}, ${expr(d - 1)})`
    if (k < 0.95) return `petal(length: ${expr(d - 1)}, ${expr(d - 1)}, width: ${expr(d - 1)})`
    return `(${expr(d - 1)}, ${expr(d - 1)}, ${expr(d - 1)})`
  }
  const args = () => (r() < 0.5 ? '' : `(${Array.from({ length: 1 + Math.floor(r() * 3) }, () => expr(2 + Math.floor(r() * 3))).join(pick([', ', ',']))})`)
  const sep = () => pick([' ', ' ', '', '  ', '\n  '])
  const items = (d: number, n: number): string => {
    let out = ''
    for (let i = 0; i < n; i++) {
      const k = r()
      let it: string
      if (k < 0.45) it = pick(['F', 'A', 'B', 'X', 'Bud', '@Leaf', 'C']) + args()
      else if (k < 0.7) it = pick(['+', '-', '&', '^', '/', '\\', '!', '$', '%', '|', '/', '/']) + (r() < 0.4 ? args() : '')
      else if (k < 0.75) it = 'f' + (r() < 0.5 ? '(1)' : '()')
      else if (k < 0.87 && d > 0) it = `[${sep()}${items(d - 1, Math.floor(r() * 5))}${sep()}]`
      else if (k < 0.92 && d > 0) it = `{${sep()}${items(0, 1 + Math.floor(r() * 3)).replace(/[{}]/g, '')} . ${sep()}}`
      else if (k < 0.99 && d > 0) it = `repeat(${expr(1)}${r() < 0.5 ? ', i' + d : ''}) {${sep()}${items(d - 1, Math.floor(r() * 5))}${sep()}}`
      else it = pick([']', '[', '}'])
      out += (i ? sep() : '') + it
    }
    return out
  }
  let src = `axiom: ${items(2, 1 + Math.floor(r() * 8))}\n`
  const rules = Math.floor(r() * 3)
  for (let i = 0; i < rules; i++) {
    const head = pick(['A', 'B(a, b)', 'X(n)', 'F', '+(a)', '@Leaf(a)']) + (r() < 0.4 ? ` : ${expr(2)}` : '') + ' ->'
    if (r() < 0.3) src += `${head}\n  | ${expr(1)} : ${items(2, Math.floor(r() * 6))}\n  | 1: ${items(2, Math.floor(r() * 6))}\n`
    else src += `${head} ${items(3, Math.floor(r() * 10))}\n`
  }
  if (r() < 0.3) src += `palette p = ${expr(2)}, ${expr(1)} @${expr(1)}, ${expr(3)}\n`
  if (r() < 0.3) src += `shape Leaf(a) = petal(length: ${expr(3)}, width: ${expr(3)}) fill ${expr(3)} stroke ${expr(2)} width ${expr(1)}\n`
  if (r() < 0.3) src += `param q = ${expr(2)} in 0..${expr(1)}\n`
  return src
}

test('the formatter keeps the program, is stable, and ignores the white space of the source', () => {
  const bad: string[] = []
  let valid = 0
  for (let seed = 1; seed <= 600; seed++) {
    const src = gen(rng(seed))
    // `//` after a space is a comment. The text of a comment is not code, so do not use these programs.
    if (/(^|\s)\/\//.test(src)) continue
    const res = format(src)
    // 1. The result is the same program.
    if (!res.ok) bad.push(`not the same program, seed ${seed}\n${src}`)
    // 2. A second run changes nothing.
    else if (format(res.text).text !== res.text) bad.push(`not stable, seed ${seed}\n${src}`)
    if (parse(src).diagnostics.length) continue
    valid++
    // 3. More spaces in the source give the same result. Thus no statement stayed as it was.
    if (format(src.replace(/ /g, '   ')).text !== res.text) bad.push(`depends on white space, seed ${seed}\n${src}`)
  }
  expect(bad).toEqual([])
  expect(valid).toBeGreaterThan(500)
})
