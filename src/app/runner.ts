// The link from the page to the worker. Only the newest request matters: if the
// worker is busy, a new request replaces the request that waits.

import type { Envelope, Request, Response } from '../worker/protocol'

const STUCK_MS = 5000

export class Runner {
  private worker!: Worker
  private current: { id: number; req: Request; at: number } | null = null
  private waiting: Request | null = null
  private nextId = 1

  constructor(
    private onResult: (res: Response, req: Request, ms: number) => void,
    private onStuck: (req: Request) => void,
  ) {
    this.spawn()
    setInterval(() => this.watch(), 500)
  }

  private spawn(): void {
    this.worker = new Worker(new URL('../worker/worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (e: MessageEvent<Envelope<Response>>) => {
      const cur = this.current
      if (!cur || e.data.id !== cur.id) return
      this.current = null
      this.onResult(e.data.body, cur.req, performance.now() - cur.at)
      this.next()
    }
  }

  request(req: Request): void {
    this.waiting = req
    if (!this.current) this.next()
  }

  private next(): void {
    const req = this.waiting
    if (!req) return
    this.waiting = null
    this.current = { id: this.nextId++, req, at: performance.now() }
    this.worker.postMessage({ id: this.current.id, body: req } satisfies Envelope<Request>)
  }

  /** Stops a worker that does not answer, and starts a new one. */
  private watch(): void {
    const cur = this.current
    if (!cur || performance.now() - cur.at < STUCK_MS) return
    this.worker.terminate()
    this.current = null
    this.spawn()
    this.onStuck(cur.req)
    this.next()
  }
}
