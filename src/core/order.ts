// The paint order. The renderer paints the farthest part first.
//
// A sort by depth alone is wrong for flat parts that overlap like scales. For such a
// pair, the correct test is: on which side of one part's plane is the other part?
// This module starts with the depth order and then corrects it with that test.

export type V3 = [number, number, number]

export interface OrderItem {
  /** The mean depth. A larger value is nearer to the viewer. */
  z: number
  /** For a flat part: the center, the normal, and the box of the part in the picture. */
  plane?: { c: V3; n: V3; minX: number; minY: number; maxX: number; maxY: number }
}

const MAX_PLANES = 4000
const EDGE_ON = 0.05
const EPS = 1e-7

/** Returns the indexes of the items in paint order. */
export function paintOrder(items: OrderItem[]): number[] {
  const n = items.length
  const byDepth = items.map((_, i) => i).sort((a, b) => items[a].z - items[b].z || a - b)
  const flat = byDepth.filter((i) => items[i].plane)
  if (flat.length < 2 || flat.length > MAX_PLANES) return byDepth

  const rank = new Int32Array(n)
  byDepth.forEach((i, r) => (rank[i] = r))

  // Find each pair of flat parts whose boxes overlap, and decide which one is in front.
  const after: number[][] = []
  const waits = new Int32Array(n)
  const byX = flat.slice().sort((a, b) => items[a].plane!.minX - items[b].plane!.minX || a - b)
  for (let a = 0; a < byX.length; a++) {
    const i = byX[a]
    const p = items[i].plane!
    for (let b = a + 1; b < byX.length; b++) {
      const j = byX[b]
      const q = items[j].plane!
      if (q.minX > p.maxX) break
      if (q.minY > p.maxY || q.maxY < p.minY) continue
      const vote = inFront(p, q)
      if (vote === 0) continue
      const [first, second] = vote > 0 ? [i, j] : [j, i]
      ;(after[first] ??= []).push(second)
      waits[second]++
    }
  }

  // Paint in depth order, but a part must wait for each part that is behind it.
  const heap = new MinHeap()
  for (let i = 0; i < n; i++) if (waits[i] === 0) heap.push(rank[i])
  const out: number[] = []
  const done = new Uint8Array(n)
  let scan = 0
  while (out.length < n) {
    let r = heap.pop()
    if (r < 0) {
      // The tests disagree in a circle. Use the depth order for the next part.
      while (done[byDepth[scan]]) scan++
      r = scan
    }
    const i = byDepth[r]
    if (done[i]) continue
    done[i] = 1
    out.push(i)
    const list = after[i]
    if (list) for (const j of list) if (--waits[j] === 0 && !done[j]) heap.push(rank[j])
  }
  return out
}

/** Returns 1 if `q` is in front of `p`, -1 if `p` is in front of `q`, and 0 if the test cannot tell. */
function inFront(p: NonNullable<OrderItem['plane']>, q: NonNullable<OrderItem['plane']>): number {
  let vote = 0
  const dx = q.c[0] - p.c[0]
  const dy = q.c[1] - p.c[1]
  const dz = q.c[2] - p.c[2]
  if (Math.abs(p.n[2]) > EDGE_ON) {
    // The side of p's plane that has the center of q. The normal points to the viewer.
    const s = (dx * p.n[0] + dy * p.n[1] + dz * p.n[2]) * Math.sign(p.n[2])
    if (s > EPS) vote++
    else if (s < -EPS) vote--
  }
  if (Math.abs(q.n[2]) > EDGE_ON) {
    const s = -(dx * q.n[0] + dy * q.n[1] + dz * q.n[2]) * Math.sign(q.n[2])
    if (s > EPS) vote--
    else if (s < -EPS) vote++
  }
  return Math.sign(vote)
}

class MinHeap {
  private a: number[] = []
  push(v: number): void {
    const a = this.a
    let i = a.length
    a.push(v)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (a[parent] <= a[i]) break
      ;[a[parent], a[i]] = [a[i], a[parent]]
      i = parent
    }
  }
  /** Returns -1 if the heap is empty. */
  pop(): number {
    const a = this.a
    if (a.length === 0) return -1
    const top = a[0]
    const last = a.pop()!
    if (a.length > 0) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < a.length && a[l] < a[m]) m = l
        if (r < a.length && a[r] < a[m]) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }
}
