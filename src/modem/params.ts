/** A profile specifies both its pulse spacing and its payload constellation. */
export type Constellation = 'bpsk' | 'qpsk' | '8psk';
export type DataMode = Constellation | 'bpsk-150' | 'qpsk-600' | '8psk-600';
export type WireMode = DataMode | 'legacy';
export type PayloadCoding = 'raw' | 'codebook' | 'zstd' | 'codebook-zstd';

export const DATA_MODES = ['bpsk', 'qpsk', '8psk'] as const;
export const RATE_LADDER: readonly DataMode[] = ['bpsk-150', 'bpsk', 'qpsk', '8psk', 'qpsk-600', '8psk-600'];
// IDs are on the wire, independent of the controller's order of preference.
const PROFILE_IDS: readonly DataMode[] = ['bpsk', 'qpsk', '8psk', 'bpsk-150', 'qpsk-600', '8psk-600'];
const CODINGS: readonly PayloadCoding[] = ['raw', 'codebook', 'zstd', 'codebook-zstd'];
export const BAUDS = [150, 300, 600] as const;
export const BITS_PER_SYMBOL: Record<WireMode, number> = {
  legacy: 2, bpsk: 1, qpsk: 2, '8psk': 3, 'bpsk-150': 1, 'qpsk-600': 2, '8psk-600': 3,
};
export const MODE_LABEL: Record<WireMode, string> = {
  legacy: 'QPSK', bpsk: 'BPSK', qpsk: 'QPSK', '8psk': '8-PSK',
  'bpsk-150': 'BPSK', 'qpsk-600': 'QPSK', '8psk-600': '8-PSK',
};
export function profileBaud(mode: WireMode, base = 300) {
  if (mode === 'bpsk-150') return base / 2;
  if (mode === 'qpsk-600' || mode === '8psk-600') return base * 2;
  return base;
}
export function profileLabel(mode: WireMode) { return MODE_LABEL[mode] + ' · ' + profileBaud(mode) + ' baud'; }
export function profileId(mode: WireMode) { return mode === 'legacy' ? 0 : PROFILE_IDS.indexOf(mode) + 1; }
export function profileFromId(id: number): DataMode | undefined { return PROFILE_IDS[id - 1]; }
export function controlFor(mode: WireMode): WireMode {
  return mode === 'legacy' || mode === 'bpsk-150' ? mode : 'bpsk';
}
export function formatTag(mode: WireMode, coding: PayloadCoding) {
  return 0x80 | (CODINGS.indexOf(coding) << 4) | profileId(mode);
}
export function readFormat(tag: number) {
  const mode = profileFromId(tag & 15);
  return (tag & 0xc0) === 0x80 && mode ? { mode, coding: CODINGS[(tag >> 4) & 3] } : null;
}

/** Shared modem parameters. Phones share a carrier. The receiver acquires each supported baud independently. */
export interface ModemParams {
  /** Audio carrier frequency in Hz (centre of the warble). */
  carrierHz: number;
  /** Symbols per second. QPSK = 2 raw bits per symbol. */
  baud: number;
  /** Root-raised-cosine roll-off (0..1). Higher = smoother envelope, wider band. */
  rolloff: number;
  /** Duration of the soft constant-tone lead-in before the preamble (ms). Also gives speakers time to wake up. */
  leadInMs: number;
  /** Fade-in duration applied to the start of the lead-in (ms). */
  fadeInMs: number;
  /** Constant symbols after the data, before the fade-out. */
  tailSymbols: number;
  /** Fade-out duration at the very end (ms). */
  fadeOutMs: number;
  /** Peak amplitude of the generated waveform (0..1). */
  peak: number;
}

/** Use the same carrier on every phone at the table. Lower options trade audibility for range. */
export const CARRIER_OPTIONS = [16_500, 17_500, 18_500, 19_000] as const;

export const DEFAULT_PARAMS: ModemParams = {
  carrierHz: 18_500,
  baud: 300,
  rolloff: 0.5,
  leadInMs: 150,
  fadeInMs: 60,
  tailSymbols: 8,
  fadeOutMs: 25,
  peak: 0.48,
};

/** Leave transition room for the device's anti-alias filter. Never fold the carrier down. */
export function assertCarrierFits(rate: number, p: ModemParams) {
  const upperEdge = p.carrierHz + p.baud * (1 + p.rolloff) / 2;
  if (!Number.isFinite(rate) || !(upperEdge + 300 < rate / 2)) {
    throw new RangeError(`This audio route runs at ${(rate / 1000).toFixed(1)} kHz and cannot carry the selected signal. Use the phone’s built-in speaker and microphone or choose a lower carrier on every phone.`);
  }
}

/** Samples per symbol at the receiver's internal (decimated) rate. */
export const SPS = 8;
/** RRC filter span in symbols (total, centred). */
export const RRC_SPAN = 8;
/** Length of the known preamble sequence in symbols (m-sequence). */
export const PREAMBLE_LEN = 63;
/** Header info bits: 8-bit length + 8-bit CRC of length. */
export const HEADER_INFO_BITS = 16;
/** Convolutional code constraint length (K=7, rate 1/2). */
export const CONV_TAIL = 6;
/** QPSK symbols occupied by the header. */
export const HEADER_SYMBOLS = (HEADER_INFO_BITS + CONV_TAIL) * 2 / 2;
/** Maximum payload bytes in a single frame. */
export const MAX_PAYLOAD = 255;

export const ADAPTIVE_HEADER_BITS = 24;
export const ADAPTIVE_HEADER_SYMBOLS = 2 * (ADAPTIVE_HEADER_BITS + CONV_TAIL);

export function payloadCodedBits(payloadLen: number): number {
  return 2 * ((payloadLen + 2) * 8 + CONV_TAIL);
}

export function payloadSymbols(payloadLen: number, mode: WireMode = 'legacy'): number {
  return Math.ceil(payloadCodedBits(payloadLen) / BITS_PER_SYMBOL[mode]);
}

export function leadInSymbols(p: ModemParams): number {
  return Math.max(12, Math.round((p.leadInMs / 1000) * p.baud));
}

/** Total on-air duration in seconds for a payload of the given size. */
export function frameDurationSec(payloadLen: number, p: ModemParams, mode: WireMode = 'legacy'): number {
  const baud = profileBaud(mode, p.baud);
  const header = mode === 'legacy' ? HEADER_SYMBOLS : ADAPTIVE_HEADER_SYMBOLS;
  const syms = leadInSymbols({ ...p, baud }) + PREAMBLE_LEN + header + payloadSymbols(payloadLen, mode) + p.tailSymbols + RRC_SPAN;
  return syms / baud;
}
