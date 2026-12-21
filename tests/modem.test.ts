import { describe, expect, it } from 'vitest';
import { convEncode, viterbiDecode, PREAMBLE } from '../src/modem/codec';
import { Demodulator, FrameResult } from '../src/modem/demodulator';
import { modulate } from '../src/modem/modulator';
import { DATA_MODES, DEFAULT_PARAMS, ModemParams, frameDurationSec } from '../src/modem/params';
import { addNoise, bandpass, concat, multipath, resample, reverb, rng, silence } from './channel';

function randomPayload(n: number, seed: number): Uint8Array {
  const r = rng(seed);
  const p = new Uint8Array(n);
  for (let i = 0; i < n; i++) p[i] = Math.floor(r() * 256);
  return p;
}

function receive(signal: Float32Array, fsRx: number, p: ModemParams = DEFAULT_PARAMS, chunkSeed = 3): FrameResult[] {
  const d = new Demodulator(fsRx, p);
  const frames: FrameResult[] = [];
  d.onFrame = (f) => frames.push(f);
  const r = rng(chunkSeed);
  let i = 0;
  while (i < signal.length) {
    const n = 128 + Math.floor(r() * 3000);
    d.push(signal.subarray(i, Math.min(signal.length, i + n)));
    i += n;
  }
  d.push(new Float32Array(fsRx)); // flush with 1 s silence
  return frames;
}

function okFrames(frames: FrameResult[]) {
  return frames.filter((f) => f.ok);
}

describe('codec', () => {
  it('preamble is a balanced m-sequence', () => {
    const sum = PREAMBLE.reduce((a, b) => a + b, 0);
    expect(Math.abs(sum)).toBe(1);
  });
  it('viterbi decodes clean and corrected bits', () => {
    const r = rng(5);
    const bits = Uint8Array.from({ length: 200 }, () => (r() < 0.5 ? 1 : 0));
    const coded = convEncode(bits);
    const llr = Float32Array.from(coded, (b) => (b ? -1 : 1));
    expect(Array.from(viterbiDecode(llr, bits.length))).toEqual(Array.from(bits));
    // flip 8 scattered bits
    for (let i = 10; i < llr.length; i += 50) llr[i] = -llr[i];
    expect(Array.from(viterbiDecode(llr, bits.length))).toEqual(Array.from(bits));
  });
});

