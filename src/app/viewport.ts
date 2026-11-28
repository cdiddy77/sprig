// The picture. It draws the scene, and it lets the user pan and zoom with a
// mouse, a trackpad, or touch.

import type { Bounds, Scene } from '../core/scene'
import { fitView, renderScene, type View } from '../render/canvas'

export class Viewport {
  private scene: Scene | null = null
  private fitBounds: Bounds | null = null
  private view: View | null = null
  /** True after the user moved the picture. Then a new scene does not move it back. */
  private moved = false
  private width = 1
  private height = 1
  private frame = 0
  private pointers = new Map<number, { x: number; y: number }>()

  constructor(
    private canvas: HTMLCanvasElement,
    private onMoved: (moved: boolean) => void,
  ) {
    new ResizeObserver(() => this.resize()).observe(canvas)
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId)
      this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
    })
    canvas.addEventListener('pointermove', (e) => this.drag(e))
    const up = (e: PointerEvent) => this.pointers.delete(e.pointerId)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        // A pinch on a trackpad arrives as a wheel event with the control key.
        this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.offsetX, e.offsetY)
      },
      { passive: false },
    )
    canvas.addEventListener('dblclick', () => this.reset())
    this.resize()
  }

  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height }
  }

  /** Shows a scene. `fitBounds` is the area that the picture must show when the user did not move it. */
  setScene(scene: Scene, fitBounds: Bounds = scene.bounds): void {
    this.scene = scene
    this.fitBounds = fitBounds
    if (!this.moved) this.view = null
    this.draw()
  }

  /** Shows the full plant again. */
  reset(): void {
    this.moved = false
    this.view = null
    this.onMoved(false)
    this.draw()
  }

  private currentView(): View | null {
    if (!this.view && this.fitBounds) this.view = fitView(this.fitBounds, this.width, this.height)
    return this.view
  }

  private touch(): void {
    if (!this.moved) {
      this.moved = true
      this.onMoved(true)
    }
    this.draw()
  }

  private zoom(factor: number, x: number, y: number): void {
    const v = this.currentView()
    if (!v) return
    const scale = v.scale * factor
    this.view = { scale, tx: x - (x - v.tx) * factor, ty: y - (y - v.ty) * factor }
    this.touch()
  }

  private drag(e: PointerEvent): void {
    const last = this.pointers.get(e.pointerId)
    const v = this.currentView()
    if (!last || !v) return
    const now = { x: e.offsetX, y: e.offsetY }
    if (this.pointers.size === 1) {
      this.view = { scale: v.scale, tx: v.tx + now.x - last.x, ty: v.ty + now.y - last.y }
      this.pointers.set(e.pointerId, now)
      this.touch()
    } else if (this.pointers.size === 2) {
      // Two fingers: the point between the fingers stays under the fingers.
      const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)![1]
      const before = Math.hypot(last.x - other.x, last.y - other.y)
      const after = Math.hypot(now.x - other.x, now.y - other.y)
      const mx0 = (last.x + other.x) / 2
      const my0 = (last.y + other.y) / 2
      const mx1 = (now.x + other.x) / 2
      const my1 = (now.y + other.y) / 2
      const factor = before > 1 ? after / before : 1
      this.view = { scale: v.scale * factor, tx: mx1 - (mx0 - v.tx) * factor, ty: my1 - (my0 - v.ty) * factor }
      this.pointers.set(e.pointerId, now)
      this.touch()
    }
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) return
    const old = { w: this.width, h: this.height }
    this.width = rect.width
    this.height = rect.height
    const ratio = Math.min(window.devicePixelRatio || 1, 3)
    this.canvas.width = Math.round(rect.width * ratio)
    this.canvas.height = Math.round(rect.height * ratio)
    if (this.moved && this.view) {
      // Keep the center of the picture in the center.
      this.view = { ...this.view, tx: this.view.tx + (this.width - old.w) / 2, ty: this.view.ty + (this.height - old.h) / 2 }
    } else {
      this.view = null
    }
    this.paint()
  }

  private draw(): void {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.paint()
    })
  }

  private paint(): void {
    const view = this.currentView()
    const ctx = this.canvas.getContext('2d')
    if (!ctx || !this.scene || !view) return
    renderScene(ctx, this.scene, view, this.width, this.height, this.canvas.width / this.width)
  }

  /** Makes a PNG of the full plant. `scale` is the number of pixels for each CSS pixel. */
  toPng(scale: number): Promise<Blob | null> {
    const scene = this.scene
    if (!scene) return Promise.resolve(null)
    const c = document.createElement('canvas')
    c.width = Math.round(this.width * scale)
    c.height = Math.round(this.height * scale)
    renderScene(c.getContext('2d')!, scene, fitView(scene.bounds, this.width, this.height), this.width, this.height, scale)
    return new Promise((resolve) => c.toBlob(resolve, 'image/png'))
  }
}
