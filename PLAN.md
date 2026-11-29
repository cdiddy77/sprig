# sprig: plan

Status: agreed. The owner agreed to this plan on 2026-11-28, with two changes (see section 6). Version 1 is built (see section 5.4).
Date: 2026-11-28. Read with `BRIEF.md`.

## 1. Summary

- sprig is a browser app. It has a text editor, a live picture, and a parameter panel.
- The language is a small new language. Its rule part copies the L-system notation of *The Algorithmic Beauty of Plants* (ABOP). Its other parts declare parameters, palettes, shapes, and leaves.
- The core makes the picture in four stages: parse, derive, interpret, render. The core is pure TypeScript. It runs in a Web Worker, so the editor does not freeze.
- Randomness comes from a hash of the seed and the *position of an element in the plant*. It does not come from one shared random stream. Thus a change to one parameter does not shuffle the full picture.
- A slider writes its value into the code at once. The code is the one source of truth.
- A frame of an animation is a pure function of the program, the parameters, the seed, and the time.
- Version 1 targets photo 01 (the bromeliad). Smooth growth animation, leaves, venation, and leaf patterns come in the next milestones.
- The project is public and open source (MIT licence). Other people can use the app and open shared links.

## 2. What the photos need

I studied each photo. Each photo needs a different method. The table gives the main structure and the method that fits.

| Photo | What I see | Main method | Other methods |
|---|---|---|---|
| 01 Bromeliad | A main axis with about 10 side spikes. The spikes get shorter toward the apex. Each spike carries buds in a tight spiral, like a pine cone. Each bud has a color gradient: violet base, white band, violet tip. Long, pointed red bracts sit at the base of the lower spikes. The stems are coral pink and taper. | Parametric, stochastic L-system. Phyllotaxis with a divergence angle of about 137.5°. | Shape instances with a gradient fill. Depth sort for overlap. A small tropism, so the axis bends. |
| 02 Alocasia 'Polly' | An arrow-shaped (sagittate) blade with two back lobes. A thick midrib splits at the petiole point into two basal ribs. About 6 primary veins on each side are almost straight. Each primary vein ends at a peak of the wavy margin. A pale vein follows the margin. All veins are white with a soft pale halo. The blade between veins bulges ("quilted"). | Parametric leaf outline plus explicit primary veins in leaf coordinates. | Margin bumps placed at the vein ends. Shading from the distance to the nearest vein. |
| 03 Anthurium | A heart-shaped (cordate) blade. About 9 primary veins start at one point and curve toward the tip. A pale vein follows the margin. A fine, faint net of small veins fills the spaces. The surface is matte ("velvet"). | Explicit curved primaries, then closed venation (space colonization) for the fine net. | Low-contrast color. |
| 03 *Calathea lancifolia* (around the Anthurium) | Long lance-shaped leaves with a wavy margin. Large and small dark ovals alternate along the midrib. | Leaf outline plus a fill pattern in leaf coordinates. | A pattern function of the position along the midrib. Reaction-diffusion is possible but not necessary. |
| 04 Fittonia | Oval leaves. Pinnate secondary veins. A dense pink net of small veins with almost equal width. Many leaves overlap. Young leaves have yellow-green veins. | Closed venation (Runions et al. 2005). | An L-system or a scatter rule that places many leaf instances. Color variation per leaf. |

### 2.1 Notes on each method

**Parametric L-systems (ABOP chapter 1).** A module carries numbers, for example `F(len)` or `Apex(age)`. A production has a condition and arithmetic on the parameters. This gives controlled change along an axis, for example spikes that get shorter toward the apex.

**Stochastic L-systems (ABOP 1.7).** A module can have more than one successor. Each successor has a weight. With a seed, the choices are repeatable. Use this for small changes in structure, for example a missing bud.

**Context-sensitive L-systems (ABOP 1.8).** A rule can look at the modules next to a module. This lets a signal move along the plant, for example a flowering signal that goes up the axis. This is not necessary for the four photos. I put it in a later milestone.

**Inflorescences and phyllotaxis (ABOP chapters 3 and 4).** ABOP describes racemes, panicles, and the size gradients along them. Chapter 4 uses Vogel's formula and the angle of 137.5° for spiral packing. Both fit photo 01.

**The turtle.** ABOP uses a 3D turtle with these symbols: `F f + - & ^ \ / | [ ] ! { . }`. A spiral of buds needs a roll (`/`) around the axis. Thus I propose a 3D turtle with a 2D orthographic picture. The renderer sorts the shapes by depth.

**Tropism (ABOP 2.2).** The turtle bends a small amount toward a vector after each step. This adds a natural droop for a very low cost.

**Leaf outline models.** I propose three levels:

1. Named outlines with parameters: `ovate`, `lanceolate`, `cordate`, `sagittate`. Each outline is a half-width function along the midrib, mirrored. Parameters set the length, width, tip, base, and lobes.
2. Margin features: waves, scallops, and teeth. The tool can put the features at the ends of the primary veins. Runions, Tsiantis, and Prusinkiewicz (2017) show that the margin pattern and the vein ends are related. Photo 02 shows this: each margin peak is at a vein end.
3. Later: a user outline from a turtle polygon (`{ . }`), as in ABOP chapter 5.

**Leaf coordinates and fields.** Each leaf has its own coordinates. `u` goes from 0 at the base to 1 at the tip. `v` goes from −1 at the left margin to +1 at the right margin. The tool also computes fields: `dvein` (the distance to the nearest vein) and `dmargin` (the distance to the margin). The fill color is an expression of these values. This one idea covers the vein halos (02), the quilted shading (02), the velvet look (03), and the Calathea ovals (03).

**Explicit primary veins.** The large veins in photos 02 and 03 are regular. Space colonization makes them too irregular. Thus the user declares them: `pinnate(count, angle, bend)` or `palmate(count, spread, bend)`. The veins are curves in leaf coordinates.

**Space colonization for venation (Runions et al. 2005).** This method fills the space between the primary veins. The steps are:

