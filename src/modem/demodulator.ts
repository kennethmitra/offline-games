/**
 * Streaming acoustic PSK receiver with automatic per-frame format detection.
 *
 * Pipeline: mic samples (any rate) -> mix to baseband -> fractional decimation
 * to baud*SPS -> RRC matched filter -> preamble correlator (detection, timing,
 * gain) -> LS-trained fractionally-spaced equaliser + DD-NLMS + PLL + Gardner
 * timing -> soft bits -> dewhiten -> deinterleave -> Viterbi -> CRC.
 */
import {
  bitsToBytes,
  crc16,
  crc8,
  interleaveOrder,
  INV_SQRT2,
  pnSequence,
  PREAMBLE,
  viterbiDecode,
} from './codec';
import { ADAPTIVE_PREAMBLE, POINTS, sliceSymbol, SYNC_BLOCK, SYNC_SIGNS } from './psk';
import { solveComplex } from './linalg';
import {
  ADAPTIVE_HEADER_BITS, ADAPTIVE_HEADER_SYMBOLS, BITS_PER_SYMBOL, readFormat, type PayloadCoding, type WireMode,
  assertCarrierFits,
  HEADER_INFO_BITS,
  HEADER_SYMBOLS,
  MAX_PAYLOAD,
  ModemParams,
  payloadCodedBits, payloadSymbols,
  PREAMBLE_LEN,
  RRC_SPAN,
  SPS,
  leadInSymbols,
} from './params';
import { shapedPulse, lowpassTap } from './pulse';

export interface FrameResult {
  baud: number;
  coding: PayloadCoding;
  /** Bytes actually modulated before FEC. */
  wireBytes?: number;
  mode: WireMode;
  ok: boolean;
  payload?: Uint8Array;
  error?: 'header' | 'crc' | 'coding';
  payloadLen?: number;
  /** Estimated SNR after equalisation (dB). */
  snrDb: number;
  /** Preamble correlation quality 0..1. */
  corr: number;
  /** Received signal amplitude estimate (relative units). */
  level: number;
  freqOffsetHz: number;
  timingDriftPpm: number;
  /** Equalised data symbols, interleaved re/im (for constellation plots). */
  constellation: Float32Array;
  /** Stream time (s) of preamble start. */
  time: number;
}

export interface DemodOptions {
  /** Equaliser half-length in T/2 taps (total taps = 2*h+1). */
  eqHalfTaps: number;
  timingTracking: boolean;
  /** Preamble correlation detection threshold (0..1). */
  threshold: number;
  /** NLMS step size. */
  mu: number;
  /** Emit header failures (noisy; useful for diagnostics). */
  reportHeaderErrors: boolean;
}

export const DEFAULT_DEMOD: DemodOptions = {
  eqHalfTaps: 6,
  timingTracking: true,
  threshold: 0.3,
  mu: 0.03,
  reportHeaderErrors: true,
};

class CBuf {
  readonly re: Float32Array;
  readonly im: Float32Array;
  readonly mask: number;
  readonly cap: number;
  end = 0;
  constructor(capPow2: number) {
    this.cap = capPow2;
    this.mask = capPow2 - 1;
    this.re = new Float32Array(capPow2);
    this.im = new Float32Array(capPow2);
  }
  push(r: number, i: number) {
    this.re[this.end & this.mask] = r;
    this.im[this.end & this.mask] = i;
    this.end++;
  }
  valid(i: number): boolean {
    return i >= this.end - this.cap + 4 && i < this.end;
  }
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

type State = 'search' | 'header' | 'payload';

interface FrameCtx {
  coding: PayloadCoding;
  mode: WireMode;
  headerSymbols: number;
  t0: number;
  corr: number;
  gRe: number;
  gIm: number;
  /** Coarse carrier rotation, radians per symbol. */
  omega: number;
  need: number;
  len: number;
}

const PHASES = 32;
const CHUNK = 4096;
// Nine symbols stay coherent even when two phone clocks differ by several Hz
// at 18.5 kHz. Seven such blocks cover the full 63-symbol preamble.
const CORR_BLOCK = SYNC_BLOCK;
const CORR_BLOCKS = PREAMBLE_LEN / CORR_BLOCK;

export class Demodulator {
  readonly fs: number;
  readonly fd: number;
  readonly p: ModemParams;
  readonly o: DemodOptions;
  onFrame: ((r: FrameResult) => void) | null = null;

