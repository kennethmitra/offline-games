/**
 * Radio: the single owner of the microphone/speaker. Runs one demodulator per
 * active carrier frequency on the shared mic stream, and transmits payloads on
 * a chosen carrier. The table test and game sessions both use this radio.
 */
import { AudioIO } from '../audio/audio-io';
import type { Demodulator, FrameResult } from '../modem/demodulator';
import { RateReceiver } from '../modem/rate-receiver';
import { loadPayloadCodec, type PayloadCodec } from '../transport/payload-codec';
import { modulate } from '../modem/modulator';
import { assertCarrierFits, ModemParams, type WireMode } from '../modem/params';
import { loadRadioSettings, RadioSettings, saveRadioSettings } from '../settings';

export type FrameListener = (f: FrameResult, carrierHz: number) => void;

export class Radio {
  settings: RadioSettings = loadRadioSettings();
  io: AudioIO | null = null;
  /** Peak-hold mic level (linear RMS). */
  level = 0;
  private demods = new Map<number, RateReceiver>();
  private codec: PayloadCodec | null = null;
  private carriers: number[] = [];
  private listeners = new Set<FrameListener>();
  private txListeners = new Set<(tx: boolean) => void>();
  private starting: Promise<void> | null = null;
  onInterrupted: (() => void) | null = null;

  get started(): boolean {
    return !!this.io?.ctx && !this.starting;
  }
  get transmitting(): boolean {
    return !!this.io?.transmitting;
  }
  get sampleRate(): number {
    return this.io?.sampleRate ?? 48000;
  }

  /** Must be called from a user gesture the first time. */
  start(): Promise<void> {
    if (this.started) return Promise.resolve();
    if (!this.starting) {
      this.starting = (async () => {
        const io = new AudioIO(this.settings.audio);
        this.io = io;
        io.onInterrupted = () => this.onInterrupted?.();
        io.onSamples = (x) => {
          let s = 0;
          for (let i = 0; i < x.length; i++) s += x[i] * x[i];
          this.level = Math.max(Math.sqrt(s / x.length), this.level * 0.95);
          for (const d of this.demods.values()) d.push(x);
        };
        io.onTxState = (tx) => {
          if (!tx) for (const d of this.demods.values()) d.resetFrame();
          for (const l of this.txListeners) l(tx);
        };
        try {
          const [, codec] = await Promise.all([io.start(), loadPayloadCodec()]);
          this.codec = codec;
          this.validateCarrier(this.settings.modem.carrierHz);
          this.rebuild();
        } catch (e) {
          if (this.io === io) {
            this.io = null;
            await io.stop();
          }
          throw e;
        } finally {
          if (!this.io || this.io === io) this.starting = null;
        }
      })();
    }
    return this.starting;
  }

  async stop() {
    const io = this.io;
    this.io = null;
    this.starting = null;
    this.demods.clear();
    this.carriers = [];
    this.level = 0;
    if (io) {
      io.onTxState = null;
      io.onSamples = null;
      io.onInterrupted = null;
      await io.stop();
    }
  }

  onFrame(l: FrameListener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  onTx(l: (tx: boolean) => void): () => void {
    this.txListeners.add(l);
    return () => this.txListeners.delete(l);
  }

  paramsFor(carrierHz: number): ModemParams {
    return { ...this.settings.modem, carrierHz };
  }

  /** Set which carrier frequencies to demodulate. */
  setCarriers(hz: number[]) {
    for (const carrier of hz) this.validateCarrier(carrier);
    this.carriers = [...new Set(hz)];
    this.rebuild(false);
  }

  validateCarrier(hz: number) {
    if (!this.io?.ctx) return;
    const params = { ...this.paramsFor(hz), baud: this.settings.modem.baud * 2 };
    assertCarrierFits(this.io.sampleRate, params);
    if (this.io.micRate) assertCarrierFits(this.io.micRate, params);
  }

  demodFor(carrierHz: number): Demodulator | undefined {
    return this.demods.get(carrierHz)?.active;
  }

  isBusy(carrierHz: number): boolean {
    return this.transmitting || !!this.demods.get(carrierHz)?.busy;
  }

  /** Persist settings and rebuild demodulators (call after changing settings). */
  applySettings(rebuildReceiver = true) {
    saveRadioSettings(this.settings);
    if (this.io) this.io.settings = { ...this.settings.audio };
    if (rebuildReceiver) this.rebuild();
  }

  private rebuild(reset = true) {
    for (const hz of this.demods.keys()) {
      if (reset || !this.carriers.includes(hz)) this.demods.delete(hz);
    }
    if (!this.io?.ctx) return;
    for (const hz of this.carriers) {
      if (this.demods.has(hz)) continue;
      this.validateCarrier(hz);
      const d = new RateReceiver(this.io.sampleRate, this.paramsFor(hz), {
        eqHalfTaps: this.settings.eqHalfTaps,
        threshold: this.settings.threshold,
      });
      d.onFrame = (f) => {
        if (f.ok && f.payload && f.coding !== 'raw') {
          try {
            const payload = this.codec!.unpack(f.coding, f.payload);
            f = { ...f, payload, payloadLen: payload.length };
          } catch { f = { ...f, ok: false, payload: undefined, error: 'coding' }; }
        }
        for (const l of this.listeners) l(f, hz);
      };
      this.demods.set(hz, d);
    }
  }

  async send(payload: Uint8Array, carrierHz: number, onStart?: (durationMs: number) => void, mode: WireMode = 'legacy'): Promise<void> {
    if (!this.io) throw new Error('radio not started');
    if (this.settings.audio.volume === 0) throw new Error('Transmit volume is muted. Raise it to send sound.');
    this.validateCarrier(carrierHz);
    const packed = mode === 'legacy' ? { bytes: payload, coding: 'raw' as const } : this.codec!.pack(payload);
    const wave = modulate(packed.bytes, this.io.sampleRate, this.paramsFor(carrierHz), mode, packed.coding);
    await this.io.transmit(wave, onStart);
  }
}

export const radio = new Radio();
