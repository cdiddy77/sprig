// The lessons. Each lesson is a small program, a short text, and one task.
// This module has no DOM code, so the tests can run each lesson.

import { parse } from '../core/lang/parser'
import type { RunResult } from '../core/run'
import { insertPart, partById } from './parts'

export interface Lesson {
  id: string
  title: string
  /**
   * The paragraphs of the lesson. Text between backticks is code. A paragraph
   * that starts with `- ` is an item of a list.
   */
  text: string[]
  task: string
  /** The text that shows when the task is done. It tells the user what to try next. */
  done: string
  /** The program at the start of the lesson. */
  start: string
  /** A program that does the task. */
  answer: string
  /** Returns true if the program does the task. `code` is the source with no comments. */
  check(code: string, result: RunResult): boolean
}

/** Removes the comments. A comment starts with `//` at the start of a line or after a space. */
export function stripComments(source: string): string {
  return source.replace(/(^|\s)\/\/[^\n]*/g, '$1')
}

const count = (text: string, re: RegExp): number => text.match(re)?.length ?? 0
/** The module string of the axiom. The axiom can have more than one line. */
function axiomOf(code: string): string {
  for (const s of parse(code).statements) {
    const text = code.slice(s.from, s.to)
    const word = /^axiom\s*:?/.exec(text)
    if (word) return text.slice(word[0].length)
  }
  // The axiom has an error. Use its first line.
  return /^\s*axiom\s*:(.*)$/m.exec(code)?.[1] ?? ''
}
const head = (n: number, title: string) => `sprig 0.1\n// Lesson ${n}. ${title}\n`

// ---- the tree of lessons 9 to 15 ----
// The lessons build one tree. Each lesson starts from the answer of the lesson before it.

const TREE_PARAMS = `param levels = 4 in 1..7 step 1 "Levels"
param parts = 4 in 1..8 step 1 "Parts in a branch"
param bend = 12 in 0..40 "Random bend"
param fork = 30 in 5..80 "Fork angle"`

const flatTree = (sides: string) => `${TREE_PARAMS}

axiom: !(0.06) Branch(levels, parts)

// A part of a branch. k counts the parts that are left.
Branch(n, k) : k > 0 -> F(0.5) +(0 ~ bend) Branch(n, k - 1)

// A fork. No parts are left, so the branch divides.
// n counts the levels that are left.
Branch(n, k) : k == 0 && n > 0 ->
${sides}
`

const FLAT_SIDES = `  [ +(fork) Branch(n - 1, parts) ]
  [ -(fork) Branch(n - 1, parts) ]`

const RATIO_PARAMS = `${TREE_PARAMS}
param shorter = 0.8 in 0.5..0.95 "Length ratio"`

const PART_RULE = `// Branch(n, k, l, w) is the end of a branch that grows.
//   n: the levels that are left
//   k: the parts that are left
//   l: the length of the branch
//   w: the width
Branch(n, k, l, w) : k > 0 ->
  !(w)
  F(l / parts)
  +(0 ~ bend)
  &(0 ~ bend)
  Branch(n, k - 1, l, w)`

const forkRule = (w: string) => `Branch(n, k, l, w) : k == 0 && n > 0 ->
  /(rand(0, 360))
  [ +(fork) Branch(n - 1, parts, l * shorter, ${w}) ]
  [ -(fork) Branch(n - 1, parts, l * shorter, ${w}) ]`

const LEAF_PARAMS = `${RATIO_PARAMS}
param thinner = 0.7 in 0.4..0.95 "Width ratio"
param bark = #9c7b5a "Bark color"
param green = #7fb069 "Leaf color"`

const LEAF_AXIOM = `axiom: C(bark) Branch(levels, parts, 2, 0.2)`

const ONE_LEAF = `// The last level. Put a leaf at the end of the branch.
Branch(n, k, l, w) : k == 0 && n == 0 -> @Leaf(0.5)`

