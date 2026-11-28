import type { Color } from '../color'

/** A range of character offsets in the source text. */
export interface Span {
  from: number
  to: number
}

export interface Diagnostic {
  message: string
  from: number
  to: number
  severity: 'error' | 'warning'
}

/** An error that points at a place in the source text. */
export class SprigError extends Error {
  span: Span
  constructor(message: string, span: Span) {
    super(message)
    this.span = span
  }
}

export type Expr =
  | { t: 'num'; v: number; span: Span }
  | { t: 'color'; v: Color; span: Span }
  | { t: 'bool'; v: boolean; span: Span }
  | { t: 'str'; v: string; span: Span }
  | { t: 'var'; name: string; span: Span }
  | { t: 'un'; op: '-' | '!'; e: Expr; span: Span }
  | { t: 'bin'; op: string; l: Expr; r: Expr; site: number; span: Span }
  | CallExpr
  | { t: 'vec'; items: Expr[]; span: Span }

export interface CallExpr {
  t: 'call'
  name: string
  args: Expr[]
  named: { name: string; e: Expr }[]
  /** Identifies this call for the random functions. */
  site: number
  span: Span
}

/** One module in the axiom or in a successor, for example `F(len * 0.5)`. */
export interface ModuleExpr {
  name: string
  args: Expr[]
  span: Span
}

export interface ParamDecl {
  kind: 'param'
  name: string
  value: Expr
  min: Expr | null
  max: Expr | null
  step: Expr | null
  label: string | null
  span: Span
}

export interface ConstDecl {
  kind: 'const'
  name: string
  value: Expr
  span: Span
}

export interface PaletteDecl {
  kind: 'palette'
  name: string
  stops: { color: Expr; at: Expr | null }[]
  span: Span
}

export type Decl = ParamDecl | ConstDecl | PaletteDecl

export interface Alt {
  weight: Expr | null
  mods: ModuleExpr[]
}

export interface Production {
  name: string
  formals: string[]
  cond: Expr | null
  alts: Alt[]
  /** A stable identity: a hash of the name and the index among the productions with that name. */
  key: number
  span: Span
}

export interface ShapeDecl {
  name: string
  formals: string[]
  outline: CallExpr
  fill: Expr | null
  stroke: Expr | null
  strokeWidth: Expr | null
  span: Span
}

export interface Program {
  version: string | null
  seed: { value: number; span: Span } | null
  steps: Expr | null
  angle: Expr | null
  tropism: { dir: Expr; strength: Expr | null } | null
  background: Expr[]
  decls: Decl[]
  looks: { name: string; value: Expr; span: Span }[]
  axiom: ModuleExpr[] | null
  productions: Production[]
  shapes: Map<string, ShapeDecl>
}
