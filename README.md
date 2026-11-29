# sprig

sprig is a small language and a live editor for organic, plant-like pictures.

You write a short program. The program describes how a plant grows. sprig draws the plant at once, and it draws again when you change the code or move a slider.

**Try it: <https://cdiddy77.github.io/sprig/>**

![The sprig app with the bromeliad example](docs/app.png)

This is version 0.1. The language can change. `PLAN.md` has the design and the next steps. `BRIEF.md` has the goal.

## Start

You need Node 22 or later.

```sh
npm install
npm run dev      # start the app, then open the address that the command shows
npm test         # run the tests
npm run build    # make the static site in dist/
```

A push to the `main` branch tests the project, builds it, and puts it on GitHub Pages. See `.github/workflows/pages.yml`.

The dev server accepts requests through `tailscale serve`. Thus you can open it on a phone in the same tailnet: `tailscale serve --bg --https=5199 5199`.

## Use the app

- **Code.** Edit the program. The picture updates a short time after you stop.
- **Errors.** An error shows in the code and above the picture. The last good picture stays on the screen, dimmed.
- **Sliders.** Each `param` line in the code makes a control. When you move a control, it writes the new value into the code. One slider drag is one undo step.
- **Creations.** A creation is a program that you made or changed. The app keeps all your creations in the storage of your browser. See *Creations*.
- **Undo and redo.** The two arrow buttons at the top take back the last change to the program, or do it again. The keys are Cmd+Z and Shift+Cmd+Z on a Mac, and Ctrl+Z and Ctrl+Y on other computers. The keys work in all parts of the app, not only in the code. The app keeps a minimum of 100 steps. One step is one action: one slider drag, one new seed, one **Format**, one ready part, or some text from the keyboard. Each program has its own history: when you open a different program, the history starts again.
- **Format.** The **Format** button below the code writes the program in the standard layout. See *The standard layout*.
- **Wrap.** The **Wrap** button shows a long line on more than one line. With wrap off, the code scrolls sideways.
- **Divider.** Drag the line between the code and the picture to change the width of the code. A double-click gives the default width again. The width stays after a reload.
- **Parts.** The **+ Part** button below the code puts a ready part in the program, for example a stem, a flower, or a full tree. See *Ready parts*.
- **Seed.** The seed sets all random values. Use the arrows or **New** to change it. The seed sheet shows nine other seeds. Click a small picture to use its seed.
- **Growth.** The play button below the picture shows the plant as it grows. Drag the slider to see a moment of the growth. The loop button repeats the growth. The speed menu changes the speed.
- **Picture.** Drag to move the picture. Use the wheel or two fingers to zoom. Double-click or select **Fit** to see the full plant.
- **Share.** This button copies a link. The link has the full program in it.
- **Menu.** Export a PNG file, an SVG file, a video, or a ZIP file of PNG frames. Open or save a program file. Set the delays.

On a phone, the picture stays at the top. Tabs below it show the controls, the seed sheet, or the code. The arrow button at the end of the tabs makes the picture small, so the code gets more room. Push it again to make the picture large. On a phone, **Format** and **Wrap** are in the menu, and wrap is on at the start. A phone has no divider, because the tabs select the code or the picture. The undo and redo buttons are in the line of the tabs.

## Motion

A picture can move in two ways.

**Growth.** The growth slider gives a growth time in steps. The time can be a fraction. At 3.5, the parts from step 4 are at half of their size. sprig makes the change between two steps smooth:

- A new segment or shape grows from nothing to its full size.
- When a rule replaces `F` with `F F`, the two new segments start with the length of the old segment.
- When a rule replaces a turn, a width, or a shape with one of the same kind, the value changes smoothly. The symbols are `+ - & ^ \ / !` and `@Name`.

**Time.** The name `time` is the time in seconds. Use it in a value to make a part move. For example, `+(4 * sin(time * 80))` turns a branch left and right. When a program uses `time`, the play button runs the time, and the picture moves after the growth is complete. The *Wild tree* and *Bromeliad flower spike* examples use `time`.

