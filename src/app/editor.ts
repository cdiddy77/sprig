// The code editor (CodeMirror 6) with syntax colors and error marks for sprig.

import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, StreamLanguage, bracketMatching, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { lintGutter, setDiagnostics } from '@codemirror/lint'
import { Annotation, EditorState, Transaction } from '@codemirror/state'
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, hoverTooltip, keymap, lineNumbers } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { FUNCTION_NAMES } from '../core/eval'
import type { Diagnostic } from '../core/lang/ast'
import { BLOCK_WORDS, KEYWORDS } from '../core/lang/parser'
import { describeAt } from '../learn/help'
import { helpNodes } from './learn'

/** Where a change comes from. The app runs a `panel` change at once and a `user` change after a delay. */
export type Origin = 'user' | 'panel' | 'load' | 'quiet'

/** How the editor records a change: `history` makes an undo step, `drag` and `quiet` do not. */
export type WriteMode = 'history' | 'drag' | 'quiet'

const originNote = Annotation.define<Origin>()

const KEYWORD_SET = new Set([...KEYWORDS, ...BLOCK_WORDS, 'in', 'step', 'strength', 'fill', 'stroke', 'width'])
const BUILTIN_SET = new Set([...FUNCTION_NAMES, 'true', 'false', 'pi', 'golden', 'u', 'v'])

const language = StreamLanguage.define<null>({
  token(stream) {
    if (stream.eatSpace()) return null
    const before = stream.pos === 0 ? ' ' : stream.string[stream.pos - 1]
    if (/\s/.test(before) && stream.match('//')) {
      stream.skipToEnd()
      return 'comment'
    }
    if (stream.match(/^#[0-9a-fA-F]{3,8}\b/)) return 'atom'
    if (stream.match(/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/)) return 'number'
    if (stream.match(/^"[^"]*"?/)) return 'string'
    if (stream.match(/^@?[A-Z][a-z0-9_]*/)) return 'typeName'
    const word = stream.match(/^[a-z][A-Za-z0-9_]*/) as RegExpMatchArray | null
    if (word) {
      if (KEYWORD_SET.has(word[0])) return 'keyword'
      if (BUILTIN_SET.has(word[0])) return 'variableName.standard'
      return 'variableName'
    }
    if (stream.match('->')) return 'keyword'
    const c = stream.next()
    if (c === '[' || c === ']' || c === '{' || c === '}') return 'bracket'
    if (c === '(' || c === ')' || c === ',') return 'punctuation'
    return 'operator'
  },
  languageData: { commentTokens: { line: '//' } },
})

const colors = HighlightStyle.define([
  { tag: t.comment, color: '#6f8478', fontStyle: 'italic' },
  { tag: t.keyword, color: '#f0806f' },
  { tag: t.typeName, color: '#9fdcae', fontWeight: '600' },
  { tag: t.number, color: '#b9a6f9' },
  { tag: t.atom, color: '#f2c879' },
  { tag: t.string, color: '#c5d99a' },
  { tag: t.standard(t.variableName), color: '#7fc8d6' },
  { tag: t.variableName, color: '#dde8e0' },
  { tag: t.operator, color: '#e0a8c8' },
  { tag: t.bracket, color: '#f2c879', fontWeight: '600' },
  { tag: t.punctuation, color: '#8a9e93' },
])

const theme = EditorView.theme(
  {
    '&': { color: '#dde8e0', backgroundColor: '#111916' },
    '.cm-content': { caretColor: '#f0806f', padding: '10px 0' },
    '.cm-cursor': { borderLeftColor: '#f0806f' },
    '&.cm-focused': { outline: 'none' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: '#2c4338' },
    '.cm-gutters': { backgroundColor: '#111916', color: '#52655b', border: 'none' },
    '.cm-activeLine': { backgroundColor: '#161f1b' },
    '.cm-activeLineGutter': { backgroundColor: '#161f1b', color: '#8a9e93' },
    '.cm-matchingBracket': { backgroundColor: '#35503f', outline: 'none' },
    '.cm-tooltip': { backgroundColor: '#17211c', border: '1px solid #24332b', borderRadius: '6px' },
    '.cm-tooltip.cm-tooltip-hover': { maxWidth: '340px', padding: '6px 9px', fontFamily: 'system-ui, sans-serif', fontSize: '12.5px', lineHeight: '1.4' },
    '.cm-diagnostic': { fontFamily: 'system-ui, sans-serif', padding: '5px 8px' },
  },
  { dark: true },
)

export interface Editor {
  getDoc(): string
  /** Replaces the full text, for example when the user opens an example. */
  setDoc(text: string): void
  replace(from: number, to: number, text: string, mode: WriteMode): void
  /** The position of the cursor. */
  getCursor(): number
  /** Selects a range of the text and shows it. */
  select(from: number, to: number): void
  focus(): void
  setDiagnostics(diagnostics: Diagnostic[]): void
}

export interface EditorHooks {
  onChange(origin: Origin): void
  /** The cursor moved, or the text at the cursor changed. `pos` is the position of the cursor. */
  onCursor(pos: number): void
  /** The editor got the focus. */
  onFocus(): void
}

/** Shows the meaning of the symbol below the pointer. */
const hoverHelp = hoverTooltip((view, pos) => {
  const help = describeAt(view.state.doc.toString(), pos)
  if (!help) return null
  return {
    pos,
    above: true,
    create: () => {
      const dom = document.createElement('div')
      dom.className = 'help'
      dom.append(...helpNodes(help))
      return { dom }
    },
  }
})

export function createEditor(parent: HTMLElement, doc: string, hooks: EditorHooks): Editor {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        drawSelection(),
        history(),
        bracketMatching(),
        indentUnit.of('  '),
        language,
        syntaxHighlighting(colors),
        lintGutter(),
        // On a narrow screen, long lines wrap. A sideways scroll is hard to use with touch.
        window.matchMedia('(max-width: 760px)').matches ? EditorView.lineWrapping : [],
        theme,
        hoverHelp,
        EditorView.domEventHandlers({ focus: () => hooks.onFocus() }),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged || u.selectionSet) hooks.onCursor(u.state.selection.main.head)
          if (!u.docChanged) return
          let origin: Origin = 'user'
          for (const tr of u.transactions) origin = tr.annotation(originNote) ?? origin
          if (origin !== 'quiet') hooks.onChange(origin)
        }),
      ],
    }),
  })

  return {
    getDoc: () => view.state.doc.toString(),
    setDoc(text) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        annotations: originNote.of('load'),
        selection: { anchor: 0 },
        scrollIntoView: true,
      })
    },
    replace(from, to, text, mode) {
      const annotations: Annotation<unknown>[] = [originNote.of(mode === 'quiet' ? 'quiet' : 'panel')]
      if (mode !== 'history') annotations.push(Transaction.addToHistory.of(false))
      view.dispatch({ changes: { from, to, insert: text }, annotations })
    },
    getCursor: () => view.state.selection.main.head,
    select(from, to) {
      view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true })
    },
    focus: () => view.focus(),
    setDiagnostics(diagnostics) {
      const len = view.state.doc.length
      view.dispatch(
        setDiagnostics(
          view.state,
          diagnostics.map((d) => {
            const from = Math.min(d.from, len)
            return { from, to: Math.min(Math.max(d.to, from), len), severity: d.severity, message: d.message }
          }),
        ),
      )
    },
  }
}