  // decimator
  private readonly ratio: number;
  private readonly L: number;
  private readonly dtab: Float32Array;
  private readonly ringI: Float32Array;
  private readonly ringQ: Float32Array;
  private readonly ringMask: number;
  private inCount = 0;
  private loPhase = 0;
  private readonly loStep: number;
  private mOut = 0;

  // matched filter
  private readonly mf: Float32Array;
  private readonly bI = new Float32Array(256);
  private readonly bQ = new Float32Array(256);
  private bCount = 0;

  // symbol-rate buffers
  private readonly z: CBuf;
  private readonly mHist: Float32Array;

  // detector / frame state
  private state: State = 'search';
  private nextS = 0;
  private bestS = -1;
  private bestM = 0;
  private bestAdaptive = false;
  private bestRe = 0;
  private bestIm = 0;
  private bestOmega = 0;
  private readonly blockRe = new Float64Array(CORR_BLOCKS);
  private readonly blockIm = new Float64Array(CORR_BLOCKS);
  private frame: FrameCtx | null = null;

  // diagnostics
  /** Max preamble correlation seen since last read (for UI meters). */
  corrPeak = 0;
  /** Fast in-band power (EMA of |z|^2). */
  bandPower = 0;
  /** Slow noise floor estimate. */
  noiseFloor = 1e-6;

  constructor(sampleRate: number, params: ModemParams, opts: Partial<DemodOptions> = {}) {
    assertCarrierFits(sampleRate, params);
    this.fs = sampleRate;
    this.p = params;
    this.o = { ...DEFAULT_DEMOD, ...opts };
    this.fd = params.baud * SPS;
    this.ratio = this.fs / this.fd;
    this.loStep = (2 * Math.PI * params.carrierHz) / this.fs;

    // decimation low-pass: cutoff 0.3*fd, +-3 cutoff periods
    const cutoffHz = 0.3 * this.fd;
    const cutoffNorm = cutoffHz / this.fs;
    this.L = Math.max(8, Math.ceil((3 * this.fs) / cutoffHz));
    const L2 = 2 * this.L;
    this.dtab = new Float32Array(PHASES * L2);
    for (let ph = 0; ph < PHASES; ph++) {
      let sum = 0;
      for (let i = 0; i < L2; i++) {
        const v = lowpassTap(ph / PHASES + this.L - 1 - i, cutoffNorm, this.L);
        this.dtab[ph * L2 + i] = v;
        sum += v;
      }
      for (let i = 0; i < L2; i++) this.dtab[ph * L2 + i] /= sum;
    }
    const ringCap = nextPow2(L2 + CHUNK + 64);
    this.ringI = new Float32Array(ringCap);
    this.ringQ = new Float32Array(ringCap);
    this.ringMask = ringCap - 1;

    // matched filter, unit energy
    const n = RRC_SPAN * SPS + 1;
    this.mf = new Float32Array(n);
    let e = 0;
    for (let i = 0; i < n; i++) {
      const v = shapedPulse((i - (n - 1) / 2) / SPS, params.rolloff, RRC_SPAN);
      this.mf[i] = v;
      e += v * v;
    }
    const g = 1 / Math.sqrt(e);
    for (let i = 0; i < n; i++) this.mf[i] *= g;

    const maxSyms =
      leadInSymbols(params) + PREAMBLE_LEN + ADAPTIVE_HEADER_SYMBOLS + payloadSymbols(MAX_PAYLOAD, 'bpsk') + params.tailSymbols + 64;
    const cap = nextPow2(maxSyms * SPS + 4 * this.fd);
    this.z = new CBuf(cap);
    this.mHist = new Float32Array(cap);
  }

  /** True while a frame is being received or in-band energy is well above the noise floor. */
  get busy(): boolean {
    return this.state !== 'search' || this.bandPower > 6 * this.noiseFloor;
  }

  get receiveState(): State { return this.state; }

  /** Discard any partially received frame (e.g. after we transmitted ourselves). */
  resetFrame() {
    this.state = 'search';
    this.frame = null;
    this.bestS = -1;
    this.nextS = Math.max(this.nextS, this.z.end - (PREAMBLE_LEN - 1) * SPS);
  }

  push(x: Float32Array) {
    for (let off = 0; off < x.length; off += CHUNK) this.ingest(x.subarray(off, Math.min(x.length, off + CHUNK)));
  }

