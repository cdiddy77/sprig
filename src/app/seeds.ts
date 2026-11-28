// The seed sheet: nine small pictures of the same program, each with a different seed.

import type { Scene } from '../core/scene'
import { fitView, renderScene } from '../render/canvas'

const COUNT = 9

export class SeedSheet {
  private base = 0
  private current = -1
  private cells: { button: HTMLButtonElement; canvas: HTMLCanvasElement; label: HTMLElement; seed: number }[] = []
  private grid: HTMLElement

  constructor(
    private root: HTMLElement,
    private onPick: (seed: number) => void,
    private onChange: () => void,
  ) {
    const head = document.createElement('h2')
    head.className = 'head'
    head.textContent = 'Seed sheet'
    const more = document.createElement('button')
    more.className = 'btn'
    more.textContent = 'More seeds'
    more.title = 'Show the next nine seeds'
    more.onclick = () => {
      this.base += COUNT
      this.onChange()
    }
    head.append(more)
    this.grid = document.createElement('div')
    this.grid.className = 'sheet'
    for (let i = 0; i < COUNT; i++) {
      const button = document.createElement('button')
      const canvas = document.createElement('canvas')
      const label = document.createElement('span')
      button.append(canvas, label)
      const cell = { button, canvas, label, seed: 0 }
      button.onclick = () => this.onPick(cell.seed)
      this.cells.push(cell)
      this.grid.append(button)
    }
    root.append(head, this.grid)
  }

  /** True if the sheet is on the screen. The app does not make pictures for a hidden sheet. */
  get visible(): boolean {
    return this.root.offsetParent !== null
  }

  /** Starts the sheet again from the seed after the given seed. */
  startFrom(seed: number): void {
    this.base = seed
  }

  get seeds(): number[] {
    return Array.from({ length: COUNT }, (_, i) => this.base + 1 + i)
  }

  setCurrent(seed: number): void {
    this.current = seed
    for (const c of this.cells) c.button.classList.toggle('on', c.seed === seed)
  }

  show(seeds: number[], scenes: (Scene | null)[]): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    this.cells.forEach((cell, i) => {
      cell.seed = seeds[i]
      cell.label.textContent = String(seeds[i])
      cell.button.title = 'Use seed ' + seeds[i]
      cell.button.classList.toggle('on', seeds[i] === this.current)
      const size = Math.max(40, Math.round(cell.button.clientWidth))
      cell.canvas.width = cell.canvas.height = Math.round(size * ratio)
      const ctx = cell.canvas.getContext('2d')!
      const scene = scenes[i]
      if (scene) renderScene(ctx, scene, fitView(scene.bounds, size, size, 0.05), size, size, ratio)
      else ctx.clearRect(0, 0, cell.canvas.width, cell.canvas.height)
    })
  }
}
