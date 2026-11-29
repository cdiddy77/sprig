// The creations of the user. A creation is a program that the user made or
// changed. The app keeps all creations in the storage of the browser. A creation
// has no name: the user knows it from its small picture and its time.
//
// Each operation reads the list, changes it, and writes it again. Thus two tabs
// of the app do not remove the creations of each other. This module has no DOM
// code, so a test can use it.

export interface Creation {
  id: string
  /** The program. */
  source: string
  /** The small picture, as a data URL. Null if the program had no picture yet. */
  thumb: string | null
  /** The time when the app made the creation, in milliseconds. */
  created: number
  /** The time when the user last opened or changed the creation, in milliseconds. */
  accessed: number
}

/** The storage that the list uses. `write` returns false if the storage has no room. */
export interface KeyValue {
  read(key: string): string | null
  write(key: string, value: string): boolean
}

const KEY = 'sprig.creations'

/** The program of a new creation. The app does not keep it until the user changes it. */
export const STARTER = `sprig 0.1
// A new creation.
// Change the code, move the slider, or add a ready part.

steps 7
param spread = 28 in 0..90 "Branch angle"

axiom: !(0.05) C(#a9d68f) A(1)
A(s) ->
  F(s)
  [ +(spread) A(s * 0.75) ]
  [ -(spread) A(s * 0.75) ]
`

const isCreation = (c: unknown): c is Creation => {
  const x = c as Creation
  return !!x && typeof x.id === 'string' && typeof x.source === 'string' && (x.thumb === null || typeof x.thumb === 'string') && typeof x.created === 'number' && typeof x.accessed === 'number'
}

export class Creations {
  private count = 0

  constructor(
    private store: KeyValue,
    private now: () => number = Date.now,
  ) {}

  private readAll(): Creation[] {
    try {
      const data = JSON.parse(this.store.read(KEY) ?? '[]')
      return Array.isArray(data) ? data.filter(isCreation) : []
    } catch {
      return []
    }
  }

  private writeAll(list: Creation[]): boolean {
    return this.store.write(KEY, JSON.stringify(list))
  }

  /** All creations. The creation that the user opened or changed last is first. */
  list(): Creation[] {
    return this.readAll().sort((a, b) => b.accessed - a.accessed || b.created - a.created)
  }

  get(id: string): Creation | null {
    return this.readAll().find((c) => c.id === id) ?? null
  }

  /**
   * Keeps the program of a creation, and sets its time to now. With `id` null,
   * this makes a new creation. But if a creation has the same program already,
   * that creation gets the program. With `thumb` null, the creation keeps the
   * picture that it has. Returns the id, or null if the storage has no room.
   */
  save(id: string | null, source: string, thumb: string | null): string | null {
    const list = this.readAll()
    const time = this.now()
    let item = (id !== null && list.find((c) => c.id === id)) || (id === null && list.find((c) => c.source === source)) || null
    if (!item) {
      // An id from a different tab can be gone. Then the program becomes a creation again.
      item = { id: id ?? `${time.toString(36)}-${(this.count++).toString(36)}${Math.random().toString(36).slice(2, 7)}`, source, thumb: null, created: time, accessed: time }
      list.push(item)
    }
    item.source = source
    item.thumb = thumb ?? item.thumb
    item.accessed = time
    return this.writeAll(list) ? item.id : null
  }

  /** Sets the time of a creation to now, because the user opened it. */
  touch(id: string): void {
    const list = this.readAll()
    const item = list.find((c) => c.id === id)
    if (!item) return
    item.accessed = this.now()
    this.writeAll(list)
  }

  remove(id: string): void {
    this.writeAll(this.readAll().filter((c) => c.id !== id))
  }
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`

/** The time of a creation in words, for example "5 minutes ago". After one week, this is the date. */
export function ago(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60000)
  if (minutes < 1) return 'a moment ago'
  if (minutes < 60) return plural(minutes, 'minute')
  if (minutes < 60 * 24) return plural(Math.floor(minutes / 60), 'hour')
  if (minutes < 60 * 24 * 7) return plural(Math.floor(minutes / (60 * 24)), 'day')
  return new Date(then).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
}
