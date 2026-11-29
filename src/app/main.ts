// The app. This module connects the editor, the worker, the picture, the
// parameter panel, the seed sheet, and the timeline.

import './style.css'
import { FORMAT_WIDTH, format, mapPosition } from '../core/lang/format'
import { parse } from '../core/lang/parser'
import type { ParamDecl } from '../core/lang/ast'
import type { ParamValue } from '../core/resolve'
import type { RunResult } from '../core/run'
import type { Bounds } from '../core/scene'
import { growthBounds } from '../render/canvas'
import { toSvg } from '../render/svg'
import type { Request, Response } from '../worker/protocol'
import { describeAt } from '../learn/help'
import { LESSONS, stripComments } from '../learn/lessons'
import { insertPart } from '../learn/parts'
import { createEditor, type Origin } from './editor'
import { exportFrames, exportVideo, type AnimationPlan } from './export'
import { LessonPanel, fillReference, inline, makeParts, showHint } from './learn'
import { Panel, type Phase } from './panel'
import { Runner } from './runner'
import { SeedSheet } from './seeds'
import { makeSplit } from './split'
import { decodeLink, download, encodeLink, loadBackup, loadDraft, loadLessonState, loadSettings, saveBackup, saveDraft, saveLessonState, saveSettings } from './storage'
import { Viewport } from './viewport'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

// ---- examples ----

