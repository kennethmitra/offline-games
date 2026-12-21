/** Generate a quiet-band crew exchange for the Chromium file-backed microphone test. */
import { writeFileSync } from 'node:fs';
import { modulate } from '../src/modem/modulator';
import { DEFAULT_PARAMS, type WireMode } from '../src/modem/params';
import { encodeTableFrame, Signal } from '../src/net/table';
import { encodeWavNode } from './wav';

const output = process.argv[2] ?? '/tmp/modem-test.wav';
const rate = 48000;
const pcm = (type: Signal, to: number, body = '', mode: WireMode = 'bpsk', token = 71) =>
  modulate(encodeTableFrame({ type, from: 0x42, to, token, body }), rate, DEFAULT_PARAMS, mode);
const silence = (sec: number) => new Float32Array(rate * sec);
const parts = [silence(1), pcm(Signal.Join, 0, 'WAV Mate'), silence(4), pcm(Signal.Receipt, 0xabcd),
  silence(1), pcm(Signal.Text, 0xabcd, 'Hello from the microphone'), silence(2),
  pcm(Signal.Text, 0xabcd, 'Adaptive capture at 8-PSK', '8psk-600', 72), silence(3),
  pcm(Signal.Text, 0xabcd, 'Robust capture at BPSK', 'bpsk-150', 73), silence(3)];
const wave = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
let offset = 0;
for (const part of parts) { wave.set(part, offset); offset += part.length; }
writeFileSync(output, encodeWavNode(wave, rate));
console.log(`Wrote ${output} (${(wave.length / rate).toFixed(1)} seconds, ${DEFAULT_PARAMS.carrierHz} Hz carrier).`);