const THREE_LEAVES = `// The last level. Put three leaves at the end.
Branch(n, k, l, w) : k == 0 && n == 0 ->
  [ &(40 ~ 20) @Leaf(0.5 ~ 0.15) ]
  /(120 ~ 30)
  [ &(40 ~ 20) @Leaf(0.5 ~ 0.15) ]
  /(120 ~ 30)
  [ &(40 ~ 20) @Leaf(0.5 ~ 0.15) ]`

const leafShape = (fill: string) => `shape Leaf(s) = petal(length: s, width: s * 0.45, tip: 0.9)
  fill ${fill}`

/** A fill with a gradient along the leaf and a small random change. It is too long for one line. */
const GRADIENT_FILL = `vary(
      mix(darken(green, 0.14), lighten(green, 0.1), u),
      0.05, 0.02, 14)`

/** One side of a fork, in an alternative. `roll` is a module that comes before the turn, or an empty text. */
const side = (roll: string) => `    [
${roll ? `      ${roll}\n` : ''}      +(fork)
      Branch(n - 1, parts, l * shorter, w * thinner)
    ]`

const chanceRule = (first: number) => `// A fork with two branches, or a fork with three branches.
Branch(n, k, l, w) : k == 0 && n > 0 ->
  | ${first}:
    /(rand(0, 360))
${side('')}
${side('/(180)')}
  | 1:
    /(rand(0, 360))
${side('')}
${side('/(120)')}
${side('/(240)')}`

const fullTree = (n: number, title: string, bendValue: string) => `${head(n, title)}
seed 4
steps 60
background #2b3640, #0e1418
${LEAF_PARAMS}

${LEAF_AXIOM}

${PART_RULE.replace('+(0 ~ bend)', `+(${bendValue})`)}

${chanceRule(3)}

${THREE_LEAVES}

${leafShape(GRADIENT_FILL)}
`

// ---- the lessons ----

// ---- the last lessons: shorter ways to write a plant ----

const repeatStem = (size: string) => `${head(16, 'Repeat.')}
seed 1
param parts = 6 in 1..12 step 1 "Parts"
param bend = 15 in 0..40 "Bend"
param green = #7fb069 "Leaf color"

axiom: Stem(2.4)

// The block makes one part of the stem, with two leaves.
// It does this \`parts\` times. i counts the parts from 0.
Stem(l) -> repeat(parts, i) {
  !(0.05)
  F(l / parts)
  +(0 ~ bend)
  [ +(60) @Leaf(${size}) ]
  [ -(60) @Leaf(${size}) ]
}

shape Leaf(s) = petal(length: s, width: s * 0.42, tip: 0.9)
  fill mix(darken(green, 0.14), lighten(green, 0.1), u)
`

const PARTS_START = insertPart(`${head(17, 'Ready parts.')}\nseed 2\n`, 0, partById('stem')!).text