describe('modem loopback', () => {
  it.each(DATA_MODES)('self-describes %s and decodes across sample clocks and payload lengths', mode => {
    for (const n of [0, 1, 17, 73, 255]) {
      const pay = randomPayload(n, n + 90);
      const wave = modulate(pay, 44100, DEFAULT_PARAMS, mode);
      expect(Math.abs(wave.length / 44100 - frameDurationSec(n, DEFAULT_PARAMS, mode))).toBeLessThan(0.004);
      const rx = resample(wave, 48000 / 44100 * (1 + 90e-6));
      const echo = multipath(rx, 48000, [[0.002, 0.18]]);
      const signal = concat(silence(48000, .2), echo, silence(48000, .1));
      const frames = okFrames(receive(addNoise(signal, 12, n + 7), 48000));
      expect(frames.map(f => f.mode), `${mode}, ${n} bytes`).toEqual([mode]);
      expect(frames[0].payload).toEqual(pay);
    }
  });

  it('clean channel, several payload sizes', () => {
    for (const n of [0, 1, 7, 32, 120, 255]) {
      const pay = randomPayload(n, n + 1);
      const sig = concat(silence(48000, 0.3), modulate(pay, 48000, DEFAULT_PARAMS), silence(48000, 0.3));
      const frames = okFrames(receive(addNoise(sig, 40, n), 48000));
      expect(frames.length, `len ${n}`).toBe(1);
      expect(Array.from(frames[0].payload!)).toEqual(Array.from(pay));
    }
  });

  it('44.1k TX -> 48k RX with +150 ppm clock error, noise, echoes, speaker response', () => {
    const pay = randomPayload(60, 11);
    let sig = modulate(pay, 44100, DEFAULT_PARAMS);
    sig = resample(sig, (48000 / 44100) * (1 + 150e-6));
    // Exercise the upper-band roll-off of the acoustic route.
    sig = bandpass(sig, 48000, 400, 16000);
    sig = multipath(sig, 48000, [
      [0.0025, -0.5],
      [0.006, 0.3],
    ]);
    sig = reverb(sig, 48000, 0.35, 0.25);
    sig = concat(silence(48000, 0.5), sig, silence(48000, 0.5));
    const frames = receive(addNoise(sig, 0, 2, 0.3), 48000);
    const ok = okFrames(frames);
    expect(ok.length).toBe(1);
    expect(Array.from(ok[0].payload!)).toEqual(Array.from(pay));
    console.log('hard channel snr', ok[0].snrDb.toFixed(1), 'dB corr', ok[0].corr.toFixed(2), 'drift', ok[0].timingDriftPpm.toFixed(0), 'ppm');
  });

  it('48k TX -> 44.1k RX with -200 ppm', () => {
    const pay = randomPayload(100, 12);
    let sig = modulate(pay, 48000, DEFAULT_PARAMS);
    sig = resample(sig, (44100 / 48000) * (1 - 200e-6));
    sig = concat(silence(44100, 0.2), sig, silence(44100, 0.2));
    const ok = okFrames(receive(addNoise(sig, 5, 3), 44100));
    expect(ok.length).toBe(1);
    expect(Array.from(ok[0].payload!)).toEqual(Array.from(pay));
  });

  it('back-to-back frames are both received', () => {
    const a = randomPayload(20, 21);
    const b = randomPayload(40, 22);
    const sig = concat(
      silence(48000, 0.2),
      modulate(a, 48000, DEFAULT_PARAMS),
      silence(48000, 0.15),
      modulate(b, 48000, DEFAULT_PARAMS),
      silence(48000, 0.2),
    );
    const ok = okFrames(receive(addNoise(sig, 10, 4), 48000));
    expect(ok.map((f) => f.payload!.length)).toEqual([20, 40]);
  });

  it('pure noise produces no frames', () => {
    const r = rng(99);
    const noise = Float32Array.from({ length: 48000 * 20 }, () => (r() - 0.5) * 0.2);
    const frames = receive(noise, 48000);
    expect(okFrames(frames).length).toBe(0);
  });

  it('other high-band parameter sets work at 250 and 500 baud', () => {
    for (const p of [
      { ...DEFAULT_PARAMS, baud: 250, carrierHz: 16500 },
      { ...DEFAULT_PARAMS, baud: 500, carrierHz: 19000 },
    ]) {
      const pay = randomPayload(50, p.baud);
      let sig = modulate(pay, 48000, p);
      sig = resample(sig, 44100 / 48000);
      sig = concat(silence(44100, 0.3), sig, silence(44100, 0.3));
      const ok = okFrames(receive(addNoise(sig, 10, 5), 44100, p));
      expect(ok.length, `baud ${p.baud}`).toBe(1);
      expect(Array.from(ok[0].payload!)).toEqual(Array.from(pay));
    }
  });

  it('reports on-air duration', () => {
    const d = frameDurationSec(40, DEFAULT_PARAMS);
    console.log('40-byte frame on air:', d.toFixed(2), 's; 120-byte:', frameDurationSec(120, DEFAULT_PARAMS).toFixed(2), 's');
    expect(d).toBeLessThan(2.5);
  });
});

describe('modem sensitivity sweep (informational)', () => {
  it('success rate vs wideband SNR with echoes', () => {
    const rows: string[] = [];
    for (const snr of [-6, -3, 0, 3]) {
      let ok = 0;
      const trials = 6;
      for (let t = 0; t < trials; t++) {
        const pay = randomPayload(40, 1000 + t);
        let sig = modulate(pay, 48000, DEFAULT_PARAMS);
        sig = resample(sig, 1 + 80e-6);
        sig = multipath(sig, 48000, [[0.004, 0.4]]);
        sig = concat(silence(48000, 0.3), sig, silence(48000, 0.3));
        const f = okFrames(receive(addNoise(sig, snr, 50 + t), 48000));
        if (f.length === 1 && f[0].payload!.every((v, i) => v === pay[i])) ok++;
      }
      rows.push(`${snr} dB: ${ok}/${trials}`);
    }
    console.log('wideband SNR sweep:', rows.join(' | '));
  }, 30000);
});