A frame depends only on the program, the parameters, the seed, the growth time, and `time`. Thus the same moment always gives the same picture.

**Export.** *Export video* makes a video file of the growth and the motion, at 30 frames for each second. The format is WebM. If the browser cannot make WebM, the format is MP4. *Export PNG frames* makes a ZIP file with one PNG file for each frame.

- The video export makes each frame in full, but it runs at the speed of the video. A video of 7 seconds takes 7 seconds or more.
- The ZIP file of frames can be large. For example, 186 frames of the bromeliad use 172 MB. The browser holds the full file in memory.

## Learn the language

**Lessons.** Select **Learn** in the top bar. There are 17 lessons. Each lesson has a small program, a short text, and one task. You change the code, and the app tells you when the task is done.

![A lesson in the sprig app](docs/lesson.png)

| Lessons | Subject |
|---|---|
| 1 to 3 | The turtle, values on a symbol, and branches. |
| 4 to 6 | Rules, buds, and a rule with a counter. |
| 7 and 8 | Parameters with sliders, and random values in a range. |
| 9 to 11 | A tree: branches in parts, forks, turns in space, and smaller branches at each level. |
| 12 to 15 | Leaves, color, rules with alternatives, and motion. |
| 16 and 17 | Two shorter ways to write a plant: a `repeat` block, and the ready parts. |

- **Start again** puts the start program of the lesson in the editor.
- **Show the answer** puts a program that does the task in the editor.
- The app remembers the lessons that you completed, and the lesson that is open.
- Before the first lesson, the app saves your program as a creation. Find it with the **Creations** button. The app does not keep the code of a lesson.
- On a phone, the picture, the lesson, and the code each get approximately one third of the screen. The arrow at the left of the lesson name shows only the task, so the code gets more room.

**Help for a symbol.** Put the cursor on a symbol in the code. The line below the editor shows its meaning. On a computer, you can also hold the pointer on a symbol. The help knows the place of a symbol: `+` is a turn in a rule, and it is an addition in a value.

**All symbols.** Select **?** below the editor, or *Symbols and functions* in the menu. This list has each turtle symbol, statement, operator, and function.

## Ready parts

You do not need to write each rule. Select **+ Part** below the editor, or *Ready parts* in the menu.

![The list of ready parts](docs/parts.png)

| Part | What it makes |
|---|---|
| Stem | A stem in parts. Each part bends by a random angle in a range that a slider sets. |
| Leaf | One leaf shape. |
| Whorl | A ring of leaves around one point of the stem. |
| Spiral | A stem with leaves in a spiral. |
| Frond | A fern leaf: a curved stem with pairs of narrow leaves. |
| Flower | A flower with two rings of petals. |
| Tree | A stem that divides again and again, with leaves at its tips. |

When you select a part, sprig writes three things into the program:

1. The module of the part, for example `Stem(2, 0.06)`. It goes at the cursor. If the cursor is not in the axiom or on the right side of a rule, it goes at the end of the axiom.
2. The parameters of the part, with the other `param` lines. The Controls panel shows their sliders at once.
3. The rule of the part, with comments, at the end of the program.

- A part is plain code. Read its rule, and change it.
- sprig does not add a rule or a parameter that the program already has. Thus you can use a part many times.
- A module starts where the module before it ends. Thus `Stem(2, 0.06) Flower(8, 0.5)` puts a flower at the tip of a stem.
- One undo step removes a part.
- In an empty program, the Tree part makes a full tree with eight sliders.

## Learn from the examples

The **Examples** menu has programs with comments. Three good ones to start with:

- **Flowers from parts.** The ready parts made each rule of this program: a spiral of leaves, a stem, and a flower. A `repeat` block in the axiom makes the stalks.

- **Wild tree.** Three rules make a tree. Each branch has some parts, and each part bends by a random angle. The comments explain each rule. The **Wind** control makes the branches move.
- **Bromeliad flower spike.** One color parameter makes each palette, so the color controls change the full plant. The **Sway** control makes the spike move.

