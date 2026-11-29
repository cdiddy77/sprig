// The changes that the app makes to the code, and the undo history.
//
// The code is the only record of a program: a slider, the seed buttons, and the
// formatter all write to the code. Thus the undo history of the code is the
// undo history of the full program. This module has no view, so a test can use it.
//
// All changes go into the history. A change that is not in the history can
// damage an older step that changed the same text.

import { history, isolateHistory, redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
import { Annotation, StateField, Transaction, type EditorState, type Extension, type TransactionSpec } from '@codemirror/state'

/** The history keeps a minimum of this number of undo steps. */
export const UNDO_LEVELS = 100

/** Text from the keyboard joins the step before it if the pause between the keys is shorter than this, in milliseconds. */
const TYPING_PAUSE = 500

/**
 * Where a change comes from. The app runs a `user` change after a delay and each
 * other change at once. `undo` is an undo step or a redo step.
 */
export type Origin = 'user' | 'panel' | 'load' | 'undo'

/**
 * How the history records a change by the app.
 * `step`: the change is one undo step.
 * `start`: the change starts a step that more changes can join, for example a drag of a slider.
 * `join`: the change joins the step before it.
 */
export type WriteMode = 'step' | 'start' | 'join'

export const originNote = Annotation.define<Origin>()
const joinNote = Annotation.define<boolean>()

/** The time of the last change that went into the history. */
const lastChange = StateField.define<number>({
  create: () => 0,
  update: (value, tr) => (tr.docChanged && tr.annotation(Transaction.addToHistory) !== false ? (tr.annotation(Transaction.time) ?? value) : value),
})

/** The undo history. */
export const undoHistory = (): Extension => [
  lastChange,
  history({
    minDepth: UNDO_LEVELS,
    // The library joins two changes only when the time between them is shorter than this delay.
    // A drag can be long, so the delay is one day, and `joinToEvent` makes the decision.
    // The delay must stay smaller than the time of the clock: the library closes a step with a time of 0.
    newGroupDelay: 24 * 60 * 60 * 1000,
    joinToEvent: (tr, adjacent) => tr.annotation(joinNote) === true || (adjacent && (tr.annotation(Transaction.time) ?? 0) - tr.startState.field(lastChange) < TYPING_PAUSE),
  }),
]

/** A change of a part of the text by the app, for example from a slider. */
export function writeSpec(from: number, to: number, text: string, mode: WriteMode): TransactionSpec {
  const annotations: Annotation<unknown>[] = [originNote.of('panel')]
  if (mode === 'join') annotations.push(joinNote.of(true))
  else annotations.push(isolateHistory.of(mode === 'step' ? 'full' : 'before'))
  return { changes: { from, to, insert: text }, annotations }
}

/** Closes the step that is open. The next change starts a new step. */
export const closeSpec = (): TransactionSpec => ({ annotations: isolateHistory.of('full') })

/** A new program in the editor, for example an example or a lesson. This is one undo step. */
export function loadSpec(state: EditorState, text: string): TransactionSpec {
  return {
    changes: { from: 0, to: state.doc.length, insert: text },
    annotations: [originNote.of('load'), isolateHistory.of('full')],
    selection: { anchor: 0 },
    scrollIntoView: true,
  }
}

/** The origin of a group of transactions. */
export function originOf(transactions: readonly Transaction[]): Origin {
  let origin: Origin = 'user'
  for (const tr of transactions) origin = tr.annotation(originNote) ?? (tr.isUserEvent('undo') || tr.isUserEvent('redo') ? 'undo' : origin)
  return origin
}

/** The number of steps that the user can undo and redo now. */
export const depths = (state: EditorState) => ({ undo: undoDepth(state), redo: redoDepth(state) })

export { redo, undo }
