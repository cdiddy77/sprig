// The scene: plain data that a renderer can draw. The scene has no functions and
// no references to the program, so it can go from the worker to the page.

import type { RGBA } from './color'
import { hashCombine } from './hash'

/** A stem segment. The coordinates are in plant units, with y up. */
export interface Seg {
  k: 0
  x0: number
  y0: number
  x1: number
  y1: number
  /** The width at the start and at the end. A width of 0 is a hairline. */
  w0: number
  w1: number
  color: RGBA
  /** Bit 1: no segment comes before this one. Bit 2: no segment comes after it. */
  caps: number
  birth: number
}

export interface Grad {
  x0: number
  y0: number
  x1: number
  y1: number
  /** Colors at even distances from the start to the end. */
  stops: RGBA[]
}

/** A filled outline: a shape instance or a turtle polygon. */
export interface Poly {
  k: 1
  /** x and y values, one pair for each point. */
  pts: number[]
  fill: RGBA
  grad: Grad | null
  /** A line across the width of the shape, for the shading. */
  across: [number, number, number, number] | null
  /** 1 if the shape faces the viewer, 0 if the viewer sees its edge. */
  facing: number
  stroke: RGBA | null
  strokeW: number
  birth: number
}

export type Prim = Seg | Poly

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface Scene {
  /** One color, or two colors for a soft radial gradient from the center to the edge. */
  background: RGBA[]
  look: { shading: number; outline: number }
  /** The parts in paint order: the farthest part is first. */
  prims: Prim[]
  bounds: Bounds
}

const f64 = new Float64Array(1)
const u32 = new Uint32Array(f64.buffer)

/** A hash of the full scene. Two scenes with the same hash are the same picture. */
export function sceneHash(scene: Scene): number {
  let h = 0x1234
  const add = (v: number) => {
    f64[0] = v
    h = hashCombine(hashCombine(h, u32[0]), u32[1])
  }
  const addAll = (list: ArrayLike<number>) => {
    for (let i = 0; i < list.length; i++) add(list[i])
  }
  scene.background.forEach(addAll)
  add(scene.look.shading)
  add(scene.look.outline)
  for (const p of scene.prims) {
    add(p.k)
    add(p.birth)
    if (p.k === 0) {
      addAll([p.x0, p.y0, p.x1, p.y1, p.w0, p.w1, p.caps])
      addAll(p.color)
    } else {
      addAll(p.pts)
      addAll(p.fill)
      if (p.grad) {
        addAll([p.grad.x0, p.grad.y0, p.grad.x1, p.grad.y1])
        p.grad.stops.forEach(addAll)
      }
      if (p.across) addAll(p.across)
      if (p.stroke) addAll(p.stroke)
      add(p.facing)
      add(p.strokeW)
    }
  }
  return h >>> 0
}