## The language

A program has statements. Each statement starts on a new line. A comment starts with `//` at the start of a line or after a space.

```
sprig 0.1
// A small plant.

seed 3
steps 5
param spread = 25 in 5..45 "Branch angle"
angle spread

axiom: C(#a9d68f) X
X -> F[+X]F[-X]+X
F -> FF
```

### Settings

| Statement | Meaning | Default |
|---|---|---|
| `sprig 0.1` | The language version of the program. | |
| `seed 7` | The seed for all random values. It must be a whole number. | 1 |
| `steps 40` | The maximum number of growth steps. The growth also stops when no rule applies. | 5 |
| `angle 25` | The angle for a turn symbol that has no value. | 25 |
| `tropism (0, -1, 0) strength 0.05` | After each `F`, the turtle turns toward this direction. | none |
| `background #1b2a1f` | The background color. Two colors, with a comma between them, make a soft gradient from the center. | dark green |
| `look shading 0.8` | The amount of soft shading, from 0 to 1. | 0.6 |
| `look outline 1` | The width of a dark outline, from 0 to 1. | 0 |

### Values with names

```
// A slider with a range and a label.
param lean = 58 in 20..85 "Spike angle"
// A slider for whole numbers.
param buds = 7 in 3..12 step 1
// A color control, and a switch.
param pink = #f07a72
param open = true
// A value with no control.
const half = lean / 2
palette violet = #ffe6f4, #a584fa @0.5, #3a2ad0
```

- A name starts with a lowercase letter.
- A palette is a gradient. `violet(0.3)` gives the color at 30%. `@0.5` puts a color at a position.
- sprig mixes colors in OKLCH. This keeps a gradient clean between two colors.

### Modules and rules

The **axiom** is the start string. A **rule** (a production) replaces a module with new modules. In each step, sprig applies the rules to all modules at the same time.

- A module name is one capital letter, then lowercase letters, digits, or `_`. Thus `FF` is two modules, as in *The Algorithmic Beauty of Plants* (ABOP). `Bud` is one module.
- A module can have values: `F(1.5)`, `Side(t, 2)`.
- A rule can have a condition after `:`.
- A rule can have alternatives. Each alternative starts with `|`, a weight, and `:`. sprig selects one alternative with the seed.
- A rule continues on the next line, until a line starts a new statement.
- A rule can also replace `f`, a shape, or one of the symbols `+ - & ^ \ / !`. For example, `!(w) -> !(w * 1.2)` makes each stem thicker in each step.

```
axiom: A(5)

A(n) : n > 0 -> F(1 ~ 0.1) [ +(30) B ] A(n - 1)
A(n) : n == 0 -> F(0.3)

B ->
  | 3: F [ -(20 ~ 5) F ]
  | 1: F
```

### Repeat blocks

`repeat(n) { … }` puts the modules between `{` and `}` in the string `n` times. You can use it in the axiom and on the right side of a rule. It replaces a rule with a counter for many plant parts.

```
param parts = 5 in 1..12 step 1
param bend = 12 in 0..45

// A stem in parts. Each part bends by a random angle from
// -bend to +bend.
Stem(l, w) -> repeat(parts) {
  !(w)
  F(l / parts)
  +(0 ~ bend)
  &(0 ~ bend)
}

// A ring of n leaves.
Whorl(n, s) -> repeat(n) { [ &(55) @Leaf(s) ] /(360 / n) }

// A spiral of n leaves. i counts the leaves: 0, 1, 2, …
Spiral(n, l, s) -> repeat(n, i) {
  F(l / n)
  /(golden)
  [ &(55) @Leaf(s * (1 - 0.6 * i / n)) ]
}
```