  private ingest(x: Float32Array) {
    const mask = this.ringMask;
    let ph = this.loPhase;
    const step = this.loStep;
    const TWO_PI = 2 * Math.PI;
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      this.ringI[this.inCount & mask] = v * Math.cos(ph);
      this.ringQ[this.inCount & mask] = -v * Math.sin(ph);
      ph += step;
      if (ph > TWO_PI) ph -= TWO_PI;
      this.inCount++;
    }
    this.loPhase = ph;

    const L = this.L;
    const L2 = 2 * L;
    for (;;) {
      const u = this.mOut * this.ratio;
      let base = Math.floor(u);
      if (base + L + 1 >= this.inCount) break;
      let phs = Math.round((u - base) * PHASES);
      if (phs === PHASES) {
        phs = 0;
        base += 1;
      }
      const off = phs * L2;
      const k0 = base - L + 1;
      let ai = 0;
      let aq = 0;
      for (let i = 0; i < L2; i++) {
        const t = this.dtab[off + i];
        const k = (k0 + i) & mask;
        ai += t * this.ringI[k];
        aq += t * this.ringQ[k];
      }
      this.pushBaseband(ai, aq);
      this.mOut++;
    }
    this.run();
  }

  private pushBaseband(bi: number, bq: number) {
    this.bI[this.bCount & 255] = bi;
    this.bQ[this.bCount & 255] = bq;
    this.bCount++;
    const n = this.mf.length;
    if (this.bCount < n) return;
    let zr = 0;
    let zi = 0;
    const start = this.bCount - n;
    for (let i = 0; i < n; i++) {
      const k = (start + i) & 255;
      zr += this.mf[i] * this.bI[k];
      zi += this.mf[i] * this.bQ[k];
    }
    this.z.push(zr, zi);
    const pw = zr * zr + zi * zi;
    this.bandPower += (pw - this.bandPower) * 0.02;
    // noise floor: fall fast, rise slowly
    if (this.bandPower < this.noiseFloor) this.noiseFloor += (this.bandPower - this.noiseFloor) * 0.05;
    else this.noiseFloor += (this.bandPower - this.noiseFloor) * 0.0002;
    if (this.noiseFloor < 1e-12) this.noiseFloor = 1e-12;
  }

  private corrAt(s: number) {
    const z = this.z;
    let e = 0;
    let blockPower = 0;
    for (let b = 0; b < CORR_BLOCKS; b++) {
      let re = 0;
      let im = 0;
      for (let j = 0; j < CORR_BLOCK; j++) {
        const i = b * CORR_BLOCK + j;
        const k = (s + i * SPS) & z.mask;
        re += PREAMBLE[i] * z.re[k];
        im += PREAMBLE[i] * z.im[k];
        e += z.re[k] ** 2 + z.im[k] ** 2;
      }
      this.blockRe[b] = re;
      this.blockIm[b] = im;
      blockPower += re * re + im * im;
    }
    // This upper bound avoids trigonometry at ordinary noise / silence levels.
    if (e <= 1e-20 || blockPower < this.o.threshold * CORR_BLOCK * e)
      return { m: 0, cr: 0, ci: 0, omega: 0, adaptive: false };
    const original = this.syncScore(e, false);
    const adaptive = this.syncScore(e, true);
    return original.m >= adaptive.m ? original : adaptive;
  }

  private syncScore(e: number, adaptive: boolean) {
    let crossRe = 0, crossIm = 0;
    for (let b = 1; b < CORR_BLOCKS; b++) {
      const sign = adaptive ? SYNC_SIGNS[b] * SYNC_SIGNS[b - 1] : 1;
      const re = this.blockRe[b], im = this.blockIm[b];
      crossRe += sign * (re * this.blockRe[b - 1] + im * this.blockIm[b - 1]);
      crossIm += sign * (im * this.blockRe[b - 1] - re * this.blockIm[b - 1]);
    }
    const angle = Math.atan2(crossIm, crossRe);
    const omega = angle / CORR_BLOCK;
    let cr = 0;
    let ci = 0;
    for (let b = 0; b < CORR_BLOCKS; b++) {
      const phase = b * angle + (CORR_BLOCK - 1) * omega / 2;
      const sign = adaptive ? SYNC_SIGNS[b] : 1;
      const c = Math.cos(phase) * sign;
      const s = Math.sin(phase) * sign;
      cr += this.blockRe[b] * c + this.blockIm[b] * s;
      ci += this.blockIm[b] * c - this.blockRe[b] * s;
    }
    return { m: (cr * cr + ci * ci) / (PREAMBLE_LEN * e), cr, ci, omega, adaptive };
  }

