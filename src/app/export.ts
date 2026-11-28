// Export of an animation: a video, or a ZIP file of PNG frames. The export makes
// each frame in full, one after the other, so it does not drop frames.

import type { ParamValue } from '../core/resolve'
import type { Bounds, Scene } from '../core/scene'
import { fitView, growthBounds, renderScene } from '../render/canvas'
import type { Envelope, Request, Response } from '../worker/protocol'
import { zipStore, type ZipEntry } from './zip'

export interface AnimationPlan {
  source: string
  overrides: Record<string, ParamValue>
  /** The number of growth steps of the full plant. */
  steps: number
  /** The growth speed, in steps for each second. */
  rate: number
  usesTime: boolean
  /** The area that the picture shows. It is the same for all frames. */
  bounds: Bounds
  /** The size of the picture in CSS pixels. */
  width: number
  height: number
}

export const FPS = 30
/** The time that the full plant stays on the screen at the end, in seconds. */
const HOLD = 1.2
/** The minimum length of an animation that uses `time`, in seconds. */
const MIN_MOTION = 6
/** The maximum size of the longest side of a frame, in pixels. */
const MAX_SIDE = 1440

export function frameCount(plan: AnimationPlan): number {
  const total = plan.steps / plan.rate + HOLD
  return Math.round((plan.usesTime ? Math.max(total, MIN_MOTION) : total) * FPS)
}

function frameAt(plan: AnimationPlan, i: number): { grow?: number; time: number } {
  const time = i / FPS
  const grow = time * plan.rate
  return grow >= plan.steps ? { time } : { grow, time }
}

/** A worker of its own for the export, so the export does not mix with the live picture. */
class SceneSource {
  private worker = new Worker(new URL('../worker/worker.ts', import.meta.url), { type: 'module' })
  private id = 0

  scene(req: Request): Promise<Scene | null> {
    return new Promise((resolve) => {
      const id = ++this.id
      const onMessage = (e: MessageEvent<Envelope<Response>>) => {
        if (e.data.id !== id) return
        this.worker.removeEventListener('message', onMessage)
        resolve(e.data.body.kind === 'run' ? e.data.body.result.scene : null)
      }
      this.worker.addEventListener('message', onMessage)
      this.worker.postMessage({ id, body: req } satisfies Envelope<Request>)
    })
  }

  close(): void {
    this.worker.terminate()
  }
}

type Progress = (done: number, total: number) => void

/** Draws each frame on one canvas, and calls `use` after each frame. */
async function eachFrame(
  plan: AnimationPlan,
  signal: AbortSignal,
  onProgress: Progress,
  begin: (canvas: HTMLCanvasElement) => void,
  use: (canvas: HTMLCanvasElement, i: number) => Promise<void>,
): Promise<void> {
  const scale = Math.min(2, MAX_SIDE / Math.max(plan.width, plan.height))
  const canvas = document.createElement('canvas')
  // Video encoders need a width and a height that are even numbers.
  canvas.width = 2 * Math.round((plan.width * scale) / 2)
  canvas.height = 2 * Math.round((plan.height * scale) / 2)
  const ctx = canvas.getContext('2d')!
  const source = new SceneSource()
  const total = frameCount(plan)
  try {
    for (let i = 0; i < total; i++) {
      if (signal.aborted) throw new DOMException('The export stopped.', 'AbortError')
      const at = frameAt(plan, i)
      const scene = await source.scene({ kind: 'run', source: plan.source, overrides: plan.overrides, ...at })
      if (scene) {
        // The same camera as on the screen: closer while the plant is small.
        const area = at.grow === undefined ? plan.bounds : growthBounds(scene.bounds, plan.bounds)
        renderScene(ctx, scene, fitView(area, plan.width, plan.height), plan.width, plan.height, canvas.width / plan.width)
      }
      if (i === 0) begin(canvas)
      await use(canvas, i)
      onProgress(i + 1, total)
    }
  } finally {
    source.close()
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Records a video. The recorder uses the clock of the computer, so the function
 * shows each frame for the time of one frame or longer. A slow frame makes that
 * part of the video slower, but no frame is lost.
 */
export async function exportVideo(plan: AnimationPlan, onProgress: Progress, signal: AbortSignal): Promise<{ blob: Blob; ext: string }> {
  const mime =
    typeof MediaRecorder === 'function'
      ? ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m))
      : undefined
  if (!mime) throw new Error('This browser cannot record a video. Use the PNG frames.')
  const chunks: Blob[] = []
  let recorder: MediaRecorder | undefined
  let pushFrame = () => {}
  let last = 0
  try {
    await eachFrame(
      plan,
      signal,
      onProgress,
      (canvas) => {
        // With a rate of 0, the stream gets a frame only when the code asks for one.
        const stream = canvas.captureStream(0)
        const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void }
        const legacy = stream as MediaStream & { requestFrame?: () => void }
        pushFrame = () => (track.requestFrame ? track.requestFrame() : legacy.requestFrame?.())
        recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 16_000_000 })
        recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)
        recorder.start()
      },
      async () => {
        const wait = last + 1000 / FPS - performance.now()
        if (wait > 0) await sleep(wait)
        pushFrame()
        last = performance.now()
      },
    )
    await sleep(1000 / FPS)
  } finally {
    if (recorder && recorder.state !== 'inactive') {
      const stopped = new Promise((resolve) => recorder!.addEventListener('stop', resolve, { once: true }))
      recorder.stop()
      await stopped
    }
  }
  return { blob: new Blob(chunks, { type: mime.split(';')[0] }), ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' }
}

/** Makes a ZIP file with one PNG file for each frame. */
export async function exportFrames(plan: AnimationPlan, onProgress: Progress, signal: AbortSignal): Promise<Blob> {
  const files: ZipEntry[] = []
  await eachFrame(
    plan,
    signal,
    onProgress,
    () => {},
    async (canvas, i) => {
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!png) throw new Error('The browser did not make the PNG file.')
      files.push({ name: `frame-${String(i + 1).padStart(4, '0')}.png`, data: new Uint8Array(await png.arrayBuffer()) })
    },
  )
  return zipStore(files)
}
