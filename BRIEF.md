# sprig: project brief

This brief describes the goal of the project. The owner wrote the goal. Claude wrote this file from the owner's request on 2026-11-28. "sprig" is a working name.

## Goal

Build an authoring tool for organic, plant-like pictures. The user describes shapes, colors, and patterns in a small formal language. The tool draws the result at once.

The tool has three parts:

1. **A language.** It describes recursive and fractal structure: branches, repeated parts, venation, and color.
2. **An editor.** The user writes and changes programs in the language and sees the picture update live.
3. **Parameter controls.** The user changes the parameters with sliders and similar controls. Some parameters add randomness (stochasticity), so that the forms look natural and not mechanical. A seed value makes each random result repeatable.

The aim is aesthetic. The user wants to make pictures that feel organic and satisfying, like the reference photos.

## Inspiration

- *The Computational Beauty of Nature*, Gary William Flake (MIT Press, 1998). The owner read this book. It covers L-systems, iterated function systems (IFS), and other fractal methods.
- *The Algorithmic Beauty of Plants*, Prusinkiewicz and Lindenmayer (1990). This book is the main reference for parametric, stochastic, and context-sensitive L-systems. It is free online from algorithmicbotany.org.

## Reference photos

The photos are in `reference/photos/`. Each photo shows a different kind of structure. One method does not cover all of them.

| File | Plant (probable) | Structure to model |
|---|---|---|
| `01-bromeliad-inflorescence.jpg` | Bromeliad, probably an *Aechmea* | A branched flower spike. Pink stems carry small clusters of overlapping purple and white bracts. This is a good fit for an L-system with branches and repeated modules. |
| `02-alocasia-polly.jpg` | *Alocasia* 'Polly' (the label shows the name) | Arrow-shaped, wavy-edged dark leaves. Thick white primary and secondary veins. The leaf outline and the vein layout are related. |
| `03-anthurium-velvet-leaf.jpg` | Velvet-leaf *Anthurium* | A heart-shaped leaf. Veins radiate from one point and curve toward the tip. There are fine net veins between them. Around it are *Calathea lancifolia* leaves with a repeated oval pattern. |
| `04-fittonia-nerve-plant.jpg` | *Fittonia* (nerve plant) | Dense pink reticulate (net) venation on dark green. L-systems alone do not make this well. A venation algorithm, such as space colonization (Runions et al., 2005), is a better fit. |

## Open questions for the owner

Ask the owner about these before you build:

- The platform: a web app (for example TypeScript with Canvas or WebGL) or a native or desktop app.
- 2D only, or 3D too. 2D is a simpler start.
- The language: an existing notation (for example L-system syntax from ABOP) with extensions, or a new language.
- The scope of the first version.

## Working rules

- Propose a plan and get agreement before you write large amounts of code.
- Keep the generation step deterministic for a given program, parameters, and seed.
- Commit only when the owner asks.
