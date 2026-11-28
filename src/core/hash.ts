// Integer hashes. All randomness in sprig comes from these functions.
// The functions use only 32-bit integer operations, so each JavaScript engine gives the same result.

/** The final mix step of MurmurHash3. */
export function fmix32(h: number): number {
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** Adds one 32-bit value to a hash. */
export function hashCombine(h: number, x: number): number {
  let k = Math.imul(x | 0, 0xcc9e2d51)
  k = (k << 15) | (k >>> 17)
  k = Math.imul(k, 0x1b873593)
  h ^= k
  h = (h << 13) | (h >>> 19)
  h = (Math.imul(h, 5) + 0xe6546b64) | 0
  return fmix32(h)
}

export function hash4(a: number, b: number, c: number, d: number): number {
  return hashCombine(hashCombine(hashCombine(fmix32(a | 0), b), c), d)
}

/** FNV-1a hash of a string. */
export function hashString(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Maps a hash to a number from 0 (included) to 1 (not included). */
export function unit(h: number): number {
  return (h >>> 0) / 4294967296
}
