import { Demodulator, type DemodOptions, type FrameResult } from './demodulator';
import { BAUDS, profileBaud, type ModemParams } from './params';

/** A complete burst (including its protected profile header) uses one baud.
 * The short preamble can be acquired at any rate without a preceding handshake. */
export class RateReceiver {
  private readonly banks: Demodulator[];
  private readonly base: Demodulator;
  onFrame: ((frame: FrameResult) => void) | null = null;

  constructor(sampleRate: number, params: ModemParams, options: Partial<DemodOptions> = {}) {
    this.banks = BAUDS.map(rate => {
      const baud = params.baud * rate / 300;
      const demod = new Demodulator(sampleRate, { ...params, baud }, options);
      demod.onFrame = frame => {
        // An unverified header has no usable profile. Allow only the primary
        // acquisition bank to report those misses to the diagnostic display.
        if (frame.error === 'header' ? rate !== 300 : baud !== profileBaud(frame.mode, params.baud)) return;
        this.onFrame?.(frame);
      };
      return demod;
    });
    this.base = this.banks[BAUDS.indexOf(300)];
  }

  push(samples: Float32Array) { for (const bank of this.banks) bank.push(samples); }
  resetFrame() { for (const bank of this.banks) bank.resetFrame(); }
  get busy() { return this.banks.some(bank => bank.busy); }
  get active() {
    return this.banks.find(bank => bank.receiveState === 'payload')
      ?? this.banks.find(bank => bank.receiveState === 'header')
      ?? this.base;
  }
}
