/** Root-raised-cosine impulse response; t in symbol periods. Peak (t=0) = 1 - b + 4b/pi. */
export function rrc(t: number, beta: number): number {
  if (Math.abs(t) < 1e-9) return 1 - beta + (4 * beta) / Math.PI;
  if (beta > 0 && Math.abs(Math.abs(t) - 1 / (4 * beta)) < 1e-9) {
    const a = Math.PI / (4 * beta);
    return (beta / Math.SQRT2) * ((1 + 2 / Math.PI) * Math.sin(a) + (1 - 2 / Math.PI) * Math.cos(a));
  }
  const num = Math.sin(Math.PI * t * (1 - beta)) + 4 * beta * t * Math.cos(Math.PI * t * (1 + beta));
  const den = Math.PI * t * (1 - (4 * beta * t) ** 2);
  return num / den;
}

/** Bring each finite pulse and its slope to zero before dropping the outer tap. */
export function shapedPulse(t: number, beta: number, span: number): number {
  const remaining = span / 2 - Math.abs(t);
  if (remaining <= 0) return 0;
  const window = remaining < 1 ? 0.5 - 0.5 * Math.cos(Math.PI * remaining) : 1;
  return rrc(t, beta) * window;
}

/** Tabulated RRC over [-span/2, span/2] symbols for fast linear-interpolated lookup. */
export class RrcTable {
  private readonly table: Float32Array;
  private readonly res: number;
  readonly half: number;
  constructor(beta: number, span: number, res = 512) {
    this.half = span / 2;
    this.res = res;
    const n = span * res + 1;
    this.table = new Float32Array(n + 1);
    for (let i = 0; i < n; i++) this.table[i] = shapedPulse(i / res - this.half, beta, span);
  }
  at(t: number): number {
    const x = (t + this.half) * this.res;
    if (x < 0 || x >= this.table.length - 2) return 0;
    const i = Math.floor(x);
    const f = x - i;
    return this.table[i] + (this.table[i + 1] - this.table[i]) * f;
  }
}

/** Windowed-sinc low-pass (Blackman), tau in input samples, cutoff as fraction of input rate. */
export function lowpassTap(tau: number, cutoffNorm: number, halfLen: number): number {
  if (Math.abs(tau) >= halfLen) return 0;
  const x = 2 * cutoffNorm * tau;
  const sinc = Math.abs(x) < 1e-12 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
  const w = 0.42 + 0.5 * Math.cos((Math.PI * tau) / halfLen) + 0.08 * Math.cos((2 * Math.PI * tau) / halfLen);
  return 2 * cutoffNorm * sinc * w;
}
