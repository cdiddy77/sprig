// Storage in the browser, links that carry a program, and file downloads.

const DRAFT = 'sprig.draft'
const BACKUP = 'sprig.backup'
const CURRENT = 'sprig.current'
const SETTINGS = 'sprig.settings'
const LESSONS = 'sprig.lessons'

export interface Settings {
  /** The time from a key press to a new picture, in milliseconds. */
  runDelay: number
  /** The time from a slider move to a change in the code, in milliseconds. 0 is "at once". */
  writeDelay: number
  /** True if a long line of code wraps. Null is the default: wrap on a narrow screen only. */
  wrap: boolean | null
  /** The part of the window width that the code gets, from 0 to 1. Null is the default width. */
  split: number | null
}

const DEFAULTS: Settings = { runDelay: 120, writeDelay: 0, wrap: null, split: null }

// A browser can refuse storage, for example in a private window. The app must work then too.
export function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** Returns false if the browser did not keep the value. The app continues without it. */
export function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // No storage: the app continues without it.
  }
}

/** The draft is the text in the editor. The app saves it a short time after each change. */
export const loadDraft = () => read(DRAFT)
export const saveDraft = (text: string) => write(DRAFT, text)

/** The id of the creation that is open. Null if the program in the editor is not a creation yet. */
export const loadCurrent = () => read(CURRENT)
export const saveCurrent = (id: string | null) => (id === null ? remove(CURRENT) : void write(CURRENT, id))

/** An old version of the app kept one program as "My last draft". This returns that program one time, then removes it. */
export function takeBackup(): string | null {
  const text = read(BACKUP)
  if (text !== null) remove(BACKUP)
  return text
}

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(read(SETTINGS) ?? '{}') }
  } catch {
    return { ...DEFAULTS }
  }
}

export const saveSettings = (s: Settings) => write(SETTINGS, JSON.stringify(s))

/** The place of the user in the lessons. */
export interface LessonState {
  /** The id of the lesson that is open, or null. */
  at: string | null
  /** The ids of the lessons whose task is done. */
  done: string[]
}

export function loadLessonState(): LessonState {
  try {
    const s = JSON.parse(read(LESSONS) ?? '{}')
    return { at: typeof s.at === 'string' ? s.at : null, done: Array.isArray(s.done) ? s.done.filter((x: unknown) => typeof x === 'string') : [] }
  } catch {
    return { at: null, done: [] }
  }
}

export const saveLessonState = (s: LessonState) => write(LESSONS, JSON.stringify(s))

// ---- links ----
// A link carries the program in the part after `#`. A browser does not send this
// part to the server. `z` is compressed text and `s` is plain text.

const toBase64Url = (bytes: Uint8Array) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const fromBase64Url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as TransformStream<Uint8Array, Uint8Array>))
  return new Uint8Array(await out.arrayBuffer())
}

export async function encodeLink(source: string): Promise<string> {
  const bytes = new TextEncoder().encode(source)
  let hash: string
  if (typeof CompressionStream === 'function') hash = 'z=' + toBase64Url(await pipe(bytes, new CompressionStream('deflate-raw')))
  else hash = 's=' + toBase64Url(bytes)
  return location.origin + location.pathname + '#' + hash
}

/** Reads the program from the link of the page. Returns null if the link has no program. */
export async function decodeLink(hash: string): Promise<string | null> {
  const m = /^#?([zs])=([A-Za-z0-9_-]+)$/.exec(hash)
  if (!m) return null
  try {
    const bytes = fromBase64Url(m[2])
    const plain = m[1] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes
    return new TextDecoder('utf-8', { fatal: true }).decode(plain)
  } catch {
    return null
  }
}

export function download(name: string, data: Blob | string, type = 'text/plain'): void {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
