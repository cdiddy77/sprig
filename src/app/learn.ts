// The parts of the app that teach the language: the lesson panel, the help
// line below the editor, and the list of all symbols.

import { run } from '../core/run'
import { HELP_GROUPS, type Help } from '../learn/help'
import { LESSONS } from '../learn/lessons'
import { PARTS, insertPart, type Part } from '../learn/parts'
import { fitView, renderScene } from '../render/canvas'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  Object.assign(node, props)
  node.append(...kids)
  return node
}

/** Makes nodes from a text. The parts between backticks become `code` elements. */
export function inline(text: string): (Node | string)[] {
  return text.split('`').map((part, i) => (i % 2 === 1 ? el('code', { textContent: part }) : part))
}

/** Makes paragraphs and lists. A text that starts with `- ` is an item of a list. */
function blocks(texts: string[]): HTMLElement[] {
  const out: HTMLElement[] = []
  let list: HTMLUListElement | null = null
  for (const text of texts) {
    if (text.startsWith('- ')) {
      if (!list) out.push((list = el('ul')))
      list.append(el('li', {}, ...inline(text.slice(2))))
    } else {
      list = null
      out.push(el('p', {}, ...inline(text)))
    }
  }
  return out
}

/** The content of a help entry: the code, then the text. */
export function helpNodes(help: Help): Node[] {
  return [el('code', { className: 'help-head', textContent: help.head }), el('span', {}, ...inline(help.text))]
}

/** Makes the top line of a dialog, and lets a click on the area around the dialog close it. */
function sheetHeader(dialog: HTMLDialogElement, title: string): HTMLElement {
  const close = el('button', { className: 'icon', textContent: '✕', title: 'Close', onclick: () => dialog.close() })
  close.setAttribute('aria-label', 'Close')
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close()
  })
  return el('header', {}, el('h2', { textContent: title }), close)
}

// ---- the lesson panel ----

export interface LessonHooks {
  /** The user selected a lesson. */
  open(index: number): void
  /** The user closed the lessons. */
  close(): void
  /** Put the start program of the lesson in the editor. */
  reset(): void
  /** Put the answer of the lesson in the editor. */
  answer(): void
}

export class LessonPanel {
  private index = 0
  private pick: HTMLSelectElement
  private toggle: HTMLButtonElement
  private prev: HTMLButtonElement
  private next: HTMLButtonElement
  private body: HTMLElement
  private text: HTMLElement
  private task: HTMLElement
  private after: HTMLElement
  private forward: HTMLButtonElement

  constructor(private root: HTMLElement, private hooks: LessonHooks) {
    this.toggle = el('button', { className: 'icon', title: 'Show all of the lesson, or only the task', onclick: () => this.setCollapsed(!this.collapsed) })
    this.pick = el('select', { title: 'Select a lesson', onchange: () => this.hooks.open(Number(this.pick.value)) })
    this.pick.setAttribute('aria-label', 'Lesson')
    this.prev = el('button', { className: 'icon', textContent: '◀', title: 'The lesson before this one', onclick: () => this.hooks.open(this.index - 1) })
    this.next = el('button', { className: 'icon', textContent: '▶', title: 'The next lesson', onclick: () => this.hooks.open(this.index + 1) })
    const close = el('button', { className: 'icon', textContent: '✕', title: 'Close the lessons', onclick: () => this.hooks.close() })
    close.setAttribute('aria-label', 'Close the lessons')

    this.text = el('div', { className: 'lesson-text' })
    this.task = el('div', { className: 'task' })
    this.after = el('p', { className: 'after' })
    this.forward = el('button', { className: 'btn', onclick: () => (this.index + 1 < LESSONS.length ? this.hooks.open(this.index + 1) : this.hooks.close()) })
    const actions = el(
      'div',
      { className: 'lesson-actions' },
      el('button', { className: 'btn', textContent: 'Start again', title: 'Put the start program of this lesson in the editor', onclick: () => this.hooks.reset() }),
      el('button', { className: 'btn', textContent: 'Show the answer', onclick: () => this.hooks.answer() }),
      this.forward,
    )
    this.body = el('div', { className: 'lesson-body' }, this.text, this.task, this.after, actions)
    root.append(el('header', {}, this.toggle, this.pick, this.prev, this.next, close), this.body)
    this.setCollapsed(false)
  }

  get collapsed(): boolean {
    return this.root.classList.contains('collapsed')
  }

