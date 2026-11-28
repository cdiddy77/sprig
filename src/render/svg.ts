// The SVG renderer. It has no DOM code, so it also runs in Node.

import { rgbaToCss } from '../core/color'
import type { Scene } from '../core/scene'
import { fitView } from './canvas'
import { paintScene, type Paint, type Painter, type Path } from './paint'

const n = (v: number) => String(+v.toFixed(4))

class SvgPainter implements Painter {
  defs: string[] = []
  body: string[] = []

  private d(path: Path): string {
    let out = ''
    for (let i = 0; i < path.length; ) {
      const op = path[i]
      if (op === 2) {
        out += 'Z'
        i += 1
      } else {
        out += (op === 0 ? 'M' : 'L') + n(path[i + 1]) + ' ' + n(path[i + 2])
        i += 3
      }
    }
    return out
  }

  fill(path: Path, paint: Paint): void {
    let fill: string
    if (typeof paint === 'string') {
      fill = paint
    } else {
      const id = 'g' + this.defs.length
      const stops = paint.stops.map(([at, color]) => `<stop offset="${n(at)}" stop-color="${color}"/>`).join('')
      this.defs.push(
        `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(paint.x0)}" y1="${n(paint.y0)}" x2="${n(paint.x1)}" y2="${n(paint.y1)}">${stops}</linearGradient>`,
      )
      fill = `url(#${id})`
    }
    this.body.push(`<path d="${this.d(path)}" fill="${fill}"/>`)
  }

  stroke(path: Path, color: string, width: number): void {
    this.body.push(`<path d="${this.d(path)}" fill="none" stroke="${color}" stroke-width="${n(width)}"/>`)
  }
}

export interface SvgOptions {
  width: number
  height: number
}

export function toSvg(scene: Scene, o: SvgOptions): string {
  const view = fitView(scene.bounds, o.width, o.height)
  const p = new SvgPainter()
  paintScene(p, scene, { unitsPerPx: 1 / view.scale })
  const bg = scene.background
  let back = `<rect width="100%" height="100%" fill="${rgbaToCss(bg[0])}"/>`
  if (bg.length > 1) {
    const r = Math.hypot(o.width, o.height) * 0.6
    p.defs.push(
      `<radialGradient id="bg" gradientUnits="userSpaceOnUse" cx="${n(o.width / 2)}" cy="${n(o.height * 0.45)}" r="${n(r)}"><stop offset="0" stop-color="${rgbaToCss(bg[0])}"/><stop offset="1" stop-color="${rgbaToCss(bg[1])}"/></radialGradient>`,
    )
    back = '<rect width="100%" height="100%" fill="url(#bg)"/>'
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${o.width}" height="${o.height}" viewBox="0 0 ${o.width} ${o.height}">`,
    `<defs>${p.defs.join('')}</defs>`,
    back,
    `<g transform="matrix(${n(view.scale)} 0 0 ${n(-view.scale)} ${n(view.tx)} ${n(view.ty)})" stroke-linecap="round" stroke-linejoin="round">`,
    p.body.join('\n'),
    '</g>',
    '</svg>',
    '',
  ].join('\n')
}
