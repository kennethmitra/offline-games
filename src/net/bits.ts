/** Bit-level packing (FT8/JS8-style structured packing). MSB-first. */
export class BitWriter {
  private bytes: number[] = [];
  private acc = 0;
  private n = 0;
  /** Write the low `bits` bits of `v` (bits <= 32). */
  write(v: number, bits: number): this {
    for (let i = bits - 1; i >= 0; i--) {
      this.acc = (this.acc << 1) | (Math.floor(v / 2 ** i) & 1);
      this.n++;
      if (this.n === 8) {
        this.bytes.push(this.acc);
        this.acc = 0;
        this.n = 0;
      }
    }
    return this;
  }
  writeBytes(b: Uint8Array): this {
    for (const x of b) this.write(x, 8);
    return this;
  }
  get bitLength(): number {
    return this.bytes.length * 8 + this.n;
  }
  finish(): Uint8Array {
    const out = [...this.bytes];
    if (this.n > 0) out.push(this.acc << (8 - this.n));
    return Uint8Array.from(out);
  }
}

export class BitReader {
  private pos = 0;
  constructor(private readonly buf: Uint8Array) {}
  get remainingBits(): number {
    return this.buf.length * 8 - this.pos;
  }
  read(bits: number): number {
    if (bits > this.remainingBits) throw new RangeError('read past end');
    let v = 0;
    for (let i = 0; i < bits; i++) {
      const byte = this.buf[this.pos >> 3];
      v = v * 2 + ((byte >> (7 - (this.pos & 7))) & 1);
      this.pos++;
    }
    return v;
  }
  readBytes(n: number): Uint8Array {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = this.read(8);
    return out;
  }
}

export { fnv1a } from '../games/state-hash';
