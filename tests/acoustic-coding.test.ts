import { beforeAll, expect, it } from 'vitest';
import { zstdDecompressSync } from 'node:zlib';
import { NavalGame } from '../src/games/naval/game';
import { encodeOrder } from '../src/games/naval/orders';
import { type FrameResult } from '../src/modem/demodulator';
import { modulate } from '../src/modem/modulator';
import { DEFAULT_PARAMS, RATE_LADDER, frameDurationSec, profileBaud, profileId, profileFromId } from '../src/modem/params';
import { RateReceiver } from '../src/modem/rate-receiver';
import { encodePacket, T } from '../src/net/packet';
import { commonMode, PeerRate } from '../src/net/rate-control';
import { loadPayloadCodec, type PayloadCodec } from '../src/transport/payload-codec';
import { resample, rng } from './channel';

let codec: PayloadCodec;
beforeAll(async () => { codec = await loadPayloadCodec(); });

function openingFleet() {
  const game = new NavalGame();
  game.start(['Blue', 'Gold', 'Coral', 'Jade', 'Violet', 'Azure'].map((name, slot) => ({ name, slot })), { seed: 7 });
  const orders = game.ships.map(ship => encodeOrder(game.suggest(ship.slot)));
  const proposal = encodePacket({ type: T.Propose, session: 212, src: 1, pseq: 3, have: 0, data: orders[1] });
  const data = Uint8Array.of(2, 1, ...orders.flatMap(bytes => [...bytes]));
  const reveal = encodePacket({ type: T.Log, session: 212, src: 0, hash: 123456789, entries: [{ slot: 15, pseq: 0, index: 1, data }] });
  return [orders[0], proposal, reveal];
}

it('actually shortens a first order, an acoustic proposal and a six-seat reveal, without a codec prefix', () => {
  for (const input of openingFleet()) {
    const { coding, bytes } = codec.pack(input);
    expect(coding).toBe('codebook');
    expect(bytes.length).toBeLessThan(input.length);
    expect(codec.unpack(coding, bytes)).toEqual(input);
  }
});

it('uses standard independent Zstandard frames and chooses raw bytes for incompressible data', () => {
  const repeated = new Uint8Array(255).fill(0x42);
  const packed = codec.pack(repeated);
  expect(packed.coding).toBe('zstd');
  expect([...zstdDecompressSync(packed.bytes)]).toEqual([...repeated]);
  expect(codec.unpack(packed.coding, packed.bytes)).toEqual(repeated);
  const vocabulary = new TextEncoder().encode('Lighthouse captain Station titanium '.repeat(4));
  const combined = codec.pack(vocabulary);
  expect(combined.coding).toBe('codebook-zstd');
  expect(codec.unpack(combined.coding, combined.bytes)).toEqual(vocabulary);
  const noise = Uint8Array.from({ length: 255 }, (_, i) => i);
  const raw = codec.pack(noise);
  expect(raw.coding).toBe('raw');
  expect(raw.bytes).toEqual(noise);
});

it('round-trips arbitrary bytes and escapes through the MTU without making a frame longer', () => {
  const rand = rng(533);
  for (let n = 0; n <= 255; n++) {
    const inputs = [
      Uint8Array.from({ length: n }, () => Math.floor(rand() * 256)),
      Uint8Array.from({ length: n }, (_, i) => [0xdf, 0xff, 0x73, 0x02, 0x77, 0x02, 0xc3][i % 7]),
    ];
    for (const input of inputs) {
      const packed = codec.pack(input);
      expect(packed.bytes.length).toBeLessThanOrEqual(n);
      expect(codec.unpack(packed.coding, packed.bytes)).toEqual(input);
    }
  }
  expect(() => codec.pack(new Uint8Array(256))).toThrow();
  expect(() => codec.unpack('codebook', Uint8Array.of(0xdf))).toThrow();
  expect(() => codec.unpack('codebook', new Uint8Array(100).fill(0xc0))).toThrow();
  const small = codec.pack(new Uint8Array(80).fill(0x88)).bytes;
  expect(() => codec.unpack('zstd', small.slice(0, -1))).toThrow();
  const multi = Uint8Array.of(...small, ...small);
  expect(() => codec.unpack('zstd', multi)).toThrow();
});

it('acquires every advertised baud on a single untuned receiver and reads both header fields across device clocks', () => {
  const rate = 48000, receiver = new RateReceiver(rate, DEFAULT_PARAMS);
  const captures: FrameResult[] = [];
  receiver.onFrame = frame => { if (frame.ok) captures.push(frame); };
  for (const [i, profile] of RATE_LADDER.entries()) {
    const original = i % 2 ? new Uint8Array(76).fill(9) : openingFleet()[2];
    const packed = codec.pack(original);
    const pcm = modulate(packed.bytes, 44100, DEFAULT_PARAMS, profile, packed.coding);
    expect(Math.abs(pcm.length / 44100 - frameDurationSec(packed.bytes.length, DEFAULT_PARAMS, profile))).toBeLessThan(0.008);
    const signal = resample(pcm, rate / 44100 * 1.00008);
    for (let n = 0; n < signal.length; n += 1024) receiver.push(signal.subarray(n, n + 1024));
    receiver.push(new Float32Array(rate / 4));
    expect(captures).toHaveLength(i + 1);
    const got = captures[i];
    expect(got).toMatchObject({ mode: profile, baud: profileBaud(profile), coding: packed.coding, wireBytes: packed.bytes.length });
    expect(codec.unpack(got.coding, got.payload!)).toEqual(original);
    expect(profileFromId(profileId(profile))).toBe(profile);
  }
}, 20_000);

it('backs off in bandwidth and constellation independently and can reach the fastest profile again', () => {
  const rate = new PeerRate();
  for (let i = 0; i < 8; i++) rate.observe(rate.next, 1);
  expect(rate.stable).toBe('8psk-600');
  for (const step of ['qpsk-600', '8psk', 'qpsk', 'bpsk', 'bpsk-150']) {
    rate.observe(rate.next, 0);
    expect(rate.next).toBe(step);
  }
  expect(commonMode(['8psk-600', 'bpsk-150', 'qpsk'])).toBe('bpsk-150');
  for (let i = 0; i < 24; i++) rate.observe(rate.next, 1);
  expect(rate.stable).toBe('8psk-600');
});

it('adapts inside a crowded uplink without sending a wide probe into its neighbor', () => {
  const rate = new PeerRate();
  for (let i = 0; i < 10; i++) {
    const mode = rate.nextWithin(300);
    expect(profileBaud(mode)).toBeLessThanOrEqual(300);
    rate.observe(mode, 1);
  }
  expect(rate.stable).toBe('8psk');
  for (let i = 0; i < 3; i++) rate.observe(rate.nextWithin(300), 0);
  expect(rate.nextWithin(300)).toBe('bpsk-150');
});