  /** In the collapsed state, the panel shows only its top line and the task. */
  setCollapsed(on: boolean): void {
    this.root.classList.toggle('collapsed', on)
    this.toggle.textContent = on ? '▸' : '▾'
    this.toggle.setAttribute('aria-expanded', String(!on))
    this.toggle.setAttribute('aria-label', on ? 'Show all of the lesson' : 'Show only the task')
  }

  get visible(): boolean {
    return !this.root.hidden
  }

  hide(): void {
    this.root.hidden = true
    document.body.classList.remove('lesson-open')
  }

  /** Shows a lesson. `done` has the ids of the lessons whose task is done. */
  show(index: number, done: ReadonlySet<string>): void {
    this.index = index
    const lesson = LESSONS[index]
    this.root.hidden = false
    // On a phone, the picture is smaller while a lesson is open. See the style sheet.
    document.body.classList.add('lesson-open')
    this.setCollapsed(false)
    this.text.replaceChildren(...blocks(lesson.text))
    this.after.replaceChildren(...inline(lesson.done))
    this.prev.disabled = index === 0
    this.next.disabled = index === LESSONS.length - 1
    this.forward.textContent = index === LESSONS.length - 1 ? 'Close the lessons' : 'Next lesson'
    this.body.scrollTop = 0
    this.setDone(done)
  }

  /** Updates the marks for the tasks that are done. */
  setDone(done: ReadonlySet<string>): void {
    const lesson = LESSONS[this.index]
    const isDone = done.has(lesson.id)
    this.pick.replaceChildren(...LESSONS.map((l, i) => new Option(`${i + 1}. ${l.title}${done.has(l.id) ? ' ✓' : ''}`, String(i), false, i === this.index)))
    this.task.classList.toggle('done', isDone)
    this.task.replaceChildren(el('strong', { textContent: isDone ? '✓ Done' : 'Task' }), el('span', {}, ...inline(lesson.task)))
    this.after.hidden = !isDone
    this.forward.classList.toggle('primary', isDone)
    this.next.classList.toggle('primary', isDone && !this.next.disabled)
  }
}

// ---- the help line and the list of symbols ----

/** Shows the help for the symbol at the cursor, or a short instruction. */
export function showHint(box: HTMLElement, help: Help | null): void {
  if (help) box.replaceChildren(...helpNodes(help))
  else box.replaceChildren(el('span', { className: 'muted', textContent: 'Put the cursor on a symbol to see its meaning.' }))
}

/** Fills the dialog that lists all symbols, statements, and functions. */
export function fillReference(dialog: HTMLDialogElement): void {
  const body = el('div', { className: 'ref-body' })
  for (const group of HELP_GROUPS) {
    const list = el('dl')
    for (const item of group.items) list.append(el('dt', {}, el('code', { textContent: item.head })), el('dd', {}, ...inline(item.text)))
    body.append(el('h3', { textContent: group.title }), list)
  }
  dialog.replaceChildren(sheetHeader(dialog, 'Symbols and functions'), body)
}

// ---- the ready parts ----

const THUMB = 72

/**
 * Makes the dialog that lists the ready parts. `pick` gets the part that the
 * user selects. Returns the function that opens the dialog.
 */
export function makeParts(dialog: HTMLDialogElement, pick: (part: Part) => void): () => void {
  const rows = PARTS.map((part) => {
    const canvas = el('canvas')
    const button = el(
      'button',
      {
        className: 'part',
        onclick: () => {
          dialog.close()
          pick(part)
        },
      },
      canvas,
      el('span', {}, el('strong', { textContent: part.title }), el('code', { textContent: part.call }), el('span', { className: 'about' }, ...inline(part.text))),
    )
    return { part, canvas, button }
  })
  const intro = el(
    'p',
    { className: 'parts-intro' },
    ...inline('Select a part. sprig writes its module at the cursor, its parameters with the other parameters, and its rule at the end of the program. The rule is plain code, so you can read it and change it.'),
  )
  dialog.replaceChildren(sheetHeader(dialog, 'Ready parts'), intro, el('div', { className: 'parts-list' }, ...rows.map((r) => r.button)))

  let drawn = false
  /** Draws the small picture of each part. Each picture is a program that has only that part. */
  const draw = () => {
    drawn = true
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    for (const { part, canvas } of rows) {
      const scene = run(insertPart('', 0, part).text).scene
      canvas.width = canvas.height = Math.round(THUMB * ratio)
      if (scene) renderScene(canvas.getContext('2d')!, scene, fitView(scene.bounds, THUMB, THUMB, 0.1), THUMB, THUMB, ratio)
    }
  }
  return () => {
    if (!drawn) draw()
    dialog.showModal()
  }
}
