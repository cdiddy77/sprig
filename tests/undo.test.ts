// The undo history of the program. These tests use the editor state with no view.

import { EditorState, Transaction, type TransactionSpec } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { UNDO_LEVELS, closeSpec, depths, loadSpec, originOf, redo, undo, undoHistory, writeSpec, type Origin, type WriteMode } from '../src/app/changes'

/** An editor with no view. It records the origin of each change, as the app does. It has its own clock. */
function makeDoc(text: string) {
  let state = EditorState.create({ doc: text, extensions: [undoHistory()] })
  const origins: Origin[] = []
  let clock = Date.now()
  const dispatch = (spec: TransactionSpec) => {
    const tr = state.update(spec, { annotations: Transaction.time.of(clock) })
    if (tr.docChanged) origins.push(originOf([tr]))
    state = tr.state
  }
  return {
    get text() {
      return state.doc.toString()
    },
    get depths() {
      return depths(state)
    },
    origins,
    /** Replaces the first match of `pattern`, as a slider or a seed button does. */
    write(pattern: RegExp, text: string, mode: WriteMode = 'step') {
      const m = pattern.exec(state.doc.toString())!
      dispatch(writeSpec(m.index, m.index + m[0].length, text, mode))
    },
    /** One full drag of a slider: the first value starts a step, each next value joins it, and the release closes it. */
    drag(pattern: RegExp, values: string[], pause = 16) {
      values.forEach((v, i) => {
        if (i > 0) clock += pause
        this.write(pattern, v, i === 0 ? 'start' : 'join')
      })
      dispatch(closeSpec())
    },
    type(text: string) {
      dispatch({ changes: { from: state.doc.length, insert: text }, userEvent: 'input.type' })
    },
    /** Lets time go by, in milliseconds. */
    wait(ms: number) {
      clock += ms
    },
    load: (text: string) => dispatch(loadSpec(state, text)),
    undo: () => undo({ state, dispatch: (tr) => dispatch(tr) }),
    redo: () => redo({ state, dispatch: (tr) => dispatch(tr) }),
  }
}

