import type { ParamValue } from '../core/resolve'
import type { RunResult } from '../core/run'
import type { Scene } from '../core/scene'

export type Request =
  | { kind: 'run'; source: string; overrides?: Record<string, ParamValue>; grow?: number; time?: number }
  | { kind: 'sheet'; source: string; overrides?: Record<string, ParamValue>; seeds: number[] }

export type Response = { kind: 'run'; result: RunResult } | { kind: 'sheet'; seeds: number[]; scenes: (Scene | null)[] }

export interface Envelope<T> {
  id: number
  body: T
}