  private run() {
    const z = this.z;
    const span = (PREAMBLE_LEN - 1) * SPS;
    // --- detection ---
    while (this.state === 'search' && this.nextS + span < z.end) {
      const s = this.nextS++;
      if (!z.valid(s)) continue;
      const { m, cr, ci, omega, adaptive } = this.corrAt(s);
      this.mHist[s & z.mask] = m;
      if (m > this.corrPeak) this.corrPeak = m;
      if (m >= this.o.threshold && (this.bestS < 0 || m > this.bestM)) {
        this.bestS = s;
        this.bestM = m;
        this.bestRe = cr;
        this.bestIm = ci;
        this.bestOmega = omega;
        this.bestAdaptive = adaptive;
      }
      if (this.bestS >= 0 && s >= this.bestS + 2 * SPS) {
        this.detect();
      }
    }
    // --- frame decoding ---
    if (this.state === 'header' && this.frame && z.end > this.frame.need) this.decodeHeader();
    if (this.state === 'payload' && this.frame && z.end > this.frame.need) this.decodePayload();
  }

  private detect() {
    const s = this.bestS;
    const mask = this.z.mask;
    const m0 = this.bestM;
    const mm = this.mHist[(s - 1) & mask];
    const mp = this.mHist[(s + 1) & mask];
    const den = mm - 2 * m0 + mp;
    let d = den < 0 ? (0.5 * (mm - mp)) / den : 0;
    if (d > 0.5) d = 0.5;
    if (d < -0.5) d = -0.5;
    // gain g such that z ~ g * p, p = b * e^{j pi/4}
    const c = Math.SQRT1_2 / PREAMBLE_LEN;
    const gRe = (this.bestRe + this.bestIm) * c;
    const gIm = (this.bestIm - this.bestRe) * c;
    const t0 = s + d;
    const headerSymbols = this.bestAdaptive ? ADAPTIVE_HEADER_SYMBOLS : HEADER_SYMBOLS;
    this.frame = { t0, corr: m0, gRe, gIm, omega: this.bestOmega, headerSymbols,
      coding: 'raw', mode: this.bestAdaptive ? 'bpsk' : 'legacy', need: this.needFor(t0, headerSymbols), len: -1 };
    this.state = 'header';
    this.bestS = -1;
    this.bestM = 0;
  }

  private needFor(t0: number, nAfter: number): number {
    return Math.ceil(t0 + (PREAMBLE_LEN + nAfter - 1) * SPS + (this.o.eqHalfTaps * SPS) / 2 + 4 * SPS + 4);
  }

  private decodeHeader() {
    const f = this.frame!;
    const legacy = f.mode === 'legacy';
    const r = this.demod(f, f.headerSymbols);
    const pn = pnSequence(r.llr.length);
    const llr = r.llr;
    for (let i = 0; i < llr.length; i++) if (pn[i]) llr[i] = -llr[i];
    const bits = viterbiDecode(llr, legacy ? HEADER_INFO_BITS : ADAPTIVE_HEADER_BITS);
    const bytes = bitsToBytes(bits);
    const len = bytes[0];
    const format = readFormat(bytes[1]);
    const mode = legacy ? 'legacy' : format?.mode;
    const valid = legacy ? crc8([len, 0x5a]) === bytes[1] : crc8(bytes.subarray(0, 2)) === bytes[2];
    if (!mode || !valid) {
      if (this.o.reportHeaderErrors && f.corr > 0.5) this.emit(f, r, { ok: false, error: 'header' });
      this.state = 'search';
      this.frame = null;
      return;
    }
    f.mode = mode;
    f.coding = legacy ? 'raw' : format!.coding;
    f.len = len;
    f.need = this.needFor(f.t0, f.headerSymbols + payloadSymbols(len, mode));
    this.state = 'payload';
    if (this.z.end > f.need) this.decodePayload();
  }