describe('undo and redo', () => {
  it('keeps a minimum of 100 steps', () => {
    expect(UNDO_LEVELS).toBe(100)
    const doc = makeDoc('seed 0\naxiom: F')
    for (let i = 1; i <= 150; i++) doc.write(/seed \d+/, `seed ${i}`)
    expect(doc.depths.undo).toBeGreaterThanOrEqual(100)
    for (let i = 1; i <= 100; i++) {
      expect(doc.undo()).toBe(true)
      expect(doc.text).toBe(`seed ${150 - i}\naxiom: F`)
    }
    expect(doc.depths.redo).toBe(100)
    for (let i = 1; i <= 100; i++) {
      expect(doc.redo()).toBe(true)
      expect(doc.text).toBe(`seed ${50 + i}\naxiom: F`)
    }
    expect(doc.redo()).toBe(false)
    expect(doc.depths.redo).toBe(0)
  })

  it('makes one step for each action of the app, also when two actions are near in time', () => {
    const doc = makeDoc('seed 1\naxiom: F')
    doc.write(/seed \d+/, 'seed 2')
    doc.write(/seed \d+/, 'seed 3')
    doc.write(/seed \d+/, 'seed 4')
    expect(doc.depths).toEqual({ undo: 3, redo: 0 })
    doc.undo()
    expect(doc.text).toBe('seed 3\naxiom: F')
    doc.undo()
    expect(doc.text).toBe('seed 2\naxiom: F')
    expect(doc.depths).toEqual({ undo: 1, redo: 2 })
  })

  it('makes one step for one drag of a slider', () => {
    const doc = makeDoc('param lean = 10 in 0..90\naxiom: +(lean) F')
    doc.write(/\d+/, '20')
    doc.drag(/\d+/, ['21', '25', '30', '38'])
    expect(doc.depths.undo).toBe(2)
    doc.undo()
    expect(doc.text).toBe('param lean = 20 in 0..90\naxiom: +(lean) F')
    doc.undo()
    expect(doc.text).toBe('param lean = 10 in 0..90\naxiom: +(lean) F')
    doc.redo()
    doc.redo()
    expect(doc.text).toBe('param lean = 38 in 0..90\naxiom: +(lean) F')
  })

  it('keeps a slow drag as one step', () => {
    const doc = makeDoc('param lean = 10 in 0..90')
    doc.drag(/\d+/, ['11', '12', '40', '41'], 3000)
    expect(doc.depths.undo).toBe(1)
    doc.undo()
    expect(doc.text).toBe('param lean = 10 in 0..90')
  })

  it('takes back many drags of the same slider, one drag for each step', () => {
    const doc = makeDoc('param lean = 0 in 0..90\nparam size = 1 in 0..9\naxiom: +(lean) F(size)')
    const want = [doc.text]
    for (let i = 1; i <= 12; i++) {
      doc.wait(50)
      // The values have different lengths, so the positions in the text change.
      if (i % 3 === 0) doc.drag(/size = [\d.]+/, [`size = ${i}`, `size = ${i}.25`, `size = ${i / 2}`])
      else doc.drag(/lean = \d+/, [`lean = ${i}`, `lean = ${i * 111}`, `lean = ${i * 7}`])
      want.push(doc.text)
    }
    expect(doc.depths.undo).toBe(12)
    for (let i = 11; i >= 0; i--) {
      doc.undo()
      expect(doc.text).toBe(want[i])
    }
    for (let i = 1; i <= 12; i++) {
      doc.redo()
      expect(doc.text).toBe(want[i])
    }
  })

  it('does not join a change after a drag to the step of the drag', () => {
    const doc = makeDoc('seed 1\nparam lean = 10 in 0..90')
    doc.drag(/lean = \d+/, ['lean = 11', 'lean = 12'])
    doc.write(/lean = \d+/, 'lean = 50')
    doc.write(/seed \d+/, 'seed 2')
    expect(doc.depths.undo).toBe(3)
    doc.undo()
    doc.undo()
    expect(doc.text).toBe('seed 1\nparam lean = 12 in 0..90')
  })

  it('joins the keys of a fast typist, and starts a new step after a pause', () => {
    const doc = makeDoc('axiom: F')
    for (const c of ' F F') {
      doc.wait(120)
      doc.type(c)
    }
    doc.wait(900)
    for (const c of ' [+F]') {
      doc.wait(120)
      doc.type(c)
    }
    expect(doc.depths.undo).toBe(2)
    doc.undo()
    expect(doc.text).toBe('axiom: F F F')
    doc.undo()
    expect(doc.text).toBe('axiom: F')
  })

  it('has the text from the keyboard, the panel, and a new program in one history', () => {
    const doc = makeDoc('seed 1\naxiom: F')
    doc.type(' F')
    doc.write(/seed \d+/, 'seed 7')
    doc.load('axiom: A\nA -> F A')
    doc.write(/F A/, 'F F A')
    expect(doc.depths.undo).toBe(4)
    doc.undo()
    expect(doc.text).toBe('axiom: A\nA -> F A')
    doc.undo()
    expect(doc.text).toBe('seed 7\naxiom: F F')
    doc.undo()
    expect(doc.text).toBe('seed 1\naxiom: F F')
    doc.undo()
    expect(doc.text).toBe('seed 1\naxiom: F')
    expect(doc.undo()).toBe(false)
    for (let i = 0; i < 4; i++) doc.redo()
    expect(doc.text).toBe('axiom: A\nA -> F F A')
  })

  it('removes the redo steps when the program gets a new change', () => {
    const doc = makeDoc('seed 1')
    doc.write(/\d+/, '2')
    doc.write(/\d+/, '3')
    doc.undo()
    expect(doc.depths).toEqual({ undo: 1, redo: 1 })
    doc.write(/\d+/, '9')
    expect(doc.depths).toEqual({ undo: 2, redo: 0 })
    expect(doc.redo()).toBe(false)
  })

  it('gives the origin of each change', () => {
    const doc = makeDoc('seed 1')
    doc.type(' ')
    doc.write(/\d+/, '2')
    doc.drag(/\d+/, ['3', '4'])
    doc.load('seed 5')
    doc.undo()
    doc.redo()
    expect(doc.origins).toEqual(['user', 'panel', 'panel', 'panel', 'load', 'undo', 'undo'])
  })
})
