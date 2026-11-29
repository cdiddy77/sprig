// The divider between the code and the picture. The user drags it to change
// the width of the code. The style sheet keeps a minimum width for the code and
// for the picture, so this module reads the result back from the layout.

/** One push of an arrow key moves the divider by this part of the window width. */
const KEY_STEP = 0.02

/**
 * Connects the divider. `initial` is the part of the width that the code gets,
 * from 0 to 1, or null for the default width. `onChange` gets the new value
 * when a drag ends, or null when the user selects the default width again.
 */
export function makeSplit(app: HTMLElement, bar: HTMLElement, code: HTMLElement, initial: number | null, onChange: (split: number | null) => void): void {
  /** The part of the width that the code has on the screen now. */
  const actual = () => code.getBoundingClientRect().width / Math.max(1, app.getBoundingClientRect().width)
  const showValue = () => bar.setAttribute('aria-valuenow', String(Math.round(actual() * 100)))

  function set(split: number | null): void {
    if (split === null) {
      app.classList.remove('split-set')
      app.style.removeProperty('--split')
    } else {
      app.style.setProperty('--split', String(Math.max(0, Math.min(1, split))))
      app.classList.add('split-set')
    }
    showValue()
  }

  /** Saves the width that the layout permits, not the position that the user asked for. */
  const save = () => onChange(app.classList.contains('split-set') ? Math.round(actual() * 10000) / 10000 : null)

  let dragging = false
  /** The distance from the pointer to the left edge of the divider when the drag starts. */
  let grip = 0

  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    bar.setPointerCapture(e.pointerId)
    dragging = true
    grip = e.clientX - bar.getBoundingClientRect().left
    document.body.classList.add('split-drag')
  })
  bar.addEventListener('pointermove', (e) => {
    if (!dragging) return
    const box = app.getBoundingClientRect()
    set((e.clientX - grip - box.left) / Math.max(1, box.width))
  })
  const end = () => {
    if (!dragging) return
    dragging = false
    document.body.classList.remove('split-drag')
    if (app.classList.contains('split-set')) set(actual())
    save()
  }
  bar.addEventListener('pointerup', end)
  bar.addEventListener('pointercancel', end)
  bar.addEventListener('lostpointercapture', end)

  const reset = () => {
    set(null)
    save()
  }
  bar.addEventListener('dblclick', reset)
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') set(actual() + (e.key === 'ArrowLeft' ? -KEY_STEP : KEY_STEP))
    else if (e.key === 'Home') set(0)
    else if (e.key === 'End') set(1)
    else if (e.key === 'Enter') return e.preventDefault(), reset()
    else return
    e.preventDefault()
    set(actual())
    save()
  })

  window.addEventListener('resize', showValue)
  set(typeof initial === 'number' && Number.isFinite(initial) ? initial : null)
}
