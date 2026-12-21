import type { WireMode } from '../modem/params';

/**
 * Link layer abstraction: moves opaque byte frames between devices on one of
 * several frequency channels. Half-duplex: a device cannot hear anything while
 * it is transmitting. Implementations: AcousticLink (real modem), SimLink (tests).
 */
export interface Link {
  /** Channel 0 carries the host's broadcasts and the shared return path. */
  readonly numChannels: number;
  /** An assigned carrier may exceed the audio route's usable sample rate. */
  supportsChannel?(channel: number): boolean;
  /** Limit the occupied bandwidth when other seats have adjacent uplinks. */
  uplinkBaudLimit?(channel: number, guests: number): number;
  /** Max bytes per frame. */
  readonly mtu: number;
  /** The optional callback reports the waveform duration when playback starts. Resolves at the end. */
  send(frame: Uint8Array, channel: number, onStart?: (durationMs: number) => void, mode?: WireMode): Promise<void>;
  /** Choose which channels this device demodulates. */
  listen(channels: number[]): void;
  /** Called for every frame received intact (CRC ok). */
  onFrame: ((frame: Uint8Array, channel: number, mode?: WireMode) => void) | null;
  /** Carrier sense: is someone currently transmitting on this channel? */
  isBusy(channel: number): boolean;
  /** Estimated on-air time for a frame of this many bytes (ms). */
  airtimeMs(bytes: number, mode?: WireMode): number;
}

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms))),
};

/** Wake-up helper: wait(ms) resolves at the next notify() or after ms. */
export class Notifier {
  private waiters: (() => void)[] = [];
  constructor(private readonly clock: Clock) {}
  notify() {
    const w = this.waiters;
    this.waiters = [];
    for (const f of w) f();
  }
  wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const fin = () => {
        if (done) return;
        done = true;
        const index = this.waiters.indexOf(fin);
        if (index >= 0) this.waiters.splice(index, 1);
        resolve();
      };
      this.waiters.push(fin);
      void this.clock.sleep(ms).then(fin);
    });
  }
}