- Each time gets different random values. When `n` changes, the first parts keep their values.
- `repeat(n, i) { … }` gives a counter to the block. `i` is 0 the first time, and `n - 1` the last time.
- A block can be in a block, and it can continue on more than one line.
- `n` can be a value with a fraction. `repeat(2.7)` makes 2 copies. A value below 1 makes none.
- A block makes all its modules in one growth step. A rule with a counter adds one part in each step, so use that type of rule when you want to see the parts grow one after the other.
- In a block, `{` and `}` are also the polygon symbols. sprig matches each `}` with the last `{` that is open.

### Creations

A creation is a program that you made or changed. A creation has no name. You know it from its small picture and from the time of its last use.

- **New** starts a new creation. It puts a small tree in the editor.
- **Creations** shows all your creations, with the last one first. Select a picture to open that creation.
- The app saves the open creation each 5 minutes, and when you open a different program. It also saves when you open the list and when you close the page.
- An example, a lesson, or the new tree is not a creation until you change it.
- To remove a creation, push the ✕ on its picture, then push **Remove?**. You cannot undo this.
- On a phone, **New creation** and **My creations** are in the menu.

The creations are in the storage of your browser, on your computer only. They are not on a server. If you clear the data of the site, the browser removes them. To keep a creation in a different place, use **Save as a file** or **Share**.

## The standard layout

The **Format** button, or Shift+Alt+F in the editor, writes the program in the standard layout. All examples, lessons, and ready parts use this layout.

- A line has a maximum of 60 characters.
- A rule that fits on one line stays on one line.
- A rule that is too long has one module on each line, with an indent.
- The modules in a branch `[ ]`, a polygon `{ }`, or a `repeat` block get one more indent. Thus the indent shows the scope.
- A branch or a block that fits on one line stays on one line.
- Modules with no space between them stay together. Thus `F[+F]F[-F]F` stays as it is. Use this to keep modules on one line.
- A rule with alternatives has one alternative on each line.
- A long expression continues on the next line, but only between parentheses.
- A long comment continues on the next line.

```
Branch(n, k, l, w) : k == 0 && n > 0 ->
  /(rand(0, 360))
  [ &(fork ~ 8) Branch(n - 1, parts, l * shorter, w) ]
  [
    /(180)
    ^(fork ~ 8)
    Branch(n - 1, parts, l * shorter, w * thinner)
  ]
```

- The formatter changes only white space, parentheses that are not necessary, and the line breaks of comments. It does not change the picture: the random values stay the same.
- One undo step puts the old layout back.
- A statement with an error stays as it is. A statement with a comment in an expression also stays as it is.
- The formatter cannot divide some lines, for example a `param` line with a long label. Then a message gives the number of long lines.

### Turtle symbols

A turtle reads the final string and draws the picture. The turtle moves in 3D. The picture is a view from the front. The symbols are the same as in ABOP.

| Symbol | Action |
|---|---|
| `F(l)` | Move forward by `l` and draw a segment. The default is 1. |
| `f(l)` | Move forward and do not draw. |
| `+(a)` `-(a)` | Turn left or right. |
| `&(a)` `^(a)` | Pitch down or up. |
| `\(a)` `/(a)` | Roll left or right. |
| `\|` | Turn around. |
| `$` | Roll until the left side of the turtle is level. |
| `[` `]` | Start a branch, and go back to the start of the branch. |
| `!(w)` | Set the stem width. With no value, the width becomes 75% of the last width. |
| `C(color)` | Set the color. |
| `{` `.` `}` | Start a filled polygon, add a point, and close the polygon. |
| `@Name(values)` | Put a shape here. |
| `%` | Ignore the remainder of the branch. |

- Angles are in degrees.
- A stem with a width of 0 is a hairline. This is the default.
- When the width changes between two segments of one branch, the segment between them tapers.
- A module `C` with number values is a plain module. Thus an ABOP program with a module `C` works.
- All other modules draw nothing.

### Shapes

A shape is a flat outline with a fill. The turtle puts it at its position, along its direction.

