// The canvas renderer.

import { rgbaToCss } from '../core/color'
import type { Bounds, Scene } from '../core/scene'
import { paintScene, type Paint, type Painter, type Path } from './paint'

/** The place of the plant in the picture. A plant point (x, y) goes to (tx + x * scale, ty - y * scale). */
export interface View {
  scale: number
  tx: number
  ty: number
}

/** Returns the view that shows the full bounds in a picture of the given size, with a margin. */
export function fitView(b: Bounds, width: number, height: number, margin = 0.07): View {
  const w = Math.max(b.maxX - b.minX, 1e-6)
  const h = Math.max(b.maxY - b.minY, 1e-6)
  const scale = Math.min((width * (1 - 2 * margin)) / w, (height * (1 - 2 * margin)) / h)
  return {
    scale,
    tx: width / 2 - ((b.minX + b.maxX) / 2) * scale,
    ty: height / 2 + ((b.minY + b.maxY) / 2) * scale,
  }
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

class CanvasPainter implements Painter {
  constructor(private ctx: Ctx) {}

  private trace(path: Path): void {
    const ctx = this.ctx
    ctx.beginPath()
    for (let i = 0; i < path.length; ) {
      const op = path[i]
      if (op === 2) {
        ctx.closePath()
        i += 1
      } else {
        if (op === 0) ctx.moveTo(path[i + 1], path[i + 2])
        else ctx.lineTo(path[i + 1], path[i + 2])
        i += 3
      }
    }
  }

  fill(path: Path, paint: Paint): void {
    const ctx = this.ctx
    if (typeof paint === 'string') {
      ctx.fillStyle = paint
    } else {
      const g = ctx.createLinearGradient(paint.x0, paint.y0, paint.x1, paint.y1)
      for (const [at, color] of paint.stops) g.addColorStop(at, color)
      ctx.fillStyle = g
    }
    this.trace(path)
    ctx.fill()
  }

  stroke(path: Path, color: string, width: number): void {
    const ctx = this.ctx
    ctx.strokeStyle = color
    ctx.lineWidth = width
    this.trace(path)
    ctx.stroke()
  }
}

/**
 * Draws a scene. `width` and `height` are in CSS pixels. `pixelRatio` is the number
 * of canvas pixels for each CSS pixel.
 */
export function renderScene(ctx: Ctx, scene: Scene, view: View, width: number, height: number, pixelRatio: number): void {
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  const bg = scene.background
  if (bg.length > 1) {
    const g = ctx.createRadialGradient(width / 2, height * 0.45, 0, width / 2, height * 0.45, Math.hypot(width, height) * 0.6)
    g.addColorStop(0, rgbaToCss(bg[0]))
    g.addColorStop(1, rgbaToCss(bg[1]))
    ctx.fillStyle = g
  } else {
    ctx.fillStyle = rgbaToCss(bg[0])
  }
  ctx.fillRect(0, 0, width, height)

  // In plant units, y is up. On the canvas, y is down.
  ctx.setTransform(pixelRatio * view.scale, 0, 0, -pixelRatio * view.scale, pixelRatio * view.tx, pixelRatio * view.ty)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  paintScene(new CanvasPainter(ctx), scene, { unitsPerPx: 1 / view.scale })
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}
