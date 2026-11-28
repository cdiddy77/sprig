// The parameter panel. It makes one control for each `param` in the program.
// The controls are plain HTML inputs, so they work with touch.

import type { ParamInfo, ParamValue } from '../core/resolve'

/** `drag`: the value changes while the user moves the control. `commit`: the user released it. */
export type Phase = 'drag' | 'commit'

export interface PanelHooks {
  /** `text` is the value as source text, for example `62.5` or `#e2706b`. */
  onParam(name: string, value: ParamValue, text: string, phase: Phase): void
  onSeed(seed: number): void
}

/** Writes a number with a sensible number of decimals for the range of its slider. */
export function formatNumber(v: number, p: Pick<ParamInfo, 'type' | 'min' | 'max' | 'step'>): string {
  if (p.type === 'int') return String(Math.round(v))
  const grain = p.step > 0 ? p.step : (p.max - p.min) / 300
  const digits = Math.min(6, Math.max(0, Math.ceil(-Math.log10(grain))))
  const snapped = p.step > 0 ? p.min + Math.round((v - p.min) / p.step) * p.step : v
  return String(+snapped.toFixed(digits))
}

/** Makes an element, sets its properties, and adds its children. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  Object.assign(node, props)
  node.append(...kids)
  return node
}

export class Panel {
  private signature = ''
  private rows = new Map<string, { set(v: ParamValue): void }>()
  private seedInput: HTMLInputElement
  private list: HTMLElement
  /** The name of the control that the user moves now. The panel does not change this control. */
  private active: string | null = null

  constructor(root: HTMLElement, private hooks: PanelHooks) {
    this.seedInput = el('input', { type: 'number', min: '0', step: '1', inputMode: 'numeric', title: 'The seed for all random values' })
    this.seedInput.setAttribute('aria-label', 'Seed')
    this.seedInput.addEventListener('change', () => this.hooks.onSeed(Math.max(0, Math.floor(Number(this.seedInput.value) || 0))))
    const step = (d: number) => () => this.hooks.onSeed(Math.max(0, Number(this.seedInput.value) + d))
    const prev = el('button', { className: 'btn', textContent: '◀', title: 'Previous seed', onclick: step(-1) })
    const next = el('button', { className: 'btn', textContent: '▶', title: 'Next seed', onclick: step(1) })
    const roll = el('button', {
      className: 'btn',
      textContent: 'New',
      title: 'A new random seed',
      onclick: () => this.hooks.onSeed(Math.floor(Math.random() * 100000)),
    })
    this.list = el('div')
    root.append(el('h2', { className: 'head', textContent: 'Seed' }), el('div', { className: 'seedrow' }, prev, this.seedInput, next, roll), el('h2', { className: 'head', textContent: 'Parameters' }), this.list)
  }

  /** Shows the parameters of the last good run. The controls stay in place if the set of parameters is the same. */
  sync(params: ParamInfo[], seed: number): void {
    if (document.activeElement !== this.seedInput) this.seedInput.value = String(seed)
    const signature = params.map((p) => [p.name, p.type, p.min, p.max, p.step, p.label].join('|')).join(';')
    if (signature !== this.signature) {
      this.signature = signature
      this.rows.clear()
      this.list.replaceChildren(...params.map((p) => this.makeRow(p)))
      if (params.length === 0) {
        this.list.append(el('p', { className: 'empty' }, 'This program has no parameters. Add a line such as ', el('code', { textContent: 'param lean = 40 in 0..90' }), '.'))
      }
    }
    for (const p of params) if (p.name !== this.active) this.rows.get(p.name)?.set(p.value)
  }

  private makeRow(p: ParamInfo): HTMLElement {
    const id = 'p-' + p.name
    const label = el('label', { htmlFor: id }, p.label)
    if (p.label !== p.name) label.append(el('small', { textContent: p.name }))
    const row = el('div', { className: 'row' }, label)
    const begin = () => (this.active = p.name)
    const end = () => (this.active = null)

    if (p.type === 'number' || p.type === 'int') {
      const range = el('input', { id, type: 'range', min: String(p.min), max: String(p.max), step: p.step > 0 ? String(p.step) : 'any' })
      const box = el('input', { type: 'number', step: p.step > 0 ? String(p.step) : 'any', inputMode: 'decimal' })
      box.setAttribute('aria-label', p.label + ' value')
      const send = (v: number, phase: Phase) => {
        const text = formatNumber(v, p)
        this.hooks.onParam(p.name, Number(text), text, phase)
        return text
      }
      range.addEventListener('input', () => {
        begin()
        box.value = send(Number(range.value), 'drag')
      })
      range.addEventListener('change', () => {
        box.value = send(Number(range.value), 'commit')
        end()
      })
      box.addEventListener('change', () => {
        const v = Number(box.value)
        if (Number.isFinite(v)) range.value = send(v, 'commit')
      })
      this.rows.set(p.name, {
        set: (v) => {
          range.value = String(v)
          if (document.activeElement !== box) box.value = formatNumber(v as number, p)
        },
      })
      row.append(range, box)
    } else if (p.type === 'color') {
      const pick = el('input', { id, type: 'color' })
      const box = el('input', { type: 'text', spellcheck: false, maxLength: 7 })
      box.setAttribute('aria-label', p.label + ' hex value')
      pick.addEventListener('input', () => {
        begin()
        box.value = pick.value
        this.hooks.onParam(p.name, pick.value, pick.value, 'drag')
      })
      pick.addEventListener('change', () => {
        this.hooks.onParam(p.name, pick.value, pick.value, 'commit')
        end()
      })
      box.addEventListener('change', () => {
        if (!/^#[0-9a-fA-F]{6}$/.test(box.value)) return
        pick.value = box.value
        this.hooks.onParam(p.name, box.value, box.value, 'commit')
      })
      this.rows.set(p.name, {
        set: (v) => {
          pick.value = String(v)
          if (document.activeElement !== box) box.value = String(v)
        },
      })
      row.append(pick, box)
    } else {
      const check = el('input', { id, type: 'checkbox' })
      check.addEventListener('change', () => this.hooks.onParam(p.name, check.checked, String(check.checked), 'commit'))
      this.rows.set(p.name, { set: (v) => (check.checked = Boolean(v)) })
      row.append(check)
    }
    return row
  }
}