  private decodePayload() {
    const f = this.frame!;
    const nPay = payloadSymbols(f.len, f.mode);
    const r = this.demod(f, f.headerSymbols + nPay);
    const nh = f.mode === 'legacy' ? 2 * HEADER_SYMBOLS : ADAPTIVE_HEADER_SYMBOLS;
    const nb = payloadCodedBits(f.len);
    const pn = pnSequence(nh + nb);
    const rx = r.llr.subarray(nh);
    const order = interleaveOrder(nb);
    const llr = new Float32Array(nb);
    for (let j = 0; j < nb; j++) llr[order[j]] = pn[nh + j] ? -rx[j] : rx[j];
    const bits = viterbiDecode(llr, (f.len + 2) * 8);
    const bytes = bitsToBytes(bits);
    const payload = bytes.slice(0, f.len);
    const c = (bytes[f.len] << 8) | bytes[f.len + 1];
    const ok = crc16(payload) === c;
    this.emit(f, r, ok ? { ok: true, payload, payloadLen: f.len } : { ok: false, error: 'crc', payloadLen: f.len });
    this.state = 'search';
    this.nextS = Math.max(this.nextS, Math.floor(f.t0 + (PREAMBLE_LEN + f.headerSymbols + nPay) * SPS));
    this.frame = null;
  }

  private emit(
    f: FrameCtx,
    r: { snrDb: number; freqHz: number; driftPpm: number; constellation: Float32Array },
    extra: Partial<FrameResult> & { ok: boolean },
  ) {
    this.onFrame?.({
      mode: f.mode, baud: this.p.baud, coding: f.coding, wireBytes: f.len < 0 ? undefined : f.len,
      snrDb: r.snrDb,
      corr: f.corr,
      level: Math.hypot(f.gRe, f.gIm),
      freqOffsetHz: r.freqHz,
      timingDriftPpm: r.driftPpm,
      constellation: r.constellation,
      time: (f.t0 + RRC_SPAN * SPS * 0.5) / this.fd,
      ...extra,
    });
  }

  /** Cubic (Catmull-Rom) interpolation of z at fractional index t. */
  private sample(t: number, out: Float64Array, o: number) {
    const z = this.z;
    const i = Math.floor(t);
    const f = t - i;
    if (!z.valid(i - 1) || !z.valid(i + 2)) {
      out[o] = 0;
      out[o + 1] = 0;
      return;
    }
    const m = z.mask;
    const k0 = (i - 1) & m;
    const k1 = i & m;
    const k2 = (i + 1) & m;
    const k3 = (i + 2) & m;
    let p0 = z.re[k0];
    let p1 = z.re[k1];
    let p2 = z.re[k2];
    let p3 = z.re[k3];
    out[o] = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
    p0 = z.im[k0];
    p1 = z.im[k1];
    p2 = z.im[k2];
    p3 = z.im[k3];
    out[o + 1] = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
  }

