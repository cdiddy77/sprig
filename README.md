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
- **Seed.** The seed sets all random values. Use the arrows or **New** to change it. The seed sheet shows nine other seeds. Click a small picture to use its seed.
- **Growth.** The slider below the picture shows each growth step. The play button shows the steps in sequence.
- **Picture.** Drag to move the picture. Use the wheel or two fingers to zoom. Double-click or select **Fit** to see the full plant.
- **Share.** This button copies a link. The link has the full program in it.
- **Menu.** Export a PNG or an SVG file, open or save a program file, and set the delays.

On a phone, the picture stays at the top. Tabs below it show the controls, the seed sheet, or the code.

## Learn from the examples

The **Examples** menu has programs with comments. Two good ones to start with:

- **Wild tree.** Three rules make a tree. Each branch has some parts, and each part bends by a random angle. The comments explain each rule.
- **Bromeliad flower spike.** One color parameter makes each palette, so the color controls change the full plant.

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
param lean  = 58 in 20..85 "Spike angle"   // a slider with a range and a label
param buds  = 7 in 3..12 step 1            // a slider for whole numbers
param pink  = #f07a72                      // a color control
param open  = true                         // a switch
const half  = lean / 2                     // a value with no control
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

```
axiom: A(5)

A(n) : n > 0 -> F(1 ~ 0.1) [ +(30) B ] A(n - 1)
A(n) : n == 0 -> F(0.3)

B ->
  | 3: F [ -(20 ~ 5) F ]
  | 1: F
```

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
shape Scale(len) = petal(length: len, width: len * 0.5, tip: 1, widest: 0.4)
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

Version 0.1 does not have these parts: leaves with veins, vein networks, context-sensitive rules, and smooth growth animation. `PLAN.md` gives the sequence for them.

## Project layout

```
src/core/      the language and the generation. Pure TypeScript, no browser code.
  lang/        the parser and the syntax tree
  eval.ts      expressions and random functions
  resolve.ts   parameters, palettes, settings, and checks
  derive.ts    the rewriting of the module string
  turtle.ts    the 3D turtle and the shapes
  order.ts     the paint order of the parts
  run.ts       the full pipeline
src/render/    the canvas renderer and the SVG renderer
src/worker/    the Web Worker that runs the core
src/app/       the editor, the panel, the picture, and the seed sheet
examples/      example programs
tests/         tests for the core
```

## Sources

- P. Prusinkiewicz and A. Lindenmayer, *The Algorithmic Beauty of Plants*, Springer, 1990. Free at <https://algorithmicbotany.org/papers/#abop>.
- G. W. Flake, *The Computational Beauty of Nature*, MIT Press, 1998.

## Licence

MIT. See `LICENSE`.
