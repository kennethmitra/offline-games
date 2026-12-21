/**
 * In-memory "air" for testing the session layer without audio: frames take
 * realistic airtime, overlapping frames on the same channel collide, a
 * transmitting device is deaf, and frames can be randomly lost.
 */
import { BITS_PER_SYMBOL, profileBaud, type WireMode } from '../modem/params';
import { Link } from './link';

interface Tx {
  from: SimLink;
  channel: number;
  start: number;
  end: number;
  frame: Uint8Array;
  interferers: Set<SimLink>;
}

export interface SimOptions {
  numChannels?: number;
  lossRate?: number;
  /** ms of airtime per byte, plus fixed overhead (defaults approximate the real modem). */
  msPerByte?: number;
  overheadMs?: number;
  rand?: () => number;
  hears?: (sender: SimLink, receiver: SimLink, channel: number) => boolean;
}

export class SimAir {
  readonly links: SimLink[] = [];
  readonly numChannels: number;
  lossRate: number;
  readonly msPerByte: number;
  readonly overheadMs: number;
  private active: Tx[] = [];
  private rand: () => number;
  private hears: NonNullable<SimOptions['hears']>;
  /** Stats */
  sent = 0;
  collisions = 0;
  lost = 0;
  constructor(o: SimOptions = {}) {
    this.numChannels = o.numChannels ?? 4;
    this.lossRate = o.lossRate ?? 0;
    this.msPerByte = o.msPerByte ?? 27;
    this.overheadMs = o.overheadMs ?? 520;
    this.rand = o.rand ?? Math.random;
    this.hears = o.hears ?? (() => true);
  }
  createLink(name = `n${this.links.length}`): SimLink {
    const l = new SimLink(this, name);
    this.links.push(l);
    return l;
  }
  airtime(bytes: number, mode: WireMode = 'legacy') {
    return (this.overheadMs + (mode === 'legacy' ? 0 : 125) + bytes * this.msPerByte * 2 / BITS_PER_SYMBOL[mode]) * 300 / profileBaud(mode);
  }
  busy(channel: number, except: SimLink): boolean {
    const now = Date.now();
    // carrier sense only works after ~150 ms of a frame (detection latency)
    return except.listening.has(channel) && this.active.some(t => t.channel === channel && t.from !== except
      && this.hears(t.from, except, channel) && now >= t.start + 150 && now < t.end);
  }
  transmit(from: SimLink, frame: Uint8Array, channel: number, mode: WireMode = 'legacy'): Promise<void> {
    const start = Date.now();
    const dur = this.airtime(frame.length, mode);
    const tx: Tx = { from, channel, start, end: start + dur, frame, interferers: new Set() };
    for (const t of this.active) {
      if (t.channel === channel && t.end > start) {
        t.interferers.add(from);
        tx.interferers.add(t.from);
      }
    }
    this.active.push(tx);
    this.sent++;
    return new Promise((resolve) => {
      setTimeout(() => {
        this.active = this.active.filter((t) => t !== tx);
        let collided = false;
        for (const l of this.links) {
          if (l === from || !l.listening.has(channel) || !this.hears(from, l, channel)) continue;
          // receiver was transmitting at any point during this frame -> deaf
          if (l.txUntil > tx.start || l.transmitting) continue;
          if ([...tx.interferers].some(other => this.hears(other, l, channel))) {
            collided = true;
            continue;
          }
          if (this.rand() < this.lossRate) {
            this.lost++;
            continue;
          }
          const copy = tx.frame.slice();
          // small decode latency
          setTimeout(() => l.onFrame?.(copy, channel, mode), 30);
        }
        if (collided) this.collisions++;
        resolve();
      }, dur);
    });
  }
}

export class SimLink implements Link {
  readonly mtu = 255;
  onFrame: Link['onFrame'] = null;
  listening = new Set<number>();
  transmitting = false;
  txUntil = 0;
  log: string[] = [];
  constructor(
    private readonly air: SimAir,
    readonly name: string,
  ) {}
  get numChannels() {
    return this.air.numChannels;
  }
  async send(frame: Uint8Array, channel: number, onStart?: (durationMs: number) => void, mode: WireMode = 'legacy'): Promise<void> {
    if (this.transmitting) throw new Error(`${this.name}: already transmitting`);
    this.transmitting = true;
    try {
      const playing = this.air.transmit(this, frame, channel, mode);
      onStart?.(this.airtimeMs(frame.length, mode));
      await playing;
    } finally {
      this.transmitting = false;
      this.txUntil = Date.now();
    }
  }
  listen(channels: number[]) {
    this.listening = new Set(channels);
  }
  isBusy(channel: number): boolean {
    return this.air.busy(channel, this);
  }
  airtimeMs(bytes: number, mode?: WireMode): number {
    return this.air.airtime(bytes, mode);
  }
}