  /** Equalise + track a frame from its preamble start; returns soft bits for the nAfter symbols following the preamble. */
  private demod(f: FrameCtx, nAfter: number) {
    const N = PREAMBLE_LEN;
    const legacy = f.mode === 'legacy';
    const preamble = legacy ? PREAMBLE : ADAPTIVE_PREAMBLE;
    const D = this.o.eqHalfTaps;
    const M = 2 * D + 1;
    const half = SPS / 2;
    const x = new Float64Array(2 * M);
    const t0 = f.t0;

    // ---- least-squares equaliser from preamble ----
    const Rr = new Float64Array(M * M);
    const Ri = new Float64Array(M * M);
    const rr = new Float64Array(M);
    const ri = new Float64Array(M);
    for (let k = 0; k < N; k++) {
      const tk = t0 + k * SPS;
      for (let d = 0; d < M; d++) this.sample(tk + (d - D) * half, x, 2 * d);
      const c = Math.cos(k * f.omega);
      const s = Math.sin(k * f.omega);
      const pr = preamble[k] * INV_SQRT2 * (c - s);
      const pi = preamble[k] * INV_SQRT2 * (c + s);
      for (let a = 0; a < M; a++) {
        const xar = x[2 * a];
        const xai = -x[2 * a + 1]; // conj
        for (let b = 0; b < M; b++) {
          const xbr = x[2 * b];
          const xbi = x[2 * b + 1];
          Rr[a * M + b] += xar * xbr - xai * xbi;
          Ri[a * M + b] += xar * xbi + xai * xbr;
        }
        rr[a] += xar * pr - xai * pi;
        ri[a] += xar * pi + xai * pr;
      }
    }
    let tr = 0;
    for (let a = 0; a < M; a++) tr += Rr[a * M + a];
    const lambda = (1e-2 * tr) / M + 1e-15;
    for (let a = 0; a < M; a++) Rr[a * M + a] += lambda;
    const sol = solveComplex(Rr, Ri, rr, ri, M);
    const wr = new Float64Array(M);
    const wi = new Float64Array(M);
    if (sol) {
      wr.set(sol.re);
      wi.set(sol.im);
    } else {
      const gg = f.gRe * f.gRe + f.gIm * f.gIm || 1;
      wr[D] = f.gRe / gg;
      wi[D] = -f.gIm / gg;
    }
    const sigPow = Math.max(1e-20, (tr / N / M) * 1); // avg |x|^2 per tap

    // ---- tracking loop ----
    const total = N + nAfter;
    const headerMode = legacy ? 'qpsk' : 'bpsk';
    const llr = new Float32Array(f.headerSymbols * BITS_PER_SYMBOL[headerMode] + (nAfter - f.headerSymbols) * BITS_PER_SYMBOL[f.mode]);
    let bit = 0;
    // Adaptive captures show only payload symbols, since the header has its own constellation.
    const plotFrom = !legacy && nAfter > f.headerSymbols ? f.headerSymbols : 0;
    const plotted = nAfter - plotFrom;
    const constellation = new Float32Array(2 * plotted);
    let theta = 0;
    let nu = f.omega;
    let tau = 0;
    const alpha = 0.06;
    const beta = 0.0015;
    const mu = this.o.mu;
    const gamma = 0.004 * SPS;
    let prevCr = 0;
    let prevCi = 0;
    let errAcc = 0;
    for (let k = 0; k < total; k++) {
      const tk = t0 + k * SPS + tau;
      let xp = 1e-12;
      for (let d = 0; d < M; d++) {
        this.sample(tk + (d - D) * half, x, 2 * d);
        xp += x[2 * d] * x[2 * d] + x[2 * d + 1] * x[2 * d + 1];
      }
      let yr = 0;
      let yi = 0;
      for (let d = 0; d < M; d++) {
        yr += wr[d] * x[2 * d] - wi[d] * x[2 * d + 1];
        yi += wr[d] * x[2 * d + 1] + wi[d] * x[2 * d];
      }
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const qr = yr * c + yi * s; // y * e^{-j theta}
      const qi = yi * c - yr * s;
      let ar: number;
      let ai: number;
      if (k < N) {
        ar = preamble[k] * INV_SQRT2;
        ai = ar;
      } else {
        const mode = k < N + f.headerSymbols ? headerMode : f.mode;
        const label = sliceSymbol(qr, qi, mode, llr, bit);
        bit += BITS_PER_SYMBOL[mode];
        [ar, ai] = POINTS[mode][label];
      }
      // phase error
      const pe = Math.atan2(qi * ar - qr * ai, qr * ar + qi * ai);
      // equaliser error in equaliser domain: a*e^{j theta} - y
      const er = ar * c - ai * s - yr;
      const ei = ar * s + ai * c - yi;
      const g = mu / xp;
      for (let d = 0; d < M; d++) {
        const xr = x[2 * d];
        const xi = -x[2 * d + 1];
        wr[d] += g * (er * xr - ei * xi);
        wi[d] += g * (er * xi + ei * xr);
      }
      theta += alpha * pe + nu;
      nu += beta * pe;
      // Gardner timing on pre-equaliser centre/mid samples
      const cr = x[2 * D];
      const ci = x[2 * D + 1];
      if (this.o.timingTracking && k > 0) {
        const mr = x[2 * (D - 1)];
        const mi = x[2 * (D - 1) + 1];
        const et = ((cr - prevCr) * mr + (ci - prevCi) * mi) / sigPow;
        tau -= gamma * Math.max(-1, Math.min(1, et));
        if (tau > 3 * SPS) tau = 3 * SPS;
        if (tau < -3 * SPS) tau = -3 * SPS;
      }
      prevCr = cr;
      prevCi = ci;
      if (k >= N + plotFrom) {
        const j = k - N - plotFrom;
        constellation[2 * j] = qr;
        constellation[2 * j + 1] = qi;
        errAcc += (qr - ar) ** 2 + (qi - ai) ** 2;
      }
    }
    const sigma2 = Math.max(1e-4, errAcc / Math.max(1, plotted));
    const scale = (2 * Math.SQRT2) / sigma2;
    for (let i = 0; i < llr.length; i++) llr[i] = Math.max(-50, Math.min(50, llr[i] * scale));
    return {
      llr,
      constellation,
      snrDb: 10 * Math.log10(1 / sigma2),
      freqHz: (nu * this.p.baud) / (2 * Math.PI),
      driftPpm: (tau / (total * SPS)) * 1e6,
    };
  }
}
