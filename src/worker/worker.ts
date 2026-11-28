// The worker. It runs the core, so a slow program does not freeze the page.

import { run } from '../core/run'
import type { Envelope, Request, Response } from './protocol'

const TIME_LIMIT = 2500

self.onmessage = (e: MessageEvent<Envelope<Request>>) => {
  const { id, body } = e.data
  let out: Response
  if (body.kind === 'run') {
    out = { kind: 'run', result: run(body.source, { overrides: body.overrides, grow: body.grow, time: body.time, timeLimit: TIME_LIMIT }) }
  } else {
    const scenes = body.seeds.map((seed) => run(body.source, { overrides: body.overrides, seed, timeLimit: TIME_LIMIT / 4 }).scene)
    out = { kind: 'sheet', seeds: body.seeds, scenes }
  }
  postMessage({ id, body: out } satisfies Envelope<Response>)
}
