import { ADAPTIVE_PREAMBLE, mapPsk } from './psk';
import {
  bytesToBits,
  convEncode,
  crc16,
  crc8,
  interleaveOrder,
  INV_SQRT2,
  pnSequence,
  PREAMBLE,
} from './codec';
import {
  assertCarrierFits,
  ADAPTIVE_HEADER_SYMBOLS, HEADER_SYMBOLS, type WireMode, type PayloadCoding, formatTag, profileBaud,
  leadInSymbols,
  MAX_PAYLOAD,
  ModemParams,
  PREAMBLE_LEN,
  RRC_SPAN,
} from './params';
import { RrcTable } from './pulse';

export interface FrameSymbols {
  /** interleaved re,im */
  syms: Float32Array;
  nLead: number;
  nData: number;
}

/** Coded+whitened bits for header and payload (exported for tests). */
export function encodeFrameBits(payload: Uint8Array, mode: WireMode = 'legacy', coding: PayloadCoding = 'raw'): { header: Uint8Array; body: Uint8Array } {
  if (payload.length > MAX_PAYLOAD) throw new Error(`payload too long (${payload.length} > ${MAX_PAYLOAD})`);
  const len = payload.length;
  const tag = formatTag(mode, coding);
  const headerBytes = mode === 'legacy' ? [len, crc8([len, 0x5a])] : [len, tag, crc8([len, tag])];
  const headerBits = convEncode(bytesToBits(headerBytes));
  const withCrc = new Uint8Array(len + 2);
  withCrc.set(payload);
  const c = crc16(payload);
  withCrc[len] = c >> 8;
  withCrc[len + 1] = c & 0xff;
  const coded = convEncode(bytesToBits(withCrc));
  const order = interleaveOrder(coded.length);
  const body = new Uint8Array(coded.length);
  for (let j = 0; j < coded.length; j++) body[j] = coded[order[j]];
  // whitening across header+body
  const pn = pnSequence(headerBits.length + body.length);
  for (let i = 0; i < headerBits.length; i++) headerBits[i] ^= pn[i];
  for (let i = 0; i < body.length; i++) body[i] ^= pn[headerBits.length + i];
  return { header: headerBits, body };
}

export function buildFrameSymbols(payload: Uint8Array, p: ModemParams, mode: WireMode = 'legacy', coding: PayloadCoding = 'raw'): FrameSymbols {
  const { header, body } = encodeFrameBits(payload, mode, coding);
  const nLead = leadInSymbols(p);
  const legacy = mode === 'legacy';
  const preamble = legacy ? PREAMBLE : ADAPTIVE_PREAMBLE;
  const hdr = mapPsk(header, legacy ? 'qpsk' : 'bpsk');
  const dat = mapPsk(body, mode);
  if (hdr.length / 2 !== (legacy ? HEADER_SYMBOLS : ADAPTIVE_HEADER_SYMBOLS)) throw new Error('header size mismatch');
  const nData = (hdr.length + dat.length) / 2;
  const total = nLead + PREAMBLE_LEN + nData + p.tailSymbols;
  const syms = new Float32Array(total * 2);
  let k = 0;
  const put = (re: number, im: number) => {
    syms[2 * k] = re;
    syms[2 * k + 1] = im;
    k++;
  };
  for (let i = 0; i < nLead; i++) put(INV_SQRT2, INV_SQRT2);
  for (let i = 0; i < PREAMBLE_LEN; i++) put(preamble[i] * INV_SQRT2, preamble[i] * INV_SQRT2);
  for (let i = 0; i < hdr.length; i += 2) put(hdr[i], hdr[i + 1]);
  for (let i = 0; i < dat.length; i += 2) put(dat[i], dat[i + 1]);
  for (let i = 0; i < p.tailSymbols; i++) put(INV_SQRT2, INV_SQRT2);
  return { syms, nLead, nData };
}

/** Generate the audio waveform for one frame at the given output sample rate. */
export function modulate(payload: Uint8Array, sampleRate: number, p: ModemParams, mode: WireMode = 'legacy', coding: PayloadCoding = 'raw'): Float32Array {
  p = { ...p, baud: profileBaud(mode, p.baud) };
  assertCarrierFits(sampleRate, p);
  const { syms } = buildFrameSymbols(payload, p, mode, coding);
  const nSym = syms.length / 2;
  const T = sampleRate / p.baud; // samples per symbol (may be fractional)
  const half = RRC_SPAN / 2;
  const table = new RrcTable(p.rolloff, RRC_SPAN);
  const nOut = Math.ceil((nSym - 1 + 2 * half) * T) + 1;
  const out = new Float32Array(nOut);
  const w = (2 * Math.PI * p.carrierHz) / sampleRate;
  let peak = 0;
  for (let n = 0; n < nOut; n++) {
    const t = n / T - half; // time in symbols relative to symbol 0 centre
    const k0 = Math.max(0, Math.ceil(t - half));
    const k1 = Math.min(nSym - 1, Math.floor(t + half));
    let re = 0;
    let im = 0;
    for (let k = k0; k <= k1; k++) {
      const h = table.at(t - k);
      re += syms[2 * k] * h;
      im += syms[2 * k + 1] * h;
    }
    const ph = (w * n) % (2 * Math.PI);
    const v = re * Math.cos(ph) - im * Math.sin(ph);
    out[n] = v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  // soft fades
  const fin = Math.max(1, Math.round((p.fadeInMs / 1000) * sampleRate));
  for (let n = 0; n < Math.min(fin, nOut); n++) out[n] *= 0.5 - 0.5 * Math.cos((Math.PI * n) / fin);
  const fout = Math.max(1, Math.round((p.fadeOutMs / 1000) * sampleRate));
  for (let i = 0; i < Math.min(fout, nOut); i++) out[nOut - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fout);
  const g = peak > 0 ? p.peak / peak : 1;
  for (let n = 0; n < nOut; n++) out[n] *= g;
  return out;
}
