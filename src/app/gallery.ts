// The gallery: the creations of the user as small pictures. A creation has no
// name. The user knows it from its picture and from the time of its last use.

import type { Scene } from '../core/scene'
import { fitView, renderScene } from '../render/canvas'
import { ago, type Creation } from './creations'

/** The size of the small picture of a creation, in pixels. */
const THUMB = 240

/** Makes the small picture of a creation, as a data URL. Returns null if the browser cannot make it. */
export function makeThumb(scene: Scene): string | null {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = THUMB
    renderScene(canvas.getContext('2d')!, scene, fitView(scene.bounds, THUMB, THUMB, 0.06), THUMB, THUMB, 1)
    // JPEG works in all browsers, and the picture has a background, so it needs no transparency.
    return canvas.toDataURL('image/jpeg', 0.8)
  } catch {
    return null
  }
}

export interface GalleryHooks {
  /** The user selected a creation. */
  open(id: string): void
  /** The user removed a creation. */
  remove(id: string): void
  /** The user asked for a new creation. */
  create(): void
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  Object.assign(node, props)
  node.append(...kids)
  return node
}

export class Gallery {
  private grid = el('div', { className: 'creations' })

  constructor(
    private dialog: HTMLDialogElement,
    private hooks: GalleryHooks,
  ) {
    const close = el('button', { className: 'icon', textContent: '✕', title: 'Close', onclick: () => dialog.close() })
    close.setAttribute('aria-label', 'Close')
    const create = el('button', {
      className: 'btn primary',
      textContent: 'New creation',
      title: 'Start a new creation',
      onclick: () => {
        dialog.close()
        hooks.create()
      },
    })
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close()
    })
    dialog.replaceChildren(el('header', {}, el('h2', { textContent: 'My creations' }), el('span', { className: 'grow' }), create, close), this.grid)
  }

  /** Shows the creations. `current` is the id of the creation that is open. */
  show(items: Creation[], current: string | null): void {
    const now = Date.now()
    this.grid.replaceChildren(...items.map((item) => this.card(item, item.id === current, now)))
    if (items.length === 0) {
      this.grid.append(el('p', { className: 'creations-empty' }, 'You have no creations yet. When you change a program, sprig keeps it here. A creation has no name: you know it from its picture and its time.'))
    }
    if (!this.dialog.open) this.dialog.showModal()
  }

  private card(item: Creation, current: boolean, now: number): HTMLElement {
    // A creation with no picture shows the start of its code.
    const picture = item.thumb ? el('img', { src: item.thumb, alt: '' }) : el('pre', { textContent: item.source.trim().split('\n').slice(0, 9).join('\n') })
    const time = current ? 'Open now' : ago(item.accessed, now)
    const open = el(
      'button',
      {
        className: 'creation-open',
        title: `${current ? 'This creation is open now' : 'Open this creation'}. Last use: ${new Date(item.accessed).toLocaleString()}`,
        onclick: () => {
          this.dialog.close()
          this.hooks.open(item.id)
        },
      },
      picture,
      el('span', { textContent: time }),
    )
    open.setAttribute('aria-label', `Creation, ${time}`)
    // The first push asks. The second push removes the creation.
    const remove = el('button', { className: 'creation-remove', textContent: '✕', title: 'Remove this creation' })
    remove.setAttribute('aria-label', 'Remove this creation')
    remove.onclick = () => {
      if (!remove.classList.contains('sure')) {
        remove.classList.add('sure')
        remove.textContent = 'Remove?'
        remove.title = 'Push again to remove this creation. You cannot undo this.'
        return
      }
      this.hooks.remove(item.id)
    }
    remove.onblur = () => {
      remove.classList.remove('sure')
      remove.textContent = '✕'
      remove.title = 'Remove this creation'
    }
    return el('div', { className: current ? 'creation on' : 'creation' }, open, remove)
  }
}
