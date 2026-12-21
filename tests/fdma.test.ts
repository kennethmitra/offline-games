/**
 * Full-stack test: Session -> Link -> real modulator/demodulator, with every
 * device's audio mixed in a simulated room (echo + noise), half-duplex, and
 * simultaneous transmissions on different FDMA channels.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Demodulator } from '../src/modem/demodulator';
import { modulate } from '../src/modem/modulator';
import { DEFAULT_PARAMS, frameDurationSec, type DataMode } from '../src/modem/params';
import { RateReceiver } from '../src/modem/rate-receiver';
import { gameCarriers } from '../src/net/acoustic-channels';
import { decodePacket, encodePacket, T } from '../src/net/packet';
import { loadPayloadCodec } from '../src/transport/payload-codec';
import { fnv1a } from '../src/net/bits';
import type { Link } from '../src/net/link';
import { ClientSession, HostSession, Player, SessionGame } from '../src/net/session';
import { gauss, resample, rng } from './channel';

const FS = 48000;
const TICK_MS = 20;
const TICK = (FS * TICK_MS) / 1000;

interface ActiveTx {
  from: DspLink;
  wave: Float32Array;
  startSample: number;
}

class DspAir {
  links: DspLink[] = [];
  active: ActiveTx[] = [];
  sample = 0;
  private r = rng(11);
  private timer: ReturnType<typeof setInterval>;
  constructor(
    readonly freqs: number[],
    readonly gain = 0.25,
    readonly noise = 0.004,
  ) {
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }
  stop() {
    clearInterval(this.timer);
  }
  tick() {
    for (const l of this.links) {
      if (l.transmitting) continue; // deaf while sending
      const chunk = new Float32Array(TICK);
      for (let i = 0; i < TICK; i++) chunk[i] = this.noise * gauss(this.r);
      for (const tx of this.active) {
        if (tx.from === l) continue;
        for (let i = 0; i < TICK; i++) {
          const k = this.sample + i - tx.startSample;
          if (k >= 0 && k < tx.wave.length) {
            chunk[i] += this.gain * tx.wave[k];
            // a 3 ms echo
            const e = k - 144;
            if (e >= 0) chunk[i] -= 0.35 * this.gain * tx.wave[e];
          }
        }
      }
      for (const d of l.demods.values()) d.push(chunk);
    }
    this.sample += TICK;
    this.active = this.active.filter((t) => this.sample - t.startSample < t.wave.length + 200);
  }
}

class DspLink implements Link {
  readonly mtu = 255;
  readonly numChannels: number;
  onFrame: ((frame: Uint8Array, channel: number) => void) | null = null;
  demods = new Map<number, Demodulator>();
  transmitting = false;
  constructor(private readonly air: DspAir) {
    this.numChannels = air.freqs.length;
    air.links.push(this);
  }
  listen(channels: number[]) {
    this.demods.clear();
    for (const ch of channels) {
      const d = new Demodulator(FS, { ...DEFAULT_PARAMS, carrierHz: this.air.freqs[ch] });
      d.onFrame = (f) => f.ok && f.payload && this.onFrame?.(f.payload, ch);
      this.demods.set(ch, d);
    }
  }
  isBusy(channel: number) {
    return this.transmitting || !!this.demods.get(channel)?.busy;
  }
  airtimeMs(bytes: number) {
    return frameDurationSec(bytes, DEFAULT_PARAMS) * 1000;
  }
  async send(frame: Uint8Array, channel: number) {
    const wave = modulate(frame, FS, { ...DEFAULT_PARAMS, carrierHz: this.air.freqs[channel] });
    this.transmitting = true;
    this.air.active.push({ from: this, wave, startSample: this.air.sample });
    await new Promise((r) => setTimeout(r, (wave.length / FS) * 1000 + TICK_MS));
    this.transmitting = false;
    for (const d of this.demods.values()) d.resetFrame();
  }
}

class ListGame implements SessionGame {
  items: number[] = [];
  reset() {
    this.items = [];
  }
  start(_p: Player[]) {}
  validate() {
    return 0;
  }
  apply(slot: number, d: Uint8Array) {
    this.items.push(slot * 1000 + d[0]);
  }
  hash() {
    return fnv1a(this.items.flatMap((x) => [x & 255, x >> 8]));
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it.each([
  { hostRate: 44100, modes: ['qpsk-600', '8psk-600'] },
  { hostRate: 48000, modes: ['8psk', 'bpsk-150', 'qpsk', 'bpsk', '8psk'] },
])('decodes overlapping game orders from one mixed microphone stream at $hostRate Hz', async ({ hostRate, modes }) => {
  const codec = await loadPayloadCodec();
  const carriers = gameCarriers(DEFAULT_PARAMS.carrierHz);
  const noise = rng(61);
  const mix = Float32Array.from({ length: 3 * hostRate }, () => 0.0006 * gauss(noise));
  const received: (ReturnType<typeof decodePacket>)[] = [];
  const packets = modes.map((mode, i) => {
    const packet = { type: T.Propose as const, session: 711, src: i + 1, pseq: 3, have: 2, data: Uint8Array.of(3, i, 48 + i, 0) };
    const packed = codec.pack(encodePacket(packet));
    const sourceRate = i % 2 ? 44100 : 48000;
    const tx = modulate(packed.bytes, sourceRate, { ...DEFAULT_PARAMS, carrierHz: carriers[i + 1] }, mode as DataMode, packed.coding);
    const wave = resample(tx, hostRate / sourceRate * (1 + (i - 2) * 0.000025));
    const start = Math.floor(hostRate * (0.1 + i * 0.013));
    const echo = Math.floor(hostRate * 0.003);
    const gain = [0.15, 0.38, 0.19, 0.28, 0.1][i];
    for (let j = 0; j < wave.length; j++) {
      mix[start + j] += gain * wave[j];
      mix[start + j + echo] -= 0.22 * gain * wave[j];
    }
    return packet;
  });
  for (const [channel, carrierHz] of carriers.slice(0, modes.length + 1).entries()) {
    const rx = new RateReceiver(hostRate, { ...DEFAULT_PARAMS, carrierHz });
    rx.onFrame = frame => {
      if (!frame.ok || !frame.payload) return;
      const packet = decodePacket(codec.unpack(frame.coding, frame.payload));
      expect(packet?.src).toBe(channel);
      received.push(packet);
    };
    for (let i = 0; i < mix.length; i += 1024) rx.push(mix.subarray(i, i + 1024));
  }
  expect(received).toEqual(packets);
}, 20_000);

it('two clients transmitting simultaneously on different carriers are both decoded', async () => {
  const freqs = gameCarriers(DEFAULT_PARAMS.carrierHz);
  const air = new DspAir(freqs);
  const host = new DspLink(air);
  const a = new DspLink(air);
  const b = new DspLink(air);
  host.listen([1, 2, 3]);
  const got: string[] = [];
  host.onFrame = (f, ch) => got.push(`ch${ch}:${new TextDecoder().decode(f)}`);
  void a.send(new TextEncoder().encode('alpha orders 1234567890'), 1);
  void b.send(new TextEncoder().encode('bravo orders 0987654321'), 2);
  await vi.advanceTimersByTimeAsync(4000);
  air.stop();
  expect(got.sort()).toEqual(['ch1:alpha orders 1234567890', 'ch2:bravo orders 0987654321']);
}, 60000);

it('session with host + 2 clients over real DSP converges', async () => {
  const freqs = gameCarriers(DEFAULT_PARAMS.carrierHz);
  const air = new DspAir(freqs);
  const hg = new ListGame();
  const host = new HostSession(new DspLink(air), hg, { gameId: 3, name: 'H', maxPlayers: 3 });
  host.openLobby();
  const games = [new ListGame(), new ListGame()];
  const clients = games.map((g, i) => new ClientSession(new DspLink(air), g, { gameId: 3, name: `C${i}` }));
  const j0 = clients[0].join();
  await vi.advanceTimersByTimeAsync(8000);
  const j1 = clients[1].join();
  await vi.advanceTimersByTimeAsync(8000);
  expect([await j0, await j1]).toEqual([true, true]);
  host.startGame();
  await vi.advanceTimersByTimeAsync(6000);
  // both clients submit at the same moment (FDMA), host too
  const t0 = Date.now();
  const subs = clients.map((c, i) => c.submit(Uint8Array.of(i + 1)));
  host.submit(Uint8Array.of(9));
  const res = await (async () => {
    await vi.advanceTimersByTimeAsync(20000);
    return Promise.all(subs);
  })();
  air.stop();
  expect(res.every((r) => r.ok)).toBe(true);
  expect(hg.items.length).toBe(3);
  for (const g of games) expect(g.items).toEqual(hg.items);
  console.log(`3 concurrent events committed + replicated; first submit at t0, virtual time used ≤ ${(Date.now() - t0) / 1000}s`);
}, 120000);
