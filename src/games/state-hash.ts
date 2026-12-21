/** 32-bit FNV-1a, used for state hashes. */
export function fnv1a(data: ArrayLike<number>, h = 0x811c9dc5): number {
  for (let i = 0; i < data.length; i++) {
    h ^= data[i] & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
