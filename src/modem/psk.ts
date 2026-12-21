import { INV_SQRT2, mapQpsk, PREAMBLE } from './codec';

import { BITS_PER_SYMBOL, type WireMode } from './params';

// Block signs distinguish the new preamble without a second bank of matched filters.
export const SYNC_BLOCK = 9;
export const SYNC_SIGNS = [1, 1, 1, -1, -1, 1, -1] as const;
export const ADAPTIVE_PREAMBLE = Int8Array.from(PREAMBLE, (v, i) => v * SYNC_SIGNS[Math.floor(i / SYNC_BLOCK)]);

const eight = Array.from({ length: 8 }, () => [0, 0] as [number, number]);
for (let phase = 0; phase < 8; phase++) {
  const angle = phase * Math.PI / 4;
  eight[phase ^ (phase >> 1)] = [Math.cos(angle), Math.sin(angle)];
}
const four: [number, number][] = [
  [INV_SQRT2, INV_SQRT2], [INV_SQRT2, -INV_SQRT2], [-INV_SQRT2, INV_SQRT2], [-INV_SQRT2, -INV_SQRT2],
];
export const POINTS: Record<WireMode, [number, number][]> = {
  bpsk: [[1, 0], [-1, 0]], 'bpsk-150': [[1, 0], [-1, 0]], legacy: four, qpsk: four,
  'qpsk-600': four, '8psk': eight, '8psk-600': eight,
};

export function mapPsk(bits: Uint8Array, mode: WireMode): Float32Array {
  const width = BITS_PER_SYMBOL[mode];
  if (width === 2) return mapQpsk(bits);
  const symbols = new Float32Array(2 * Math.ceil(bits.length / width));
  for (let bit = 0, dest = 0; bit < bits.length; bit += width, dest += 2) {
    let label = 0;
    for (let j = 0; j < width; j++) label = (label << 1) | (bits[bit + j] ?? 0);
    const point = POINTS[mode][label];
    symbols[dest] = point[0];
    symbols[dest + 1] = point[1];
  }
  return symbols;
}

/** Gray label for tracking, plus soft bit evidence for the decoder. Positive means zero. */
export function sliceSymbol(i: number, q: number, mode: WireMode, llr: Float32Array, at: number): number {
  if (BITS_PER_SYMBOL[mode] === 1) {
    llr[at] = i;
    return i >= 0 ? 0 : 1;
  }
  if (BITS_PER_SYMBOL[mode] === 2) {
    llr[at] = i;
    llr[at + 1] = q;
    return (i < 0 ? 2 : 0) + (q < 0 ? 1 : 0);
  }
  // Equal-energy points: maximizing the dot product minimizes squared distance.
  let best = -Infinity, nearest = 0;
  let zero0 = -Infinity, one0 = -Infinity, zero1 = -Infinity, one1 = -Infinity, zero2 = -Infinity, one2 = -Infinity;
  for (let label = 0; label < eight.length; label++) {
    const [x, y] = eight[label];
    const score = x * i + y * q;
    if (score > best) { best = score; nearest = label; }
    if (label & 4) one0 = Math.max(one0, score); else zero0 = Math.max(zero0, score);
    if (label & 2) one1 = Math.max(one1, score); else zero1 = Math.max(zero1, score);
    if (label & 1) one2 = Math.max(one2, score); else zero2 = Math.max(zero2, score);
  }
  llr[at] = zero0 - one0;
  llr[at + 1] = zero1 - one1;
  llr[at + 2] = zero2 - one2;
  return nearest;
}