export const LESSONS: Lesson[] = [
  {
    id: 'turtle',
    title: 'The turtle',
    text: [
      'A sprig program gives a string of symbols to a turtle. The turtle reads the symbols from left to right and draws the picture.',
      '- `F` moves the turtle forward and draws a segment.',
      '- `+` turns the turtle to the left. `-` turns it to the right.',
      'The line `axiom:` has the start string. Here the turtle draws two segments, turns, and draws one more segment.',
      'The picture always shows the full plant. Thus a longer line does not look longer.',
    ],
    task: 'Add `+ F` two more times at the end of the axiom. The line becomes a curve.',
    done: 'Each `+` turns the turtle by 25 degrees. The next lesson shows how to change this angle.',
    start: `${head(1, 'The turtle.')}\naxiom: F F + F\n`,
    answer: `${head(1, 'The turtle.')}\naxiom: F F + F + F + F\n`,
    check: (code) => count(axiomOf(code), /F/g) >= 5 && count(axiomOf(code), /[+-]/g) >= 3,
  },
  {
    id: 'values',
    title: 'Values',
    text: [
      'A symbol can have a value in parentheses.',
      '- `F(2)` draws a segment with a length of 2.',
      '- `+(90)` turns left by 90 degrees.',
      '- `!(0.1)` sets the width of the stem.',
      '- `C(#e2706b)` sets the color.',
      'A symbol with no value uses a default value. For a turn, a line such as `angle 25` sets the default.',
    ],
    task: 'Draw a closed square. Each side is `F(2)`, and each corner is `+(90)`.',
    done: 'Try a color: put `C(#e2706b)` before the first `F`.',
    start: `${head(2, 'Values.')}\naxiom: !(0.1) F(2) +(90) F(1)\n`,
    answer: `${head(2, 'Values.')}\naxiom: !(0.1) F(2) +(90) F(2) +(90) F(2) +(90) F(2)\n`,
    check: (code) => {
      const axiom = axiomOf(code)
      const corners = /^\s*angle\s+90\b/m.test(code) ? count(axiom, /[+-]/g) : count(axiom, /[+-]\(\s*90\s*\)/g)
      return count(axiom, /F/g) >= 4 && corners >= 3
    },
  },
  {
    id: 'branches',
    title: 'Branches',
    text: [
      '`[` starts a branch. The turtle remembers its position and its direction.',
      '`]` ends the branch. The turtle goes back to the position that it remembers.',
      'Here the turtle draws a segment, then a branch to the left, and then more of the stem.',
      'A branch can have branches of its own.',
    ],
    task: 'Add a branch to the right, after the first branch: `[ -(40) F ]`.',
    done: 'Try a branch in a branch: `[ +(40) F [ -(40) F ] F ]`.',
    start: `${head(3, 'Branches.')}\naxiom: !(0.08) F [ +(40) F ] F\n`,
    answer: `${head(3, 'Branches.')}\naxiom: !(0.08) F [ +(40) F ] [ -(40) F ] F\n`,
    check: (code) => count(axiomOf(code), /\[/g) >= 2 && /\[\s*-/.test(axiomOf(code)),
  },
  {
    id: 'rules',
    title: 'Rules',
    text: [
      'A rule replaces a symbol with new symbols. The symbol on the left of `->` is the symbol that the rule replaces.',
      'sprig applies the rules to all symbols at the same time. This is one growth step. The line `steps` sets the number of steps.',
      'After one step, the `F` of the axiom is a stem with two branches. After two steps, each `F` of that stem is a stem with two branches.',
      'A set of rules of this type is an L-system.',
    ],
    task: 'Change `steps 1` to `steps 4`. Then push the play button below the picture to see the growth.',
    done: 'A small rule makes a large plant, because each step applies the rule to each `F`. Change the rule and look at the result. For example, remove one branch.',
    start: `${head(4, 'Rules.')}\nsteps 1\nangle 25\n\naxiom: F\nF -> F [ + F ] F [ - F ] F\n`,
    answer: `${head(4, 'Rules.')}\nsteps 4\nangle 25\n\naxiom: F\nF -> F [ + F ] F [ - F ] F\n`,
    check: (_code, result) => result.steps >= 3,
  },
  {
    id: 'buds',
    title: 'Buds',
    text: [
      'A name with a capital letter is a module. The turtle knows some modules, for example `F`. The turtle ignores all other modules: they draw nothing.',
      'A module that draws nothing is useful as a bud. It marks a place where the plant grows. Here `X` is a bud.',
      'The rule replaces each bud with two segments, two side branches that end in a bud, and a new bud at the tip.',
      'No rule replaces `F`, so a segment does not change after its birth. Thus the old parts of the plant are as short as the new parts.',
    ],
    task: 'Add a second rule on a new line: `F -> F F`. Then each segment gets two times as long in each step.',
    done: 'Now the trunk is long and the tips are short, as in a real plant. A module name can have more letters, for example `Bud`. But `FF` is two modules: `F` and `F`.',
    start: `${head(5, 'Buds.')}\nsteps 5\nangle 25\n\naxiom: X\nX -> F [ + X ] F [ - X ] + X\n`,
    answer: `${head(5, 'Buds.')}\nsteps 5\nangle 25\n\naxiom: X\nX -> F [ + X ] F [ - X ] + X\nF -> F F\n`,
    check: (code) => /^\s*F\s*->/m.test(code),
  },
  {
    id: 'counter',
    title: 'A counter',
    text: [
      'A module can carry values. In a rule, the names in parentheses on the left get these values. Here `n` is 6 at the start.',
      'A rule can have a condition after `:`. The rule applies only when the condition is true.',
      'This rule replaces `A(6)` with a segment, a turn, and `A(5)`. The next step makes `A(4)`, and so on. `A(0)` stays, because `n > 0` is false. Thus `n` counts the parts of the stem.',
      'You can use `n` in each value on the right side.',
    ],
    task: 'Make the stem thinner toward the tip. Change `!(0.1)` to `!(0.02 * n)`.',
    done: 'The width now changes with the counter. The same method can change a length, an angle, or a color along a stem.',
    start: `${head(6, 'A counter.')}\nsteps 20\n\naxiom: A(6)\nA(n) : n > 0 -> !(0.1) F +(15) A(n - 1)\n`,
    answer: `${head(6, 'A counter.')}\nsteps 20\n\naxiom: A(6)\nA(n) : n > 0 -> !(0.02 * n) F +(15) A(n - 1)\n`,
    check: (code) => /!\([^)]*\bn\b/.test(code),
  },
  {
    id: 'parameters',
    title: 'Parameters',
    text: [
      'A `param` line gives a name to a value, and it makes a control in the Controls panel.',
      'The line `param parts = 6 in 1..12 step 1 "Parts"` has a name, a value, the range of the slider, the step of the slider, and a label. Only the name and the value are necessary.',
      'When you move a slider, sprig writes the new value into the code. Thus the code always shows the full state of the plant.',
      'A `const` line gives a name to a value, but it makes no control.',
    ],
    task: 'Add the line `param bend = 15 in 0..40 "Bend"` below the other `param` line. Then change `+(15)` to `+(bend)`. Move the new slider.',
    done: 'Each number that you want to play with can be a parameter. A parameter can also be a color (`param green = #7fb069`) or a switch (`param open = true`).',
    start: `${head(7, 'Parameters.')}\nsteps 20\nparam parts = 6 in 1..12 step 1 "Parts"\n\naxiom: A(parts)\nA(n) : n > 0 -> !(0.02 * n) F +(15) A(n - 1)\n`,
    answer: `${head(7, 'Parameters.')}\nsteps 20\nparam parts = 6 in 1..12 step 1 "Parts"\nparam bend = 15 in 0..40 "Bend"\n\naxiom: A(parts)\nA(n) : n > 0 -> !(0.02 * n) F +(bend) A(n - 1)\n`,
    check: (code, result) =>
      result.params.some((p) => p.name !== 'parts' && p.type !== 'color' && new RegExp(`[+\\-&^\\\\/]\\([^()]*\\b${p.name}\\b`).test(code)),
  },
  {
    id: 'random',
    title: 'Random values',
    text: [
      'Each part of this stem bends by the same angle, so the stem is a regular curve. A real stem is not regular.',
      '`a ~ b` gives a random value from `a - b` to `a + b`. For example, `20 ~ 5` is a value from 15 to 25. Each part of the plant gets a different value.',
      '`0 ~ bend` is a value from `-bend` to `+bend`. Thus the slider sets the limit of the random angle.',
      'The `seed` line selects the set of random values. The same seed always gives the same plant.',
    ],
    task: 'Change `+(bend)` to `+(0 ~ bend)`. Then push the New button of the seed control to see other stems.',
    done: 'There are more random functions: `rand(a, b)` gives a value from `a` to `b`, and `pick(x, y, z)` gives one of its values. The Seeds panel shows nine other seeds.',
    start: `${head(8, 'Random values.')}\nseed 1\nsteps 20\nparam parts = 8 in 1..12 step 1 "Parts"\nparam bend = 15 in 0..40 "Bend"\n\naxiom: A(parts)\nA(n) : n > 0 -> !(0.02 * n) F +(bend) A(n - 1)\n`,
    answer: `${head(8, 'Random values.')}\nseed 1\nsteps 20\nparam parts = 8 in 1..12 step 1 "Parts"\nparam bend = 15 in 0..40 "Bend"\n\naxiom: A(parts)\nA(n) : n > 0 -> !(0.02 * n) F +(0 ~ bend) A(n - 1)\n`,
    check: (code) => /[+\-&^\\/]\((?:[^()]|\([^()]*\))*~/.test(code),
  },
  {
    id: 'fork',
    title: 'A fork',
    text: [
      'A tree needs two counters. `k` counts the parts that are left in a branch. `n` counts the levels of branches that are left.',
      'The first rule makes one part, as in the last lesson. It applies while `k > 0`.',
      'The second rule applies when no parts are left (`k == 0`). It makes a fork. Each side of a fork is a branch `[ ]` with a new `Branch` module. The new module has one level less, and the full number of parts.',
      'When `n` is 0, no rule applies, and the growth stops.',
    ],
    task: 'The fork has only one side now. Add the other side to the second rule, on a new line: `[ -(fork) Branch(n - 1, parts) ]`.',
    done: 'Move the Levels slider. Each level makes two times as many branches. This is recursion: a `Branch` makes new `Branch` modules, until the counter stops it.',
    start: `${head(9, 'A fork.')}\nseed 2\nsteps 60\n${flatTree('  [ +(fork) Branch(n - 1, parts) ]')}`,
    answer: `${head(9, 'A fork.')}\nseed 2\nsteps 60\n${flatTree(FLAT_SIDES)}`,
    check: (code) => count(code, /Branch\(\s*n\s*-\s*1/g) >= 2,
  },
  {
    id: 'space',
    title: 'Space',
    text: [
      'The turtle moves in space, not only on the paper. The picture is a view from the front.',
      '- `+` and `-` turn left and right.',
      '- `&` and `^` pitch down and up. In the picture, the branch comes toward you or goes away from you.',
      '- `/` and `\\` roll the turtle around its own direction. A roll does not change the direction, but it changes the plane of the next turns.',
      'This tree is flat, because it uses only `+` and `-`.',
    ],
    task: 'Add a roll to the fork rule, on a new line before the two sides: `/(90)`. Then each fork is at a right angle to the fork before it.',
    done: 'Try `/(rand(0, 360))` in place of `/(90)`. Also add `&(0 ~ bend)` after `+(0 ~ bend)` in the first rule. Then each part bends in two directions.',
    start: `${head(10, 'Space.')}\nseed 2\nsteps 60\n${flatTree(FLAT_SIDES)}`,
    answer: `${head(10, 'Space.')}\nseed 2\nsteps 60\n${flatTree('  /(90)\n' + FLAT_SIDES)}`,
    check: (code) => /(^|[\s\]])[/\\]\(/m.test(code.slice(code.indexOf('->') + 1)),
  },
  {
    id: 'ratios',
    title: 'Thinner and shorter',
    text: [
      'A module can carry more values. Here `Branch(n, k, l, w)` also carries the length `l` of the full branch and the width `w`.',
      'The first rule draws one part with the width `w` and the length `l / parts`.',
      'The fork rule gives new values to the next level. `l * shorter` makes each level shorter than the level before it.',
    ],
    task: 'Make each level thinner also. In the two sides of the fork rule, change the last value `w` to `w * 0.7`.',
    done: 'Make a parameter for the ratio: add `param thinner = 0.7 in 0.4..0.95`, and write `w * thinner`. Then you have a slider for it.',
    start: `${head(11, 'Thinner and shorter.')}\nseed 2\nsteps 60\n${RATIO_PARAMS}\n\naxiom: Branch(levels, parts, 2, 0.2)\n\n${PART_RULE}\n\n${forkRule('w')}\n`,
    answer: `${head(11, 'Thinner and shorter.')}\nseed 2\nsteps 60\n${RATIO_PARAMS}\n\naxiom: Branch(levels, parts, 2, 0.2)\n\n${PART_RULE}\n\n${forkRule('w * 0.7')}\n`,
    check: (code) => count(code, /Branch\([^()]*,\s*w\s*\*/g) >= 2,
  },
  {
    id: 'leaves',
    title: 'Leaves',
    text: [
      'A `shape` line defines a flat shape with an outline and a fill. `@Leaf(0.5)` puts the shape at the position of the turtle, along its direction.',
      '`petal` is an outline with a tip. Its values have names: `length`, `width`, `tip` (1 is a sharp point, 0 is a round end), and `widest` (the position of the widest part). The other outline is `ellipse(length: 1, width: 0.5)`.',
      'This program defines the shape `Leaf`, but no rule uses it. The tree also has no rule for the last level, where `n` is 0.',
    ],
    task: 'Add a third rule above the `shape` line: `Branch(n, k, l, w) : k == 0 && n == 0 -> @Leaf(0.5)`.',
    done: 'Put three leaves at each tip. Replace `@Leaf(0.5)` with `[ &(40) @Leaf(0.5) ] /(120) [ &(40) @Leaf(0.5) ] /(120) [ &(40) @Leaf(0.5) ]`.',
    start: `${head(12, 'Leaves.')}\nseed 2\nsteps 60\n${LEAF_PARAMS}\n\n${LEAF_AXIOM}\n\n${PART_RULE}\n\n${forkRule('w * thinner')}\n\n${leafShape('green')}\n`,
    answer: `${head(12, 'Leaves.')}\nseed 2\nsteps 60\n${LEAF_PARAMS}\n\n${LEAF_AXIOM}\n\n${PART_RULE}\n\n${forkRule('w * thinner')}\n\n${ONE_LEAF}\n\n${leafShape('green')}\n`,
    check: (code) => /@Leaf/.test(code),
  },
  {
    id: 'color',
    title: 'Color',
    text: [
      '`C(color)` sets the color of the stems that follow. A color is a hex value, for example `#9c7b5a`.',
      'A `param` with a color value makes a color control. Here `bark` and `green` are color parameters.',
      'Functions change a color: `lighten(c, 0.1)`, `darken(c, 0.1)`, `hue(c, 20)`, and `mix(a, b, t)`.',
      'In a `fill`, the name `u` is the position along the shape: 0 at the base and 1 at the tip.',
      '`vary(color, 0.05, 0.02, 14)` gives a small random change of lightness, chroma, and hue. Each leaf gets a different change.',
    ],
    task: 'All leaves have the same flat color. Change the fill to `fill vary(green, 0.05, 0.02, 14)`.',
    done: 'For a gradient along each leaf, write `mix(darken(green, 0.14), lighten(green, 0.1), u)` in place of `green`. A `palette` line gives a name to a gradient: `palette leaf = #2f5d34, #7fb069, #d9e8a0`. Then `leaf(u)` is the color at the position `u`.',
    start: `${head(13, 'Color.')}\nseed 2\nsteps 60\nbackground #2b3640, #0e1418\n${LEAF_PARAMS}\n\n${LEAF_AXIOM}\n\n${PART_RULE}\n\n${forkRule('w * thinner')}\n\n${THREE_LEAVES}\n\n${leafShape('green')}\n`,
    answer: `${head(13, 'Color.')}\nseed 2\nsteps 60\nbackground #2b3640, #0e1418\n${LEAF_PARAMS}\n\n${LEAF_AXIOM}\n\n${PART_RULE}\n\n${forkRule('w * thinner')}\n\n${THREE_LEAVES}\n\n${leafShape('vary(green, 0.05, 0.02, 14)')}\n`,
    check: (code) => /fill[^\n]*\bvary\(/.test(code),
  },
  {
    id: 'chance',
    title: 'Chance',
    text: [
      'A rule can have alternatives. Each alternative starts with `|`, a weight, and `:`. In each place, sprig selects one alternative. The seed controls the selection.',
      'An alternative with the weight 3 is three times as probable as an alternative with the weight 1.',
      'Here the fork rule has two alternatives: a fork with two branches, and a fork with three branches. The weights are equal, so half of the forks have three branches.',
    ],
    task: 'Make the fork with two branches more probable. Change its weight from `1` to `3`.',
    done: 'Change the seed to see different trees. Each seed selects a different alternative at each fork.',
    start: `${head(14, 'Chance.')}\nseed 4\nsteps 60\nbackground #2b3640, #0e1418\n${LEAF_PARAMS}\n\n${LEAF_AXIOM}\n\n${PART_RULE}\n\n${chanceRule(1)}\n\n${THREE_LEAVES}\n\n${leafShape(GRADIENT_FILL)}\n`,
    answer: fullTree(14, 'Chance.', '0 ~ bend'),
    check: (code) => new Set(code.match(/^\s*\|\s*[\d.]+\s*:/gm)?.map((w) => Number(w.replace(/[^\d.]/g, '')))).size >= 2,
  },
  {
    id: 'motion',
    title: 'Motion',
    text: [
      'The name `time` is the time in seconds. The play button below the picture runs the time.',
      '`sin(time * 80)` moves between -1 and 1. Angles are in degrees, so one cycle takes 4.5 seconds.',
      'Add a value of this type to an angle. Then the part moves.',
      'Use a counter to give each level a different phase. Then the branches do not all move together.',
    ],
    task: 'Add wind. In the first rule, change `+(0 ~ bend)` to `+((0 ~ bend) + 3 * sin(time * 80 + n * 60))`. Then push the play button.',
    done: 'You know the main ideas of sprig now. The Wild tree example uses all of them. The last two lessons show two shorter ways to write a plant.',
    start: fullTree(15, 'Motion.', '0 ~ bend'),
    answer: fullTree(15, 'Motion.', '(0 ~ bend) + 3 * sin(time * 80 + n * 60)'),
    check: (_code, result) => result.usesTime,
  },
  {
    id: 'repeat',
    title: 'Repeat',
    text: [
      'In lesson 6, a rule with a counter made a stem in parts. A `repeat` block is a shorter way to do the same work.',
      '`repeat(n) { … }` puts the modules between `{` and `}` in the string `n` times. Each time gets different random values. Thus each part of this stem has a different bend.',
      '`repeat(n, i) { … }` also gives a counter to the block. `i` is 0 the first time, then 1, and so on to `n - 1`. You can use `i` in each value in the block.',
      'There is one difference. A rule with a counter adds one part in each growth step. A `repeat` block makes all its parts in one step.',
    ],
    task: 'Make the leaves smaller toward the tip of the stem. Change each `@Leaf(0.4)` to `@Leaf(0.5 - 0.04 * i)`.',
    done: 'The counter can change a width or an angle too, for example `!(0.07 - 0.005 * i)`. A block can be in a block: use a second block for a ring of leaves on each part.',
    start: repeatStem('0.4'),
    answer: repeatStem('0.5 - 0.04 * i'),
    check: (code) => /@Leaf\((?:[^()]|\([^()]*\))*\bi\b/.test(code),
  },
  {
    id: 'parts',
    title: 'Ready parts',
    text: [
      'You do not need to write each rule. The `+ Part` button below the code has ready parts: a stem, a leaf, a ring of leaves, a spiral, a frond, a flower, and a tree.',
      'When you select a part, sprig writes three things into the program:',
      '- the module of the part, at the cursor',
      '- the parameters of the part, with the other `param` lines',
      '- the rule of the part, at the end of the program',
      'The `Stem` rule in this program is a ready part. A part is plain code. You can read its rule and change it.',
      'A module starts where the module before it ends. Thus a flower after a stem is at the tip of the stem.',
    ],
    task: 'Put the cursor at the end of the `axiom` line. Then push `+ Part` and select Flower.',
    done: 'Move the new sliders. Then try the Spiral part between the stem and the flower. Or delete all the code, and select Tree. This is the last lesson.',
    start: PARTS_START,
    answer: insertPart(PARTS_START, 0, partById('flower')!).text,
    check: (code) => /Flower\s*\(/.test(axiomOf(code)) && /^\s*Flower\s*\([^)]*\)\s*->/m.test(code),
  },
]