1. Put attraction points ("auxin sources") in the blade. Keep a minimum distance from other points and from the veins (Poisson-disk sampling).
2. For each point, find the vein nodes that it pulls. *Open* venation uses the nearest node only, which makes a tree. *Closed* venation uses all nodes in the relative neighborhood of the point, which makes loops.
3. Move each pulled node one step toward the mean direction of its points. Add a new node there.
4. Remove the points that a vein reaches (the "kill distance").
5. Repeat. If necessary, grow the leaf outline and add new points at each step.
6. Set the vein widths from the branch structure with the pipe model (Murray's law: `w^n = Σ wᵢ^n`).

Use a spatial grid or a k-d tree for the distance queries. The tree version of the method (Runions et al. 2007) also models trees, but sprig does not need it now.

**Color.** Interpolate all colors in OKLCH. OKLCH gives even gradients without grey or muddy middles. A violet-to-white-to-violet bud gradient is a good test.

### 2.2 Other methods, with fit

| Method | Fit | Decision |
|---|---|---|
| Iterated function systems (IFS), for example the Barnsley fern | No photo needs it. It is in Flake's book, and it is easy to add. | Later milestone, as an `ifs` block. |
| Voronoi cells of random points | A fast way to make a net of small veins. It is less organic than closed venation. | Keep as a fast preview mode for the fine net. |
| Reaction-diffusion (Turing patterns) | Possible for spots and stripes (Calathea). A pattern function is simpler. | Later, if pattern functions are not sufficient. |
| Differential growth | Makes ruffled margins. | Later. A noise on the margin is sufficient for photo 02. |
| Gielis superformula | Makes simple outlines, but with little control of the leaf base and tip. | Do not use. |
| Gradient noise (simplex) | Small natural changes in color and margin. | Use in fields, with the seed. |
| Diffusion-limited aggregation | Branching, but too chaotic for leaves. | Do not use. |

## 3. Existing tools: what to copy

| Tool | Idea to copy |
|---|---|
| **vlab, cpfg, lpfg** (algorithmicbotany.org) | The reference implementations of ABOP. vlab has "panels" with sliders that change named values in the L-system file. This is the model for the sprig parameter panel. |
| **L-Py** (OpenAlea, Boudon et al. 2012) | Modules with long names and parameters, for example `Apex(age)`. Stochastic weights. "Homomorphism" rules that keep growth rules apart from drawing rules. An animation of the steps. |
| **anvaka/lsystem** | A browser editor that draws while you type. It draws a part of the steps per frame, so deep systems do not freeze the page. |
| **Amphiluke/l-systems** | Links that share a program. Saved collections. |
| **Jason Webb, 2D space colonization experiments** | A JavaScript venation reference. It has the main parameters (attraction distance, kill distance, segment length), bounds from SVG shapes, and debug views of the attraction points. |
| **Shadertoy** | Compile on edit. Inline error marks. The last good picture stays on the screen while the code has an error. |
| **Strudel, Hydra** | Live coding in the browser. The full program is in the URL. |
| **Processing Tweak Mode, Bret Victor's "Inventing on Principle"** | Drag a number in the code to change it, and see the picture change at once. |
| **Observable** | Controls that come from declarations. |
| **SpeedTree, Xfrog, the Houdini L-system node** | Production tools. Copy the per-level sliders and the "reroll this part" seed control. |

## 4. Design

### 4.1 The language

The language has two parts:

1. **Rules.** The rule syntax copies ABOP, so the examples in the book copy across with small changes.
2. **Declarations.** These declare parameters, palettes, shapes, leaves, and view settings.

Comments start with `//`. (The `#` character starts a hex color.)

#### Top-level statements

```
seed 7                                   // the default seed; the panel can change it
steps 40                                 // the maximum number of derivation steps
angle 25                                 // the default angle for + - & ^ \ /
tropism (0, -1, 0) strength 0.04
background #0f1a14

param lean   = 58    in 20..85   "Spike angle"     // makes a slider
param buds   = 7     in 3..12 step 1               // an integer slider
param pink   = #f07a72                             // makes a color picker
const k      = lean / 90                           // a value, no control

palette bract = #4b2bd1, #a77df0 @0.5, #f6f0ff @0.72, #6d43e6

axiom: Main(9)
```

The derivation stops when no production applies, or at the `steps` limit. Thus a bounded recursion like `Main(n - 1)` does not need an exact step count.

#### Modules and names

- A module name is one capital letter, then zero or more lowercase letters, digits, or underscores. Examples: `F`, `A`, `Bud`, `Spike2`.
- Thus `FF+[+F]` reads as `F F + [ + F ]`, as in ABOP. `BudBud` reads as `Bud Bud`.
- Variables and parameters start with a lowercase letter. They occur only in expressions.

#### Turtle symbols (as in ABOP)

| Symbol | Action |
|---|---|
| `F(l)` / `f(l)` | Move forward by `l` and draw / do not draw |
| `+(a)` `-(a)` | Turn left / right (yaw) |
| `&(a)` `^(a)` | Pitch down / up |
| `\(a)` `/(a)` | Roll left / right |
| `\|` | Turn 180° |
| `$` | Roll until the turtle is horizontal |
| `[` `]` | Push / pop the turtle state |
| `!(w)` | Set the line width |
| `C(c)` | Set the color. `c` is a color expression. |
| `{` `.` `}` | Start a polygon / add a vertex / end the polygon |
| `@Name(args)` | Put an instance of a shape or a leaf here |
| `%` | Cut the rest of the branch |

ABOP uses `~` to place a surface. sprig uses `@`, because `~` is the variation operator in expressions (see 4.1.4).

#### Productions

```
// Deterministic, with a condition:
Main(n) : n > 0  -> F(1.1) /(137.5) [ &(lean) Spike(buds, 0) ] Main(n - 1)
Main(n) : n == 0 -> Spike(buds, 0)

// Stochastic: a weight before each successor.
Spike(k, i) : i < k ->
  | 9: F(0.25) /(phi) [ &(40 ~ 8) @Bud(0.55 - 0.03 * i) ] Spike(k, i + 1)
  | 1: F(0.25) /(phi) Spike(k, i + 1)          // sometimes a bud is missing
```

Later: context (`A < B > C -> ...`) and homomorphism rules (drawing only).

#### Randomness and the seed

These are the random tools in expressions:

| Form | Value |
|---|---|
| `a ~ b` | A uniform value from `a − b` to `a + b` |
| `rand()` / `rand(a, b)` | A uniform value in [0, 1) / [a, b) |
| `gauss(m, s)` | A normal value, clamped to ±3 `s` |
| `pick(x, y, z)` | One of the values |
| `noise(x, y)` | Seeded simplex noise (smooth, not per call) |

**How a random value is made.** The tool does not use one shared random stream. With one stream, a change to the first rule shifts every later value, and the full picture changes. Instead, sprig computes each value from a hash:

```
value = hash(seed, module_id, site_id, k)
```

- `module_id` comes from the module's ancestry: the parent's id, the production, and the position in the successor. Thus a module has the same id in each run.
- `site_id` identifies the random call in the rule: the rule name plus the index of the call in that rule.
- `k` counts calls at one site, for example in a loop.
- The choice between stochastic successors uses the same hash, with a fixed `site_id`.

Results:

- The same program, parameters, and seed always give the same picture.
- A change to a branch angle does not change the bud jitter.
- A change to one rule changes only the parts that the rule makes.
- Later, the user can click a branch and give it a new local seed ("reroll this part").

Use a fast integer hash (for example a SplitMix or PCG step). Do not use `Math.random`.

**Limit of determinism.** The JavaScript standard does not require exact results from `Math.sin` and `Math.cos`. Different browser engines can give slightly different values. Version 1 guarantees the same picture in the same browser engine. If you need the same picture in every browser, add our own `sin` and `cos` (a port of fdlibm). See question 9.

#### Color

- Literals: `#e2706b`, `oklch(0.7 0.12 20)`, `hsl(350 70% 65%)`.
- Functions: `mix(a, b, t)`, `lighten(c, x)`, `darken(c, x)`, `hue(c, deg)`, `vary(c, dl, dc, dh)` (random, with the seed).
- A palette is a gradient function: `bract(0.6)` gives the color at 60%.
- Interpolation is in OKLCH.
- The turtle carries a color. `C(stem(t))` sets it.

#### Look

The default look is natural: gradients, soft shading, and halos. Each part of the look is a numeric setting from 0 to 1. A setting takes an expression, so a `param` can control it.

```
param soft = 0.8 in 0..1 "Softness"
look shading soft        // round shading on stems and shapes
look halo 0.6            // the soft pale band around a vein (leaves, M3)
look outline 0           // a crisp line around each shape
look grain 0.1           // fine noise in the color (M5)
```

With all settings at 0 and `outline` at 1, the picture is flat and graphic. This is also the best mode for a pen plotter.

#### Time

One built-in value is available in expressions (from M2):

- `time`: the time of the frame, in seconds.

The plan also had `age`: the time since the birth of the module, in derivation steps. M2 does not have it. See 5.6.

#### Shapes

A shape is a small organ with an outline and a fill. `u` and `v` are the shape's own coordinates.

```
shape Bud(len) = petal(length: len, width: len * 0.45, tip: 0.85)
    fill bract(u)

shape Floral = petal(length: 1.4, width: 0.25, tip: 1)
    fill mix(#d2405a, #f38a7d, u)
```

In version 1, a fill is a gradient along `u` only. This is fast in Canvas 2D.

#### Leaves (M3 and later)

A leaf is a large shape with veins and fields:

```
// Photo 02, Alocasia 'Polly'
leaf Polly {
  outline  sagittate(length: 1, width: 0.42, lobes: 0.3, sinus: 0.25)
  margin   scallop(depth: 0.03, at: primaries)       // a peak at each vein end
  veins    midrib
         + pinnate(count: 6, angle: 52 ~ 4, bend: 0.15)
         + marginal(inset: 0.012)
  ink      #e4ecdf width 0.014 taper 0.5 halo 0.008 #9fb2a3
  fill     mix(#1b2621, #3a4b40, smooth(0, 0.06, dvein)) + 0.04 * noise(u * 10, v * 10)
}

// Photo 04, Fittonia
leaf Nerve {
  outline  ovate(length: 1, width: 0.6, tip: 0.25)
  veins    midrib
         + pinnate(count: 7, angle: 60 ~ 5, bend: 0.3)
         + colonize(mode: closed, sources: 2500, step: 0.006, kill: 0.006)
  ink      #f29bb4 width 0.007
  fill     mix(#16261c, #2f4a33, smooth(0, 0.04, dvein))
}

// Photo 03, Anthurium
leaf Velvet {
  outline  cordate(length: 1, width: 0.85, sinus: 0.12)
  veins    palmate(count: 9, spread: 150, bend: 0.6)
         + marginal(inset: 0.02)
         + colonize(mode: closed, sources: 1500, step: 0.008)
  ink      #c9dcc0 width 0.008 by order    // thinner for each vein order
  fill     #253a2e
}
```

The fields `u`, `v`, `dvein`, `dmargin`, and `order` are available in `fill` and `ink`.

### 4.2 The pipeline

```
source text
  → parse        (tokens → syntax tree, errors with line and column)
  → resolve      (parameters + panel values + seed)
  → derive       (string rewriting → a list of modules)
  → interpret    (3D turtle → a scene: strokes, polygons, instances)
  → organs       (outlines, veins, colonization, fields; cached for each leaf and its inputs)
  → render       (Canvas 2D on the screen; SVG and PNG export)
```

- Each stage keeps a cache, keyed by a hash of its inputs. A change to a color only runs the render stage again. A change to an angle runs interpret and render again.
- The core stages (parse to organs) are pure TypeScript with no DOM. They run in a Web Worker and in Node for tests. A command-line renderer is possible later.
- The worker counts each request. The app ignores old results. A new edit stops the old job.
- A limit on module count (for example 500,000) stops an exploding derivation. The app shows a clear message.

### 4.3 The editor and live preview

- The editor is CodeMirror 6. It has syntax colors, inline error marks, completion for turtle symbols, and help on hover.
- The app runs the program a short time after the last key press. This delay is a setting (default 120 ms).
- If the program has an error, the last good picture stays on the screen at lower opacity. The error shows in the editor at the correct place.
- A status bar shows the module count, the segment count, and the time for each stage.
- The viewport fits the picture automatically. The user can pan and zoom.
- Debug layers: the turtle path, the attraction points, the vein order, the leaf coordinates.
- The app saves the program in local storage after each change. The user can open and save `.sprig` files.
- A link can carry the full program (compressed, in the URL hash).
- **Phone layout.** On a narrow screen, the picture stays at the top. Tabs below it show the controls, the seed sheet, or the code. The picture accepts touch: one finger pans, two fingers zoom.
- An example gallery has the four photo studies and some ABOP classics.

### 4.4 The parameter controls

- The panel makes a control for each `param`:
  - a number with a range gives a slider,
  - an integer range gives an integer slider,
  - a color gives a color picker,
  - a list of names gives a menu,
  - `true` or `false` gives a switch.
- **The code is the one source of truth.** When you move a slider, the app writes the new value into the `param` line in the editor. When you edit the `param` line, the slider moves.
- The picture follows the slider at once. A change to a parameter value does not need a new parse, so the app skips the parse stage.
- The write to the code has a delay that you can set (default 0 ms, which is "at once"). A larger delay keeps the editor quiet during a drag.
- One drag of a slider is one undo step in the editor.
- The seed controls and the seed sheet write the `seed` line in the same way.
- **Seed controls:** a number field, a "new seed" button, and arrows for the next and previous seed.
- **Seed sheet:** a grid of 3 × 3 or 4 × 4 small pictures, each with a different seed. Click one to use its seed. This is a fast way to find a good result.
- **Steps slider:** move it to see the plant at each derivation step. This shows the growth.
- **Number drag:** hold Alt and drag a number in the editor to change it (as in Processing Tweak Mode).

### 4.5 The tech stack

| Part | Choice | Reason |
|---|---|---|
| Language | TypeScript | Types for the syntax tree and the scene. |
| Build | Vite | Fast; supports workers. |
| UI framework | None in version 1 | The app has three panels. Plain TypeScript is sufficient. Add Svelte or React later if the UI grows. |
| Editor | CodeMirror 6 | Small and modular. Easy to add a language, errors, and number drag. Monaco is larger and harder to extend. |
| Parser | Hand-written recursive descent, with a Pratt parser for expressions | Good error messages. No generator step. |
| Controls | Plain HTML inputs | Native sliders and color pickers work well with touch. The panel must also update in place while a slider writes to the code, and plain inputs make this simple. (The first proposal was Tweakpane.) |
| Color | Our own OKLCH code (about 100 lines) | The core stays free of dependencies. (The first proposal was culori.) |
| Geometry | d3-delaunay (Voronoi), kdbush or a grid (nearest points) | Fast and small. Not necessary before M4. |
| Render | Canvas 2D first; SVG export; WebGL later | Canvas 2D is simple and draws good tapered strokes. Per-pixel leaf fills can move to WebGL later. |
| Tests | Vitest (core); Playwright (one smoke test of the app) | The core runs in Node. |
| Hosting | Static files (GitHub Pages or Vercel), later | No server is necessary. |

**Why a web app.** Live editing, workers, Canvas, and links are all native to the browser. A desktop app gives no advantage for this work. If you want a desktop app later, wrap the web app with Tauri.

**Why 2D output with a 3D turtle.** A 2D picture is simpler to render and to export. A 3D turtle costs little more and is necessary for the spiral of buds in photo 01. A real 3D view can come later.

### 4.6 The source layout (proposal)

```
src/
  core/
    lang/        lexer, parser, syntax tree, errors
    eval/        expressions, hash RNG, noise
    lsystem/     derivation
    turtle/      3D turtle → scene
    shape/       outlines, shape instances
    leaf/        leaf outlines, veins, colonization, fields   (M3+)
    color/       OKLCH palettes
    scene.ts     the scene types (plain data)
  render/
    canvas.ts, svg.ts
  worker/        the worker entry and the message types
  app/           editor, panel, viewport, seed sheet, storage
examples/        .sprig programs
tests/
```

### 4.7 Animation

**The rule:** a frame is a pure function of the program, the parameters, the seed, and the time. The same inputs always give the same frame. Thus you can scrub, loop, and export without drift.

There are three kinds of motion:

1. **Growth.** Derivation steps are discrete, so plain playback of the steps jumps. To make the growth smooth, each module records the step of its birth. The timeline gives a continuous time in steps. A new segment or shape grows from zero to its full size. (The plan was an ease curve of its `age`. M2 uses linear growth with no `age` value. See 5.6.) ABOP chapter 6 describes timed L-systems for this purpose. sprig uses this simpler form first.
2. **Motion in time.** The value `time` is available in expressions. For example, `&(lean + 3 * sin(time))` makes the spikes sway. The app finds the first stage that uses `time` and runs the pipeline from that stage only.
3. **Vein growth.** Space colonization already runs in steps. The app keeps the birth step of each vein node. Playback then shows the net as it spreads across the leaf. This comes with the venation milestone.

Controls: play, pause, loop, speed, and a timeline that you can scrub.

Export: a WebM video and a PNG sequence. The export renders each frame in full, so it does not drop frames.

Later: a parameter sweep (a `param` moves from one value to another along the timeline).

### 4.8 Design for other users

Some work for other users is cheap now and costly later. Version 1 includes this work:

- **A program is data, not JavaScript.** The app interprets the language. It never runs text as JavaScript. Thus a link from another person is safe to open.
- **Limits.** The module limit, a time limit for each stage, and a stop button keep a bad program from freezing the page.
- **Links.** A link carries the full program in the URL hash. No server and no accounts are necessary.
- **A language version.** A file can start with the line `sprig 0.1`. The app uses it to give a clear message when the language changes.
- **A README** with a short language reference, and the MIT licence.
- **A phone layout** (see 4.3). The owner made this a requirement for version 1.

Other work is costly and can wait until the tool is good:

- a full tutorial and reference,
- an online gallery,
- full keyboard and screen-reader support.

A promise that the language does not change is not a requirement.

## 5. Version 1 and the next steps

### 5.1 Version 1: "first sprout"

**Goal:** a good image of the bromeliad (photo 01), made with a short program, with live editing.

Contents:

1. The language: `seed`, `steps`, `angle`, `tropism`, `background`, `param`, `const`, `palette`, `axiom`, parametric productions with conditions, stochastic productions, expressions with `~ rand gauss pick`, color functions.
2. The derivation with the hash RNG and the module limit. Each module records the step of its birth, for the animation in M2.
3. The 3D turtle with the symbols in 4.1, tapered strokes, and a 2D orthographic picture with a depth sort.
4. Shapes: `petal`, `ellipse`, and turtle polygons, with a gradient fill along `u`.
5. The editor: CodeMirror, syntax colors, inline errors, run on edit, the last good picture on error.
6. The panel: controls from `param` that write to the code, seed controls, the seed sheet, the steps slider with a play button (growth in steps).
7. The viewport: auto fit, pan, and zoom. Export to PNG (2× or 4× size) and SVG.
8. Local storage, file open and save, and a link that carries the full program.
9. Examples: the bromeliad study, plus four ABOP examples (for example the bracketed plants in figure 1.24) as tests of the notation.
10. Tests: parser tests, derivation tests against known ABOP results, and determinism tests (the same inputs give the same scene hash).

11. The look settings `shading` and `outline` (see 4.1).
12. For other users: a `README.md` with a short language reference, the MIT licence, and the limits in 4.8.
13. The phone layout in 4.3.

**Not in version 1:** leaves with veins, space colonization, fields, context-sensitive rules, IFS, smooth growth animation, video export, WebGL, 3D view, number drag.

**Done when:**

- The bromeliad example looks like photo 01 at a first look: spiral buds with the gradient, coral stems, red floral bracts, and spikes that get shorter toward the apex.
- A slider change shows a new picture in less than 100 ms for the bromeliad example on a recent laptop.
- The same program, parameters, and seed give the same scene hash in each run.
- A change to the angle parameter does not change the bud jitter.
- A slider drag changes the `param` line, and one undo puts back the value from before the drag.
- A shared link opens the same program and shows the same picture in the same browser engine.
- At a width of 390 px, a user can see the picture, move a slider, pick a seed, and edit the code.

### 5.2 Next steps

| Milestone | Contents | Photo |
|---|---|---|
| M2 Motion (built, see 5.6) | Smooth growth, the `time` value, the timeline with play, loop, speed, and scrub, export to a video and to a PNG sequence. | 01 Bromeliad, as it grows |
| M3 Leaves | The `leaf` block: named outlines, margin features at vein ends, `midrib`, `pinnate`, `palmate`, `marginal` veins, the fields `u v dvein dmargin`, per-pixel fill on the CPU in the worker, the `halo` look setting. | 02 Alocasia |
| M4 Venation | `colonize` with open and closed modes, Poisson-disk sources, optional leaf growth, pipe-model widths, the Voronoi preview mode, debug layers, vein growth animation. | 04 Fittonia, then 03 Anthurium |
| M5 Surface and pattern | Pattern functions for the Calathea ovals, quilted shading from `dvein`, the velvet look, noise and `grain`. Possibly compile `fill` expressions to WebGL shaders. Many-leaf compositions. | 03, 04 |
| M6 More language | Context-sensitive rules, homomorphism rules, an `ifs` block (Barnsley fern), number drag in the editor, "reroll this part", parameter sweeps. | Flake and ABOP examples |
| M7 Space and print | A 3D view, a high-quality export for print. | — |

M2 comes before the leaves for two reasons. The owner wants animation. Also, animation changes the core data (each module needs a birth step), so an early start costs less. Version 1 already records the birth step.

### 5.4 Status of version 1 (2026-11-28)

Version 1 is built. All 13 items in 5.1 are in the code, with these differences from the plan:

- **`C(color)`.** A module `C` sets the color only when its value is a color. A module `C` with numbers is a plain module. Thus ABOP programs with a module `C` work.
- **Comments.** `//` starts a comment only at the start of a line or after a space. Thus `F//F` is two rolls, as in ABOP.
- **Background.** `background` accepts two colors for a soft gradient. This was not in the plan.
- **Paint order.** A sort by depth was not sufficient for scales that overlap. `src/core/order.ts` corrects the depth order with a plane test for each pair of flat shapes that overlap.
- **Stage cache.** The plan gave each stage a cache. Only the parse stage has one. A full run of the bromeliad takes about 4 ms, so more caches are not necessary now.
- **Stop.** There is no stop button. The time limit (2.5 s) and the module limit stop a bad program.
- **Parameter menus.** A `param` can be a number, a color, or true or false. A list of names is not available.
- **Editor.** Completion and help on hover are not available.
- **Tests.** The core has 27 tests. The app has no automatic test. Claude tested the app by hand in a browser, at desktop, tablet, and phone sizes.

Measured against "done when" in 5.1: all eight points pass. A slider change shows a new picture in about 4 ms for the bromeliad.

### 5.5 Roadmap additions from the owner (2026-11-28)

The owner wants the tool to be more entertaining, and easier to learn. These items come after M2. Their sequence is open.

**Available now, as a first answer:**

- **Color controls.** `param pink = #f07a72` makes a color control. The bromeliad example now makes each palette from one color parameter.
- **A tree with branches in parts and random bends.** The "Wild tree" example does this with three rules, and its comments explain each rule.

**R1. Tutorials for the syntax.** (Built, see 5.7.)

- A set of lessons in the app. Each lesson is a small program with a short text. The lessons go from one line (`F`) to a branch (`[ ]`), a rule, a value on a module, a condition, a random value, a shape, and a palette.
- Each lesson has one task, for example "make the branches bend". The user changes the code and sees the result.
- A cheat sheet panel with the turtle symbols and the functions.
- Help on hover in the editor: the meaning of a symbol, and the values of a module.

**R2. High-level concepts.** (Built, see 5.8.) The rules are powerful, but a new user must learn recursion with counters. Three ideas can make common patterns short. They need a design before the build:

- **A library of plant parts.** Ready modules with names, for example a chain of parts with random bends, a fork, a whorl, and a spiral of organs. The user sets their values and does not write the rules.
- **`repeat`.** A short form for "do this n times", in place of a rule with a counter. For example `repeat(parts) { F(l) +(0 ~ bend) }`.
- **Rule templates in the editor.** A menu puts a commented rule in the code, for example "branch with parts" or "spiral of scales".

**R3. More color control.**

- A palette control in the panel: move, add, and remove the stops of a palette.
- A random palette from the seed, with a harmony rule (for example, colors that are opposite on the hue circle).

**R4. More play.**

- **Mutation sheet.** The seed sheet changes only the seed. A mutation sheet changes each parameter by a small random amount. The user selects the best picture, and the sheet makes nine children of it. This is selection by eye, as in Dawkins' "biomorphs".
- **Surprise me.** One button sets all parameters to random values in their ranges.
- **A gallery** of programs from users, when the app has a public address.

### 5.6 Status of M2 Motion (2026-11-28)

M2 is built. It is in the working tree. The public site gets it with the next push to `main`.

What M2 has:

- **Smooth growth.** The growth time is a number of steps, and it can be a fraction. The parts of the newest step grow in proportion to the fraction. Three links keep the change between steps smooth: `F -> F F` shares the old length, a new part starts from nothing, and a turn, a width, or a shape that replaces one of the same kind starts from the old values.
- **Rules on turtle symbols.** A rule can replace `f`, `@Name`, and `+ - & ^ \ / !`. Thus an angle or a width can change in each step, and the change is smooth.
- **`time`.** The value is in seconds. A static check finds if a program reads `time`. Only then does the play button run the time after the growth.
- **The timeline.** Play, pause, loop, a speed from ¼× to 4×, and a slider with continuous values. The growth takes about 6 seconds at 1×.
- **The growth camera.** A small plant would be hard to see in the view of the full plant. The camera starts closer (5× at most) and moves out. The plant never gets smaller in the picture.
- **The derivation cache.** The worker keeps the last derivation and continues it. A growth frame then costs one step at most, plus the interpret stage.
- **Export.** A video (WebM, or MP4 if the browser cannot make WebM) and a ZIP file of PNG frames, at 30 frames for each second. The export has a progress display and a stop button. sprig has its own small ZIP writer with no compression.
- **Examples.** The bromeliad has a **Sway** control. The wild tree has a **Wind** control.

Differences from the plan:

- **No `age` value.** A program cannot read the age of a module. The growth is automatic, and it is linear in one step. An `age` value in rules would change the derivation in each frame, and then the derivation cache does not help. Ease curves and `age` can come later if the automatic growth is not sufficient.
- **Video export speed.** The export uses `MediaRecorder` and makes each frame in full. But the recorder runs at the speed of the video, so the export of a 7-second video takes 7 seconds or more. An encoder with WebCodecs can be faster. That change is open.
- **Large frame files.** The ZIP file is in memory until the download. 186 frames of the bromeliad at 998 × 1440 use 172 MB.
- **Random values changed.** Only `~`, `rand`, `gauss`, `pick`, and `vary` now use a place number. Thus an edit to a value without randomness does not change the random values of the rule. The pictures of the examples changed a small amount as a result.
- **Motion in time runs the full pipeline.** The plan said the pipeline starts from the first stage that uses `time`. Now a new `time` value starts a new derivation. This is fast for the examples (the wild tree gets 40 to 80 pictures each second), but a large plant can be slow.
- **Tests.** The core has 39 tests. They include: the growth at a whole step equals the step picture, the growth links, the `time` check, the ZIP writer, and the camera. Claude tested the timeline and the exports by hand in a browser, at desktop and phone sizes.

### 5.7 Status of R1 Tutorials (2026-11-28)

R1 is built.

What R1 has:

- **15 lessons** in the app, behind the **Learn** button. The sequence is: the turtle, values, branches, rules, buds, a counter, parameters, random values, a fork, space, thinner and shorter, leaves, color, chance, and motion.
- **One tree for lessons 9 to 15.** Each lesson starts from the answer of the lesson before it. The last program is almost the "Wild tree" example. This answers the owner's request: a trunk in parts, with random angles in a limited range (lesson 8), and then a full tree.
- **A task check.** Each lesson has a function that examines the code and the result of the run. The app marks the task as done. The check does not block the next lesson.
- **Start again** and **Show the answer.** Each is one undo step.
- **Progress.** The browser keeps the open lesson and the completed lessons. A reload keeps the code of the lesson.
- **Help at the cursor.** The line below the editor shows the meaning of the symbol at the cursor. A pointer on a symbol shows the same help. The help uses the place of the symbol in its statement, because a symbol can be a turtle command or an operator.
- **The list of all symbols** (the cheat sheet), from the **?** button and from the menu. The list and the help at the cursor use the same texts.
- **Phone layout.** The lesson is above the code, in the Code tab. When the user starts to edit, the panel shows only the task.

Differences from the plan in 5.5:

- **The cheat sheet is a dialog,** not a panel. A panel had no room on a phone.
- **Help on hover** is available, but the help at the cursor is the primary form, because a phone has no pointer.
- **The task checks are simple.** Most checks use a pattern on the code. A correct program in an unusual form can fail a check. Then the user can continue to the next lesson.

**Phone layout (changed after a test by the owner on a phone).** With a lesson open, the picture, the lesson, and the code each get approximately one third of the screen. Before the change, the code had less than one line. A button at the end of the tabs makes the picture small. The arrow in the lesson panel shows only the task.

Tests: 56 new tests. Each lesson has tests: the start program runs and does not pass the check, and the answer runs and passes. The help has tests for turtle symbols, operators, rules, alternatives, statements, and shapes. A test compares the help with the function list of the language. Claude tested the lesson panel by hand in a browser at desktop and phone sizes.

### 5.8 Status of R2 High-level concepts (2026-11-28)

R2 is built. It has two parts: one new language form, and a library of ready parts.

**`repeat` blocks.** `repeat(n) { … }` puts its modules in the string `n` times. `repeat(n, i) { … }` gives a counter to the block.

- The block works in the axiom and in a successor. A block can be in a block.
- Each turn has its own random values. The values do not depend on `n`, so a change of `n` keeps the first parts.
- The derive stage expands a block when it makes the successor. No other stage knows about blocks.
- A program with no block gives the same picture as before. A test compared all examples before and after the change.

**Ready parts.** The **+ Part** button opens a list of seven parts: Stem, Leaf, Whorl, Spiral, Frond, Flower, and Tree. Each part has a small picture.

- A part is a rule (or a shape) with a name, the parameters that it uses, and a module that calls it.
- The app writes the module at the cursor, the parameters with the other parameters, and the rule at the end of the program. One undo step removes all of it.
- The app does not add a rule or a parameter that the program has.
- A part can need other parts. The Tree part uses the Stem part and the Whorl part.
- The Tree part needs more growth steps than the default. The app adds a `steps` line when the program has none. When the program has a small `steps` value, the app tells the user and does not change the value.

Decisions, and differences from the plan in 5.5:

- **The library is code in the program, and not a set of built-in modules.** There are three reasons. The user can read each rule and change it. The language stays small. A program does not depend on a library version.
- **The library and the rule templates are one feature.** The plan had "a library of plant parts" and "rule templates in the editor" as two items. Each ready part is a rule template with its parameters and its module.
- **A part is a rule, and not a new language form.** A rule expands one growth step after its module appears. This is the usual L-system behavior.
- **`repeat` makes all its modules in one growth step.** Thus the *Flowers from parts* example grows in one step. A rule with a counter is still the method for growth part by part.
- **Limit: a name that is in use.** If the program has its own rule with the name of a part, the app uses that rule and does not add its own. The result can be wrong when the two rules have different values.

There are two new lessons (16: Repeat, 17: Ready parts) and one new example (*Flowers from parts*).

Tests: 57 new tests. The core has 15 tests for `repeat`. The parts have tests for each part in an empty program, for each part in each example, for the place of the module, for the place of the parameters, and for parts that need other parts. Claude tested the list of parts by hand in a browser at desktop and phone sizes.

### 5.9 Status of the code layout (2026-11-29)

The owner asked for three things: a wrap mode in the editor, example code with a maximum of 60 characters in a line, and a button that formats the code. All three are built.

**The formatter** (`src/core/lang/format.ts`) writes a program in the standard layout. `README.md` gives the rules of the layout.

- The parser now records the place of each statement and of each comment. The formatter formats one statement at a time.
- The formatter makes a document tree for each statement, and a printer selects the layout that fits the width. This is the method of Wadler and of Prettier.
- The formatter reads its result again and compares the two programs, without the places in the text. If they are different, the statement stays as it is. Thus the formatter cannot change the picture.
- Text with an error stays as it is. The other statements get the standard layout.

Decisions:

- **One module on each line, only when a rule is too long.** The owner asked for each command on its own line. A short rule such as `F -> F[+F]F` stays on one line, because one symbol on each line is hard to read.
- **Modules with no space between them stay together.** This keeps the compact strings of ABOP. It also lets the author keep a group of modules on one line.
- **The width is 60 characters for all programs.** It is not a setting. One layout for all programs is the purpose of a formatter.
- **A line break in an expression is only between parentheses.** The language reads a new line as the end of a statement in all other places.
- **Examples, lessons, ready parts, and the code in the README use the standard layout.** Tests make sure that the formatter leaves them as they are, and that no line is longer than 60 characters.

**Wrap mode.** The **Wrap** button shows a long line on more than one line. The remainder of a line has a larger indent than its start, so the indent still shows the scope. The setting stays after a reload. The default is on for a phone and off for a larger screen.

**A fault in the parser, found by the random test.** When `|` (turn around) was the first module of a successor, the parser examined the next module as a possible weight. This used a number of the random functions. Thus a line break after the `|` changed the random values of the rule. The parser now gives the number back. The picture of a program with `|` and then a random value at the start of a successor changes one time.

Limits:

- The formatter does not join the lines of a comment paragraph. It only divides a long line.
- A statement with a comment in an expression stays as it is.
- The formatter cannot divide a line that has no parentheses and no module string, for example a `param` line with a long label.
- The `+ Part` button does not format the program. After a part, the axiom can be longer than 60 characters.

Tests: 63 new tests. The formatter has tests for each rule of the layout, for comments, for errors, and for the random values. A random test makes 600 programs and examines three properties: the result is the same program, a second run changes nothing, and the white space of the source does not change the result. Claude tested the button, the keys, the menu items, and the wrap mode by hand in a browser at desktop and phone sizes.

### 5.10 Status of the divider and of undo (2026-11-29)

**The divider.** The owner asked for a divider between the code and the picture that the user can drag. It is built (`src/app/split.ts`).

- The divider is a column of the page grid, between the code and the picture. A drag changes the width of the code. The controls keep their width.
- The app keeps the width as a part of the window width, from 0 to 1. Thus the layout stays in proportion when the window changes its size.
- The style sheet keeps a minimum of 240 pixels for the code and for the picture. The app reads the result from the layout and saves that value.
- A double-click, or the Enter key, gives the default width again. The arrow keys, Home, and End move the divider when it has the focus.
- When the code is narrow, the help text below the code gets its own line, above the buttons.
- A phone has no divider. The tabs select the code or the picture there, and the arrow button changes the size of the picture.

**Undo and redo.** The owner asked for undo and redo with many levels, and said that 100 levels are sufficient. It is built (`src/app/changes.ts`).

- The code is the only record of a program. A slider, a seed button, the formatter, and a ready part all write to the code. Thus the history of the code is the history of the full program.
- The editor had an undo history before, but only the keys in the code view used it. The app now has an **Undo** button and a **Redo** button, and the keys work in all parts of the app.
- The history keeps a minimum of 100 steps.
- One action is one step. Two seed changes that are near in time are two steps. Text from the keyboard joins into one step until the typist stops for 0.5 seconds.
- On a phone, the two buttons are in the line of the tabs. Thus they are there for the controls, the seeds, and the code.
- In a text field outside the panel, the keys do the undo of the browser for that field.

**A fault in the old slider code, found by a new test.** A drag wrote its values to the code without a record in the history, and wrote the last value as one step. A change with no record damaged an older step that changed the same text. Thus two changes to one slider, and then two undo steps, put wrong text in the code. Now all the values of a drag go into the history, and they join into one step. No change by the app is outside the history.

Limits:

- The history does not stay after a reload of the page.
- Undo changes the program only. It does not change the view of the picture, the lesson that is open, or the settings.
- A drag that ends at its first value leaves one step that changes nothing.

Tests: 10 new tests for the history, with the editor state and no view. They examine 100 steps back and forward, one step for each action, one step for a drag, many drags of one slider, the pause of the typist, and the origin of each change. Claude tested the buttons and the keys by hand in a browser at desktop and phone sizes.

### 5.11 Status of the creations (2026-11-29)

The owner asked for a "new creation" button, for all creations in the local storage, and for a way to open them. A creation has no name, only a small picture and the time of its last use. The app saves a creation each 5 minutes and when a different creation loads. It is built (`src/app/creations.ts`, `src/app/gallery.ts`).

- **New** puts a start program in the editor: a small tree with one slider.
- **Creations** opens a list of small pictures, with the last use first. The creation that is open has a mark.
- The list is one item in `localStorage` (`sprig.creations`). Each creation has an id, the program, a JPEG picture of 240 pixels as a data URL, the time of its start, and the time of its last use.
- The draft (`sprig.draft`) still has the text a short time after each key press. Thus a reload loses no text. The list gets the program and the picture less often.

Decisions:

- **A program is not a creation until the user changes it.** An example, a lesson program, or the start program with no change is not in the list. This keeps the list free of copies of the examples.
- **The app does not keep the code of a lesson.** It is an exercise. The app saves the creation from before the lessons.
- **More save events than the owner asked for.** The app also saves when the user opens the list, so the list is correct, and when the page goes out of view, so the last minutes of work are not lost.
- **Each program has its own undo history.** When a different program loads, the history starts again. Before this, an undo step could put the text of one creation into a different creation, and the next save would destroy that creation. The old creation is not lost: it is in the list.
- **The user can remove a creation.** The owner did not ask for this, but the storage of a browser is small, approximately 5 MB. The removal needs two pushes.
- **Two tabs.** Each operation reads the list, changes one creation, and writes the list. Thus one tab does not remove the creations of a different tab.
- **The same program is one creation.** If the user opens the same link two times, the list gets one creation.
- "My last draft" in the **Examples** menu is gone. That program is a creation now.

Limits:

- The creations are in one browser on one computer. The **Share** link and **Save as a file** are the only ways to move a creation.
- A picture is approximately 4 to 15 kB. Thus the storage has room for some hundred creations. When it is full, the app tells the user to remove some creations.
- A creation with no good run has no picture. The list shows the start of its code.
- If two tabs have the same creation open, the last save wins.

Tests: 12 new tests for the list, with a storage in memory. They examine the times, the order, the picture, two tabs, a full storage, and a damaged list. Claude tested the buttons, the list, the 5 minute timer (with a clock that the test controls), a reload, the lessons, a link, and the removal by hand in a browser at desktop and phone sizes.

### 5.3 Risks

- **The picture quality depends on render details:** stroke taper, joins, halos, and the overlap order. Plan time to adjust these.
- **Dense venation can be slow.** Photo 04 needs thousands of vein nodes. Use a spatial index, the worker, and a progressive preview.
- **The language can grow too large.** Keep the expression language small. Do not add user functions or loops in version 1.
- **Determinism across browsers** is not exact (see 4.1). The owner accepts this.
- **Animation needs a full frame in 16 ms.** The derivation cache helps, but the interpret and render stages run for each frame. Large plants can drop frames. The video export does not depend on the frame rate.
- **The language will change before version 1.0.** Programs from other users can stop working. The app shows a clear message when a program uses an old form.

## 6. Decisions

The owner answered these questions on 2026-11-28.

| # | Question | Decision |
|---|---|---|
| 1 | Platform | A web app (TypeScript, Canvas). |
| 2 | 2D or 3D | 2D pictures from a 3D turtle. A 3D view comes later (M7). |
| 3 | Language | The new small language. Its rule part copies ABOP. |
| 4 | Scope of version 1 | L-systems and the bromeliad (5.1). |
| 5 | Users | The owner and other people. See 4.8 for the cost and the plan. |
| 6 | Look | Natural by default. Each part of the look is a setting that a `param` can control (4.1, "Look"). |
| 7 | Output | PNG and SVG in version 1. |
| 8 | Panel and code | A slider writes to the code at once. The delays are settings (4.3, 4.4). |
| 9 | Determinism | The same picture in the same browser engine is sufficient. |
| 10 | Animation | Yes. Growth in steps in version 1. Smooth growth, `time`, and video export in M2 (4.7). M2 is built (5.6). |
| 11 | Name | "sprig". |
| 12 | Sharing | Public and open source. |
| 13 | First leaf | Alocasia (M3), then Fittonia (M4). |
| 14 | Phone layout | In version 1. It cannot wait. |
| 15 | Language promise | Not a requirement. The language can change. |

Claude made these choices from the answers. The owner can change them:

- **Licence:** MIT. It is short and permissive.
- **Hosting:** GitHub Pages, from the public repository. Claude does not make the repository public or publish the app until the owner asks.
- **Milestone order:** motion (M2) comes before leaves (M3).
- **Answer 6** means: the look is natural by default, and parameters control it. It does not mean two separate render modes.
- **Answer 8** means: the code changes at once by default, and the delay is a setting.

One point for the owner to confirm before the repository is public:

- The photos in `reference/photos/` become public with the repository. Confirm that they are your photos and that you want to publish them.

## 7. Sources

- Prusinkiewicz, P. and Lindenmayer, A. *The Algorithmic Beauty of Plants.* Springer, 1990. Free at <https://algorithmicbotany.org/papers/#abop>.
- Flake, G. W. *The Computational Beauty of Nature.* MIT Press, 1998.
- Runions, A., Fuhrer, M., Lane, B., Federl, P., Rolland-Lagan, A.-G., Prusinkiewicz, P. "Modeling and visualization of leaf venation patterns." *ACM Transactions on Graphics* 24(3), 2005, 702–711. <https://www.algorithmicbotany.org/papers/venation.sig2005.html>
- Runions, A., Lane, B., Prusinkiewicz, P. "Modeling trees with a space colonization algorithm." Eurographics Workshop on Natural Phenomena, 2007. <https://algorithmicbotany.org/papers/colonization.egwnp2007.html>
- Runions, A., Tsiantis, M., Prusinkiewicz, P. "A common developmental program can produce diverse leaf shapes." *New Phytologist* 216, 2017, 401–418. <https://www.algorithmicbotany.org/papers/leaves2017.html>
- Bilsborough, G. D. et al. "Model for the regulation of *Arabidopsis thaliana* leaf margin development." *PNAS*, 2011. <https://www.algorithmicbotany.org/papers/leafmargin.pnas2011.html>
- Prusinkiewicz, P. and Runions, A. "Computational models of plant development and form." *New Phytologist* 193, 2012, 549–569. <https://algorithmicbotany.org/papers/tansley.np2012.html>
- Boudon, F. et al. "L-Py: an L-system simulation framework for modeling plant architecture development based on a dynamic language." *Frontiers in Plant Science* 3, 2012. <https://pmc.ncbi.nlm.nih.gov/articles/PMC3362793>
- lpfg manual: <https://www.algorithmicbotany.org/virtual_laboratory/docs/LPFGManual.pdf>
- anvaka/lsystem: <https://github.com/anvaka/lsystem>
- Amphiluke/l-systems: <https://github.com/Amphiluke/l-systems>
- Jason Webb, 2D space colonization experiments: <https://jasonwebb.github.io/2d-space-colonization-experiments>