const files = import.meta.glob('../../examples/*.sprig', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const examples = Object.entries(files)
  .map(([path, source]) => ({
    id: path.split('/').pop()!.replace('.sprig', ''),
    source,
    // The title is the first sentence of the first comment. A period in a number does not end it.
    title: /^\/\/\s*(.+?)(?:\.\s|\.?$)/m.exec(source)?.[1] ?? path,
  }))
  .sort((a, b) => Number(b.id === 'bromeliad') - Number(a.id === 'bromeliad') || a.title.localeCompare(b.title))
/** True if the text is an example or a lesson program with no change. Then the app does not keep a copy of it. */
const isExample = (text: string) => examples.some((e) => e.source === text) || LESSONS.some((l) => l.start === text || l.answer === text)

/** The time for the growth of the full plant at speed 1, in seconds. */
const GROWTH_SECONDS = 6
/** With the loop on, the full plant stays for this time before the growth starts again. */
const HOLD_MS = 1000

async function main(): Promise<void> {
  const settings = loadSettings()
  const linked = await decodeLink(location.hash)
  const draft = loadDraft()
  if (linked !== null) {
    // A link replaces the draft. Keep the draft, so the user does not lose work.
    if (draft && draft !== linked && !isExample(draft)) saveBackup(draft)
    history.replaceState(null, '', location.pathname + location.search)
  }

  // ---- state ----

  /** The last run with no error. */
  let good: RunResult | null = null
  let seed = 1
  /** The bounds and the step count of the full plant. The picture keeps these bounds during an animation. */
  let fullBounds: Bounds | null = null
  let fullSteps = 0
  /** The program and the values that `fullBounds` and `fullSteps` are for. */
  let fullKey = ''
  /** True if the program reads `time`. */
  let usesTime = false
  /** The growth time on the screen, in derivation steps. Null is the full plant. */
  let growT: number | null = null
  /** The value of `time` in the program, in seconds. */
  let clock = 0
  let playing = false
  let loop = false
  let speed = 1
  let lastTick = 0
  let heldAt = 0
  let frame = 0
  let exporting: AbortController | null = null
  let hasMarks = false
  let runTimer = 0
  let saveTimer = 0
  let sheetTimer = 0
  let writeTimer = 0
  let toastTimer = 0
  let sheetKey = ''
  let sheetStarted = false
  /** Values from the panel that are not in the code yet. Only in use when the write delay is not 0. */
  let overrides: Record<string, ParamValue> = {}
  const pending = new Map<string, string>()
  /** The name of the parameter that the user drags now. The changes of one drag are one undo step. */
  let drag: string | null = null
  /** True while a slider writes to the code. Each other change to the code ends the step of the drag. */
  let sliderWrite = false
  /** The lesson that is open, as an index of `LESSONS`. Null if the lessons are closed. */
  let lessonAt: number | null = null
  let pointerDown = false
  window.addEventListener('pointerdown', () => (pointerDown = true), true)
  window.addEventListener('pointerup', () => (pointerDown = false), true)
  window.addEventListener('pointercancel', () => (pointerDown = false), true)
  const lessonState = loadLessonState()
  const lessonsDone = new Set(lessonState.done)

  // ---- parts ----

  const stage = $('stage')
  const errorBox = $('error')
  const stepsInput = $<HTMLInputElement>('steps')
  const playButton = $('play')
  const loopButton = $('loop')
  const menu = $<HTMLDetailsElement>('menu')
  const select = $<HTMLSelectElement>('examples')

  const hint = $('hint')
  const reference = $<HTMLDialogElement>('reference')
  const phone = window.matchMedia('(max-width: 760px)')
  const lessons = new LessonPanel($('lesson'), {
    open: openLesson,
    close: closeLessons,
    reset: () => lessonAt !== null && replaceAll(LESSONS[lessonAt].start),
    answer: () => lessonAt !== null && replaceAll(LESSONS[lessonAt].answer),
  })
  const editor = createEditor(
    $('editor'),
    linked ?? draft ?? examples[0].source,
    {
      onChange: onDocChange,
      onCursor: (pos) => showHint(hint, describeAt(editor.getDoc(), pos)),
      onFocus: makeRoom,
      onFormat: formatCode,
      onHistory: showHistory,
    },
    settings.wrap ?? phone.matches,
  )
  showHint(hint, null)
  fillReference(reference)
  $('hint-all').onclick = () => reference.showModal()
  const openParts = makeParts($<HTMLDialogElement>('parts'), (part) => {
    const ins = insertPart(editor.getDoc(), editor.getCursor(), part)
    replaceAll(ins.text)
    editor.select(ins.from, ins.to)
    // On a phone, the focus opens the keyboard, and the keyboard hides the picture.
    if (!phone.matches) editor.focus()
    toast(ins.note)
  })
  $('part-add').onclick = openParts
  const viewport = new Viewport($<HTMLCanvasElement>('canvas'), (moved) => ($('fit').hidden = !moved))
  const panel = new Panel($('controls'), { onParam, onSeed })
  const sheet = new SeedSheet($('seeds'), onSeed, () => requestSheet())
  const runner = new Runner(onResult, onStuck)
  const sheetRunner = new Runner(onSheetResult, () => {})

  // ---- run ----

  const keyOf = (req: Extract<Request, { kind: 'run' }>) => JSON.stringify(req.overrides ?? {}) + req.source

  function onDocChange(origin: Origin): void {
    if (!sliderWrite) drag = null
    // The number of steps can be different now, so show the full plant.
    growT = null
    if (playing && !usesTime) stopPlay()
    clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => saveDraft(editor.getDoc()), 400)
    clearTimeout(runTimer)
    // A change from the keyboard waits a short time. A change from the panel runs at once.
    if (origin === 'user') runTimer = window.setTimeout(requestRun, settings.runDelay)
    else requestRun()
  }

  function requestRun(): void {
    clearTimeout(runTimer)
    const req: Request = { kind: 'run', source: editor.getDoc() }
    if (Object.keys(overrides).length) req.overrides = { ...overrides }
    if (growT !== null) req.grow = growT
    if (clock > 0) req.time = clock
    runner.request(req)
  }

  function onResult(res: Response, req: Request, ms: number): void {
    if (res.kind !== 'run' || req.kind !== 'run') return
    const r = res.result
    const fresh = req.source === editor.getDoc()
    if (r.ok && r.scene) {
      usesTime = r.usesTime
      // Keep the bounds of the first full picture of a program. Then the picture
      // does not move when the plant grows or sways.
      if (req.grow === undefined && fullKey !== keyOf(req)) {
        fullKey = keyOf(req)
        fullBounds = r.scene.bounds
        fullSteps = r.steps
      }
      good = r
      seed = r.seed
      // While the plant grows, the camera starts closer and moves out.
      const area = fullBounds ?? r.scene.bounds
      viewport.setScene(r.scene, req.grow === undefined ? area : growthBounds(r.scene.bounds, area))
      panel.sync(r.params, r.seed)
      if (!sheetStarted) {
        sheetStarted = true
        sheet.startFrom(r.seed)
      }
      sheet.setCurrent(r.seed)
      stage.classList.remove('stale')
      errorBox.hidden = true
      if (fresh && hasMarks) {
        editor.setDiagnostics([])
        hasMarks = false
      }
      showTime()
      if (fresh && req.grow === undefined) checkTask(req.source, r)
      $('status').textContent = `${r.stats.modules.toLocaleString('en-US')} modules · ${r.stats.prims.toLocaleString('en-US')} parts · ${ms.toFixed(ms < 10 ? 1 : 0)} ms`
      if (req.grow === undefined) scheduleSheet()
    } else if (fresh) {
      editor.setDiagnostics(r.diagnostics)
      hasMarks = true
      showError(r.diagnostics[0]?.message ?? 'The program has an error.', r.diagnostics[0]?.from, r.diagnostics.length)
    }
  }

  function showError(message: string, from?: number, count = 1): void {
    // The last good picture stays on the screen, but dimmed.
    stage.classList.add('stale')
    const line = from === undefined ? '' : `Line ${editor.getDoc().slice(0, from).split('\n').length}: `
    errorBox.textContent = line + message + (count > 1 ? ` (and ${count - 1} more)` : '')
    errorBox.hidden = false
  }

  function onStuck(): void {
    stopPlay()
    showError('The program took too long, and sprig stopped it. Make `steps` smaller.')
  }

  // ---- parameters: the panel writes to the code ----

  function findParam(name: string): ParamDecl | undefined {
    return parse(editor.getDoc()).program.decls.find((d): d is ParamDecl => d.kind === 'param' && d.name === name)
  }

  function onParam(name: string, value: ParamValue, text: string, phase: Phase): void {
    if (settings.writeDelay > 0 && phase === 'drag') {
      // Show the picture at once, and write the code after the delay.
      overrides[name] = value
      pending.set(name, text)
      requestRun()
      clearTimeout(writeTimer)
      writeTimer = window.setTimeout(flushPending, settings.writeDelay)
      return
    }
    flushPending()
    writeParam(name, text, phase)
  }

  function flushPending(): void {
    clearTimeout(writeTimer)
    for (const [name, text] of pending) {
      delete overrides[name]
      writeParam(name, text, 'drag')
    }
    pending.clear()
  }

  function writeParam(name: string, text: string, phase: Phase): void {
    const decl = findParam(name)
    if (!decl) return toast(`The code has no parameter with the name "${name}".`)
    const span = decl.value.span
    const changed = editor.getDoc().slice(span.from, span.to) !== text
    // All the values of one drag go into one undo step. The first value starts the step, and each next value joins it.
    const dragged = drag === name
    sliderWrite = true
    if (changed) editor.replace(span.from, span.to, text, dragged ? 'join' : phase === 'drag' ? 'start' : 'step')
    if (phase === 'drag') {
      if (changed) drag = name
    } else {
      if (dragged) editor.closeStep()
      drag = null
    }
    sliderWrite = false
  }

  function onSeed(next: number): void {
    const doc = editor.getDoc()
    const text = String(Math.max(0, Math.floor(next)))
    const decl = parse(doc).program.seed
    if (decl) {
      if (doc.slice(decl.span.from, decl.span.to) !== text) editor.replace(decl.span.from, decl.span.to, text, 'step')
    } else {
      // The program has no `seed` line. Add one, after the version line if there is one.
      const at = /^\s*sprig[^\n]*\n/.exec(doc)?.[0].length ?? 0
      editor.replace(at, at, `seed ${text}\n`, 'step')
    }
  }

  // ---- the timeline: growth and motion ----
  //
  // Two values change during an animation. `growT` is the growth time in steps.
  // `clock` is the value of `time` in the program, in seconds.

  /** The growth speed at speed 1, in steps for each second. */
  const growthRate = () => Math.max(1, Math.min(40, fullSteps / GROWTH_SECONDS))

  function showTime(): void {
    const at = growT === null ? fullSteps : Math.min(growT, fullSteps)
    stepsInput.max = String(Math.max(1, fullSteps))
    // Do not move the slider while the user holds it.
    if (playing || document.activeElement !== stepsInput) stepsInput.value = String(at)
    $('steplabel').textContent = `step ${growT === null ? fullSteps : at.toFixed(1)} / ${fullSteps}`
  }

  function tick(now: number): void {
    if (!playing) return
    const dt = Math.min(0.1, (now - lastTick) / 1000) * speed
    lastTick = now
    clock += dt
    let changed = usesTime
    if (growT !== null) {
      growT += dt * growthRate()
      changed = true
      if (growT >= fullSteps) {
        growT = null
        heldAt = now
      }
    } else if (loop) {
      if (now - heldAt > HOLD_MS) {
        growT = 0
        changed = true
      }
    } else if (!usesTime) {
      // The plant is full, and nothing moves.
      return stopPlay()
    }
    if (changed) requestRun()
    frame = requestAnimationFrame(tick)
  }

  function startPlay(): void {
    if (!good || playing || exporting) return
    playing = true
    lastTick = heldAt = performance.now()
    // If the plant is full and nothing moves with the time, show the growth again.
    if (growT === null && !usesTime && fullSteps > 0) growT = 0
    playButton.textContent = '❚❚'
    playButton.setAttribute('aria-label', 'Pause')
    frame = requestAnimationFrame(tick)
  }

  function stopPlay(): void {
    if (!playing) return
    playing = false
    cancelAnimationFrame(frame)
    playButton.textContent = '▶'
    playButton.setAttribute('aria-label', 'Play')
  }

  playButton.onclick = () => (playing ? stopPlay() : startPlay())
  stepsInput.oninput = () => {
    stopPlay()
    const v = Number(stepsInput.value)
    growT = v >= fullSteps ? null : v
    showTime()
    requestRun()
  }
  loopButton.onclick = () => {
    loop = !loop
    loopButton.setAttribute('aria-pressed', String(loop))
  }
  $<HTMLSelectElement>('speed').onchange = (e) => (speed = Number((e.target as HTMLSelectElement).value) || 1)

  async function exportAnimation(kind: 'video' | 'frames'): Promise<void> {
    if (!good || !fullBounds || exporting) return
    stopPlay()
    const plan: AnimationPlan = {
      source: editor.getDoc(),
      overrides: { ...overrides },
      steps: fullSteps,
      rate: growthRate() * speed,
      usesTime,
      bounds: fullBounds,
      ...viewport.size,
    }
    const abort = (exporting = new AbortController())
    const label = kind === 'video' ? 'Video' : 'PNG frames'
    const onProgress = (done: number, total: number) => ($('progress-text').textContent = `${label}: frame ${done} of ${total}`)
    onProgress(0, 0)
    $('progress').hidden = false
    try {
      if (kind === 'video') {
        const { blob, ext } = await exportVideo(plan, onProgress, abort.signal)
        download(`sprig-seed${seed}.${ext}`, blob)
      } else {
        download(`sprig-seed${seed}-frames.zip`, await exportFrames(plan, onProgress, abort.signal))
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast((e as Error).message)
    } finally {
      $('progress').hidden = true
      exporting = null
    }
  }
  $('progress-stop').onclick = () => exporting?.abort()

  // ---- seed sheet ----

  function requestSheet(): void {
    if (!good || !sheet.visible) return
    const source = editor.getDoc()
    const seeds = sheet.seeds
    const key = JSON.stringify([source, overrides, seeds])
    if (key === sheetKey) return
    sheetKey = key
    sheetRunner.request({ kind: 'sheet', source, overrides: { ...overrides }, seeds })
  }

  function scheduleSheet(): void {
    clearTimeout(sheetTimer)
    sheetTimer = window.setTimeout(requestSheet, 300)
  }

  function onSheetResult(res: Response): void {
    if (res.kind === 'sheet') sheet.show(res.seeds, res.scenes)
  }

  // ---- documents ----

  /** Puts a program in the editor. With `keep`, the app saves the old program as "My last draft". */
  function loadDoc(text: string, keep = true): void {
    const current = editor.getDoc()
    if (current === text) return
    if (keep && !isExample(current)) {
      saveBackup(current)
      fillExamples()
    }
    stopPlay()
    clock = 0
    overrides = {}
    pending.clear()
    drag = null
    sheetStarted = false
    viewport.reset()
    editor.setDoc(text)
  }

  function fillExamples(): void {
    select.replaceChildren(new Option('Examples…', '', true, true), ...examples.map((e) => new Option(e.title, e.id)))
    if (loadBackup()) select.append(new Option('My last draft', '#backup'))
  }

  select.onchange = () => {
    const text = select.value === '#backup' ? loadBackup() : examples.find((e) => e.id === select.value)?.source
    if (text) leaveLessons(text)
    select.value = ''
  }

  // ---- lessons ----

  /**
   * On a phone, the keyboard leaves little room. When the user starts to edit,
   * show only the task of the lesson. Wait until the finger is up: a layout that
   * moves below the finger would select text.
   */
  function makeRoom(): void {
    if (!phone.matches || !lessons.visible || lessons.collapsed) return
    if (pointerDown) window.addEventListener('pointerup', () => lessons.setCollapsed(true), { once: true })
    else lessons.setCollapsed(true)
  }

  //
  // A lesson puts a small program in the editor and gives one task. The app
  // examines each good run, and it marks the task as done when the program does it.

  function saveLessons(): void {
    saveLessonState({ at: lessonAt === null ? null : LESSONS[lessonAt].id, done: [...lessonsDone] })
  }

  function openLesson(index: number): void {
    const lesson = LESSONS[Math.max(0, Math.min(LESSONS.length - 1, index))]
    // The code of a lesson is an exercise. Only keep a copy of the program from before the lessons.
    loadDoc(lesson.start, lessonAt === null)
    lessonAt = LESSONS.indexOf(lesson)
    lessons.show(lessonAt, lessonsDone)
    document.body.dataset.tab = 'code'
    saveLessons()
  }

  function closeLessons(): void {
    lessonAt = null
    lessons.hide()
    saveLessons()
  }

  /** Opens a program that is not a lesson. */
  function leaveLessons(text: string): void {
    const inLesson = lessonAt !== null
    if (inLesson) closeLessons()
    loadDoc(text, !inLesson)
  }

  /** Opens the lesson that the user was in, or the first lesson that is not done. */
  function resumeLessons(): void {
    if (lessonAt !== null) return lessons.setCollapsed(false)
    const saved = LESSONS.findIndex((l) => l.id === lessonState.at)
    const todo = LESSONS.findIndex((l) => !lessonsDone.has(l.id))
    openLesson(saved >= 0 ? saved : Math.max(0, todo))
  }

  /** Replaces the full program as one undo step. */
  function replaceAll(text: string): void {
    if (editor.getDoc() !== text) editor.replace(0, editor.getDoc().length, text, 'step')
  }

  function checkTask(source: string, result: RunResult): void {
    if (lessonAt === null) return
    const lesson = LESSONS[lessonAt]
    if (lessonsDone.has(lesson.id) || !lesson.check(stripComments(source), result)) return
    lessonsDone.add(lesson.id)
    lessons.setDone(lessonsDone)
    saveLessons()
  }

  $('learn').onclick = resumeLessons

  // ---- undo and redo ----
  //
  // The code is the only record of the program. A slider, a seed button, the
  // formatter, a ready part, and a new example all write to the code. Thus one
  // history has all the changes, and the keys work in all parts of the app.

  function showHistory(undo: number, redo: number): void {
    for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-history]')) {
      button.disabled = (button.dataset.history === 'undo' ? undo : redo) === 0
    }
  }

  /** Takes back the last change to the program, or does it again. */
  function stepHistory(kind: 'undo' | 'redo'): void {
    // A value from the panel that is not in the code yet goes into the code first.
    flushPending()
    drag = null
    const done = kind === 'undo' ? editor.undo() : editor.redo()
    if (!done) toast(kind === 'undo' ? 'There is no change to undo.' : 'There is no change to redo.')
  }

  const mac = /Mac|iPhone|iPad/.test(navigator.platform)
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-history]')) {
    const kind = button.dataset.history as 'undo' | 'redo'
    const keys = kind === 'undo' ? (mac ? '⌘Z' : 'Ctrl+Z') : mac ? '⇧⌘Z' : 'Ctrl+Y'
    button.title = `${kind === 'undo' ? 'Undo the last change to the program' : 'Redo the change that you took back'} (${keys})`
    button.onclick = () => stepHistory(kind)
  }

  /** True if the element is a field for text. The browser has its own undo for the text in a field. */
  const isTextField = (el: Element) => el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['range', 'checkbox', 'color', 'button', 'file'].includes(el.type))

  // The editor has these keys when it has the focus. This makes them work in the other parts of the app.
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey)) return
    const key = e.key.toLowerCase()
    const kind = key === 'z' ? (e.shiftKey ? 'redo' : 'undo') : key === 'y' && !e.shiftKey ? 'redo' : null
    const target = e.target as Element
    if (!kind || target.closest('.cm-editor') || document.querySelector('dialog[open]')) return
    if (isTextField(target)) {
      // A field in the panel writes to the code, so the history of the program is correct there.
      if (!target.closest('#side')) return
      ;(target as HTMLElement).blur()
    }
    e.preventDefault()
    stepHistory(kind)
  })

  // ---- the layout of the code ----

  /** Writes the code in the standard layout, as one undo step. The picture does not change. */
  function formatCode(): void {
    const before = editor.getDoc()
    let result
    try {
      result = format(before)
    } catch {
      return toast('The formatter cannot read this code. The code has no change.')
    }
    if (!result.ok) return toast('The formatter cannot read this code. The code has no change.')
    const long = result.long
    const note = long ? ` ${long} ${long > 1 ? 'lines are' : 'line is'} longer than ${FORMAT_WIDTH} characters. The formatter cannot divide ${long > 1 ? 'them' : 'it'}.` : ''
    if (result.text === before) return toast('The code is in the standard layout already.' + note)
    const cursor = mapPosition(before, result.text, editor.getCursor())
    replaceAll(result.text)
    editor.select(cursor, cursor)
    toast('The code is in the standard layout now.' + note)
  }

  function showWrap(on: boolean): void {
    $('wrap').setAttribute('aria-pressed', String(on))
    $('menu-wrap').textContent = `Wrap long lines: ${on ? 'on' : 'off'}`
  }

  function toggleWrap(): void {
    settings.wrap = !(settings.wrap ?? phone.matches)
    saveSettings(settings)
    editor.setWrap(settings.wrap)
    showWrap(settings.wrap)
  }

  makeSplit($('app'), $('split'), $('code'), settings.split, (split) => {
    settings.split = split
    saveSettings(settings)
  })

  $('format').onclick = formatCode
  $('wrap').onclick = toggleWrap
  showWrap(settings.wrap ?? phone.matches)

  $<HTMLInputElement>('file').onchange = async (e) => {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    if (file) leaveLessons(await file.text())
    input.value = ''
  }

  // ---- menu, share, export ----

  function toast(message: string): void {
    const box = $('toast')
    box.replaceChildren(...inline(message))
    box.hidden = false
    clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => (box.hidden = true), Math.max(2600, message.length * 60))
  }

  $('share').onclick = async () => {
    const url = await encodeLink(editor.getDoc())
    try {
      await navigator.clipboard.writeText(url)
      toast('The link is on the clipboard.')
    } catch {
      history.replaceState(null, '', url)
      toast('The link is in the address bar.')
    }
  }

  menu.addEventListener('click', async (e) => {
    const act = (e.target as HTMLElement).closest('button')?.dataset.act
    if (!act) return
    menu.open = false
    const name = `sprig-seed${seed}`
    if (act === 'png2' || act === 'png4') {
      const blob = await viewport.toPng(act === 'png2' ? 2 : 4)
      if (blob) download(name + '.png', blob)
    } else if (act === 'svg' && good?.scene) {
      const { width, height } = viewport.size
      download(name + '.svg', toSvg(good.scene, { width: Math.round(width), height: Math.round(height) }), 'image/svg+xml')
    } else if (act === 'video' || act === 'frames') {
      await exportAnimation(act)
    } else if (act === 'open') {
      $('file').click()
    } else if (act === 'save') {
      download('plant.sprig', editor.getDoc())
    } else if (act === 'format') {
      formatCode()
    } else if (act === 'wrap') {
      toggleWrap()
    } else if (act === 'lessons') {
      resumeLessons()
    } else if (act === 'parts') {
      openParts()
    } else if (act === 'reference') {
      reference.showModal()
    }
  })
  document.addEventListener('pointerdown', (e) => {
    if (menu.open && !menu.contains(e.target as Node)) menu.open = false
  })

  const bindSetting = (id: string, key: 'runDelay' | 'writeDelay') => {
    const input = $<HTMLInputElement>(id)
    input.value = String(settings[key])
    input.onchange = () => {
      settings[key] = Math.max(0, Math.min(2000, Math.round(Number(input.value) || 0)))
      input.value = String(settings[key])
      saveSettings(settings)
    }
  }
  bindSetting('set-run', 'runDelay')
  bindSetting('set-write', 'writeDelay')

  // ---- tabs (phone layout) ----

  for (const button of $('tabs').querySelectorAll<HTMLButtonElement>('button[data-tab]')) {
    button.onclick = () => {
      document.body.dataset.tab = button.dataset.tab
      requestSheet()
    }
  }
  // The picture has two sizes on a phone. The small size leaves more room for the lesson and the code.
  const pictureSize = $('picture-size')
  pictureSize.onclick = () => {
    const small = document.body.classList.toggle('small-picture')
    pictureSize.textContent = small ? '▾' : '▴'
    pictureSize.setAttribute('aria-pressed', String(small))
    pictureSize.setAttribute('aria-label', small ? 'Make the picture large' : 'Make the picture small')
  }
  window.addEventListener('resize', scheduleSheet)
  $('fit').onclick = () => viewport.reset()

  fillExamples()
  // After a reload, the user is in the same lesson, with the same code.
  const savedLesson = LESSONS.findIndex((l) => l.id === lessonState.at)
  if (savedLesson >= 0 && linked === null && draft !== null) {
    lessonAt = savedLesson
    lessons.show(savedLesson, lessonsDone)
    document.body.dataset.tab = 'code'
  } else if (lessonState.at !== null) {
    saveLessons()
  }
  requestRun()
}

main()
