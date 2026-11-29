// The list of creations in the storage of the browser.

import { describe, expect, it } from 'vitest'
import { Creations, STARTER, ago, type KeyValue } from '../src/app/creations'
import { FORMAT_WIDTH, format } from '../src/core/lang/format'
import { run } from '../src/core/run'

/** A storage in memory. `room` is the maximum number of characters. */
function memory(room = Infinity): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    read: (key) => data.get(key) ?? null,
    write: (key, value) => {
      if (value.length > room) return false
      data.set(key, value)
      return true
    },
  }
}

function setup(room?: number) {
  const store = memory(room)
  const clock = { now: 1000 }
  return { store, clock, list: new Creations(store, () => clock.now) }
}

describe('creations', () => {
  it('keeps a new creation, with its picture and its times', () => {
    const { list, clock } = setup()
    const id = list.save(null, 'axiom: F', 'data:a')!
    expect(list.get(id)).toEqual({ id, source: 'axiom: F', thumb: 'data:a', created: 1000, accessed: 1000 })
    clock.now = 5000
    expect(list.save(id, 'axiom: F F', 'data:b')).toBe(id)
    expect(list.get(id)).toEqual({ id, source: 'axiom: F F', thumb: 'data:b', created: 1000, accessed: 5000 })
    expect(list.list()).toHaveLength(1)
  })

  it('keeps the old picture when the new program has no picture', () => {
    const { list } = setup()
    const id = list.save(null, 'axiom: F', 'data:a')!
    list.save(id, 'axiom: [', null)
    expect(list.get(id)).toMatchObject({ source: 'axiom: [', thumb: 'data:a' })
  })

  it('gives a different id to each creation', () => {
    const { list } = setup()
    const ids = Array.from({ length: 50 }, (_, i) => list.save(null, `axiom: F(${i})`, null))
    expect(new Set(ids).size).toBe(50)
    expect(list.list()).toHaveLength(50)
  })

  it('does not make a second creation for the same program', () => {
    const { list, clock } = setup()
    const a = list.save(null, 'axiom: F', 'data:a')
    clock.now = 2000
    const b = list.save(null, 'axiom: F', null)
    expect(b).toBe(a)
    expect(list.list()).toEqual([{ id: a, source: 'axiom: F', thumb: 'data:a', created: 1000, accessed: 2000 }])
  })

  it('lists the creation that the user opened last first', () => {
    const { list, clock } = setup()
    const a = list.save(null, 'axiom: A', null)!
    clock.now = 2000
    const b = list.save(null, 'axiom: B', null)!
    clock.now = 3000
    const c = list.save(null, 'axiom: C', null)!
    expect(list.list().map((x) => x.id)).toEqual([c, b, a])
    clock.now = 4000
    list.touch(a)
    expect(list.list().map((x) => x.id)).toEqual([a, c, b])
    expect(list.get(a)!.accessed).toBe(4000)
    expect(list.get(a)!.created).toBe(1000)
  })

  it('removes a creation', () => {
    const { list } = setup()
    const a = list.save(null, 'axiom: A', null)!
    const b = list.save(null, 'axiom: B', null)!
    list.remove(a)
    expect(list.list().map((x) => x.id)).toEqual([b])
    expect(list.get(a)).toBeNull()
    list.remove('no such id')
    list.touch('no such id')
    expect(list.list()).toHaveLength(1)
  })

  it('makes the creation again if its id is gone, for example after a removal in a different tab', () => {
    const { list } = setup()
    const a = list.save(null, 'axiom: A', null)!
    list.remove(a)
    expect(list.save(a, 'axiom: A A', 'data:a')).toBe(a)
    expect(list.get(a)).toMatchObject({ source: 'axiom: A A', thumb: 'data:a' })
  })

  it('keeps the changes of two tabs', () => {
    const store = memory()
    const one = new Creations(store, () => 1000)
    const two = new Creations(store, () => 2000)
    const a = one.save(null, 'axiom: A', null)!
    const b = two.save(null, 'axiom: B', null)!
    one.save(a, 'axiom: A A', null)
    expect(two.list().map((x) => x.source).sort()).toEqual(['axiom: A A', 'axiom: B'])
    expect(one.get(b)).not.toBeNull()
  })

  it('returns null when the storage has no room, and keeps the old list', () => {
    const { list, store } = setup(200)
    const a = list.save(null, 'axiom: A', null)!
    const before = store.data.get('sprig.creations')
    expect(list.save(null, 'axiom: ' + 'F'.repeat(300), null)).toBeNull()
    expect(list.save(a, 'axiom: ' + 'F'.repeat(300), null)).toBeNull()
    expect(store.data.get('sprig.creations')).toBe(before)
    expect(list.get(a)!.source).toBe('axiom: A')
  })

  it('reads a damaged list as an empty list, and ignores a damaged item', () => {
    const { list, store } = setup()
    store.data.set('sprig.creations', '{not json')
    expect(list.list()).toEqual([])
    store.data.set('sprig.creations', '{"a":1}')
    expect(list.list()).toEqual([])
    const good = { id: 'x', source: 'axiom: F', thumb: null, created: 1, accessed: 2 }
    store.data.set('sprig.creations', JSON.stringify([good, { id: 'y' }, null, 7, { ...good, id: 3 }]))
    expect(list.list()).toEqual([good])
  })

  it('gives the time in words', () => {
    const min = 60000
    const now = Date.UTC(2026, 10, 29, 12)
    expect(ago(now, now)).toBe('a moment ago')
    expect(ago(now - 59000, now)).toBe('a moment ago')
    expect(ago(now + 5000, now)).toBe('a moment ago')
    expect(ago(now - min, now)).toBe('1 minute ago')
    expect(ago(now - 59 * min, now)).toBe('59 minutes ago')
    expect(ago(now - 60 * min, now)).toBe('1 hour ago')
    expect(ago(now - 23.9 * 60 * min, now)).toBe('23 hours ago')
    expect(ago(now - 24 * 60 * min, now)).toBe('1 day ago')
    expect(ago(now - 6.5 * 24 * 60 * min, now)).toBe('6 days ago')
    expect(ago(now - 30 * 24 * 60 * min, now)).toMatch(/^Oct (29|30), 2026$/)
  })

  it('has a start program that runs and that is in the standard layout', () => {
    const result = run(STARTER)
    expect(result.ok).toBe(true)
    expect(result.diagnostics).toEqual([])
    expect(result.params.map((p) => p.name)).toEqual(['spread'])
    expect(format(STARTER).text).toBe(STARTER)
    for (const line of STARTER.split('\n')) expect(line.length).toBeLessThanOrEqual(FORMAT_WIDTH)
  })
})