```
shape Scale(len) = petal(length: len, width: len * 0.5,
    tip: 1, widest: 0.4)
  fill vary(violet(u), 0.03, 0.01, 8)

shape Seed = ellipse(length: 0.4, width: 0.3)
  fill #e39a1c
  stroke #5b3a1e width 0.01
```

| Outline | Values |
|---|---|
| `petal(length, width, tip, widest)` | `tip`: 1 is a sharp point, 0 is a round end. `widest`: the position of the widest part, from 0 to 1. |
| `ellipse(length, width)` | |

In `fill`, the name `u` is the position along the shape: 0 at the base and 1 at the tip.

### Expressions

- Numbers, colors (`#e2706b`), `true`, and `false`.
- Operators, from the strongest to the weakest: `^` (power), `-x` and `!x`, `* / %`, `+ -`, `~`, the comparisons `== != < <= > >=`, `&&`, `||`.
- Math: `sin cos tan asin acos atan atan2 sqrt abs floor ceil round exp log pow min max clamp`. Angles are in degrees.
- `mix(a, b, t)` mixes two numbers or two colors. `smooth(lo, hi, x)` gives a soft step from 0 to 1. `if(test, a, b)` selects a value.
- Constants: `pi`, and `golden` (the golden angle, 137.5 degrees).
- `time` is the time of the frame, in seconds. See *Motion*. You cannot use `time`, `pi`, or `golden` as the name of a parameter or a value.

### Randomness

| Form | Value |
|---|---|
| `a ~ b` | A value from `a - b` to `a + b`. |
| `rand()` | A value from 0 to 1. |
| `rand(a, b)` | A value from `a` to `b`. |
| `gauss(mean, spread)` | A value near the mean, with a normal distribution. |
| `pick(x, y, z)` | One of the values. |
| `vary(color, dl, dc, dh)` | The color with a small random change of lightness, chroma, and hue. |

The same program, parameters, and seed always give the same picture in one browser engine.

Each random value comes from a hash of the seed, the identity of the module, and the place in the code. A module gets its identity from its parent, not from parameter values. Thus when you change one parameter, the other random values stay the same. For example, a change of a branch angle does not change the size of each bud.

### Colors

- `oklch(l, c, h)`, `rgb(r, g, b)` with values from 0 to 255, and `hsl(h, s, l)` with `s` and `l` from 0 to 1.
- `lighten(c, x)`, `darken(c, x)`, `hue(c, degrees)`, `alpha(c, a)`.

## Limits

- A program is data. sprig interprets it and does not run it as JavaScript. Thus a link from another person is safe to open.
- A plant can have 500,000 modules. A run can take 2.5 seconds. After that, sprig stops the run and shows a message.
- Different browser engines can give very small differences in a picture, because their math functions are not identical.

Version 0.1 does not have these parts: leaves with veins, vein networks, and context-sensitive rules. `PLAN.md` gives the sequence for them.

## Project layout

```
src/core/      the language and the generation. Pure TypeScript, no browser code.
  lang/        the parser, the syntax tree, and the formatter
  eval.ts      expressions and random functions
  resolve.ts   parameters, palettes, settings, and checks
  derive.ts    the rewriting of the module string
  turtle.ts    the 3D turtle and the shapes
  order.ts     the paint order of the parts
  run.ts       the full pipeline
src/render/    the canvas renderer and the SVG renderer
src/worker/    the Web Worker that runs the core
src/learn/     the lessons, the help texts, and the ready parts. No browser code.
src/app/       the editor, the panel, the picture, the timeline, the seed sheet, the exports, the lesson panel, the list of parts, and the creations
examples/      example programs
tests/         tests for the core, the formatter, the lessons, the help, and the ready parts
```

## Sources

- P. Prusinkiewicz and A. Lindenmayer, *The Algorithmic Beauty of Plants*, Springer, 1990. Free at <https://algorithmicbotany.org/papers/#abop>.
- G. W. Flake, *The Computational Beauty of Nature*, MIT Press, 1998.

## Licence

MIT. See `LICENSE`.
