import { defaultPlayerName, playerNameError } from './player';
import { Demodulator, type FrameResult } from './modem/demodulator';
import { modulate } from './modem/modulator';
import { CARRIER_OPTIONS, type WireMode } from './modem/params';
import { AcousticLink } from './net/acoustic-link';
import type { TextDelivery } from './net/text-receipt';
import type { SpeedResult } from './net/speed-test';
import { radio } from './net/radio';
import { Check, EntryKind, Role, Table, type TransmissionTiming } from './net/table';
import { loadPlayerId, loadPlayerName, loadRadioSettings, savePlayerName } from './settings';

export { CARRIER_OPTIONS };
export { MAX_NAME_BYTES, MAX_TEXT_BYTES } from './net/table';
export { SPEED_BLOCK_BYTES, SPEED_BLOCKS } from './net/table-frame';

type Phase = 'off' | 'starting' | 'listening' | 'sending';
type Entry = { id: number; time: number; kind: EntryKind; text: string };
export interface DiagnosticFrame {
  result: FrameResult;
  source: 'microphone' | 'self-test';
  time: number;
  carrierHz: number;
}
export interface StationState {
  phase: Phase;
  role: Role | null;
  name: string;
  carrierHz: number;
  baud: number;
  volume: number;
  sampleRate: number | null;
  peer: number | null;
  peers: readonly { id: number; name: string; mode: WireMode }[];
  sent: number;
  received: number;
  failed: number;
  check: Check;
  error: string | null;
  entries: readonly Entry[];
  frame: DiagnosticFrame | null;
  messageTiming: TransmissionTiming | null;
  controlTiming: TransmissionTiming | null;
  speed: SpeedResult | null;
  delivery: TextDelivery | null;
}

const encoder = new TextEncoder();

function micError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Microphone access was denied. Allow it in the browser’s site settings, then try again.';
    if (error.name === 'NotFoundError') return 'No microphone is available. Select the phone’s built-in microphone and try again.';
    if (error.name === 'NotReadableError') return 'The microphone is busy. Close other apps using it and try again.';
  }
  return error instanceof Error ? error.message : 'Could not open the radio. Try again.';
}

class Station {
  private readonly id = loadPlayerId();
  private readonly listeners = new Set<(state: StationState) => void>();
  private table: Table | null = null;
  private link: AcousticLink | null = null;
  private phase: Phase = 'off';
  private role: Role | null = null;
  private name = loadPlayerName();
  private error: string | null = null;
  private failed = 0;
  private entries: Entry[] = [];
  private entryId = 0;
  private frame: DiagnosticFrame | null = null;
  private generation = 0;
  private stopping: Promise<void> | null = null;

  constructor() {
    radio.onTx(tx => {
      if (!this.table) return;
      this.phase = tx ? 'sending' : 'listening';
      this.notify();
    });
    radio.onFrame((frame, hz) => {
      if (!this.table || hz !== radio.settings.modem.carrierHz) return;
      this.frame = { result: frame, source: 'microphone', time: Date.now(), carrierHz: hz };
      if (!frame.ok) this.failed++;
      this.notify();
    });
    radio.onInterrupted = () => {
      void this.stop();
      this.report('error', 'The microphone disconnected. Reopen the station to listen again.');
    };
  }

  private get state(): StationState {
    const t = this.table;
    return {
      phase: this.phase, role: this.role, name: this.name,
      carrierHz: radio.settings.modem.carrierHz, baud: radio.settings.modem.baud, volume: radio.settings.audio.volume,
      sampleRate: t ? radio.sampleRate : null,
      peer: t?.lastPeer ?? null,
      peers: Array.from(t?.peers ?? [], ([id, name]) => ({ id, name, mode: t!.modeFor(id) })),
      sent: t?.sent ?? 0, received: t?.received ?? 0, failed: this.failed,
      check: t?.check ?? 'idle', error: this.error, entries: this.entries,
      frame: this.frame, messageTiming: t?.messageTiming ?? null, controlTiming: t?.controlTiming ?? null,
      speed: t?.speed.result ?? null, delivery: t?.receipts.last ?? null,
    };
  }

  subscribe(listener: (s: StationState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    const state = this.state;
    for (const listener of this.listeners) listener(state);
  }

  private report(kind?: EntryKind, text?: string) {
    if (kind && text) {
      if (kind === 'error') this.error = text;
      this.entries = [{ id: ++this.entryId, time: Date.now(), kind, text }, ...this.entries].slice(0, 50);
    }
    this.notify();
  }

  private openTable(role: Role) {
    const link = new AcousticLink(radio);
    try {
      this.table = new Table(link, role, this.id, this.name, (kind, text) => this.report(kind, text));
      this.link = link;
    } catch (e) {
      link.close();
      throw e;
    }
  }

  private closeTable() {
    this.table?.close();
    this.link?.close();
    this.table = null;
    this.link = null;
  }

  async start(role: Role, name = ''): Promise<boolean> {
    if (this.phase !== 'off' || this.stopping) return false;
    const chosen = name.trim() || defaultPlayerName(this.id);
    const error = playerNameError(chosen);
    if (error) {
      this.report('error', error);
      return false;
    }
    const generation = ++this.generation;
    this.name = chosen;
    savePlayerName(name);
    this.role = role;
    this.phase = 'starting';
    this.frame = null;
    this.error = null;
    this.notify();
    try {
      await radio.start();
      if (generation !== this.generation) return false;
      this.openTable(role);
      this.phase = 'listening';
      this.failed = 0;
      this.report('system', role === 'host' ? 'Table open. Crew can join now.' : 'Calling the host.');
      if (role === 'crew') void this.table!.checkLink();
      return true;
    } catch (e) {
      if (generation !== this.generation) return false;
      await this.stop();
      this.report('error', micError(e));
      return false;
    }
  }

  async stop() {
    if (this.stopping) return this.stopping;
    this.generation++;
    this.closeTable();
    this.role = null;
    this.phase = 'off';
    this.error = null;
    this.failed = 0;
    this.stopping = radio.stop();
    this.notify();
    try { await this.stopping; }
    finally { this.stopping = null; this.notify(); }
  }

  async checkLink(): Promise<boolean> {
    this.error = null;
    return this.table?.checkLink() ?? false;
  }

  async sendText(text: string): Promise<boolean> {
    this.error = null;
    return this.table?.sendText(text) ?? false;
  }

  async testSpeed(peerId: number): Promise<boolean> {
    this.error = null;
    return this.table?.testSpeed(peerId) ?? false;
  }

  refreshPreferences() {
    if (this.phase !== 'off') return;
    radio.settings = loadRadioSettings();
    this.name = loadPlayerName();
    this.notify();
  }

  configure(update: { carrierHz?: number; volume?: number }) {
    const { carrierHz, volume } = update;
    if (this.phase === 'sending' || this.phase === 'starting') return;
    const retune = carrierHz !== undefined && carrierHz !== radio.settings.modem.carrierHz;
    if (retune) {
      if (!CARRIER_OPTIONS.some(hz => hz === carrierHz)) return;
      try { radio.validateCarrier(carrierHz); }
      catch (e) { this.report('error', micError(e)); return; }
      this.closeTable();
      radio.setCarriers([]);
      this.frame = null;
      radio.settings.modem.carrierHz = carrierHz;
    }
    if (volume !== undefined && Number.isFinite(volume))
      radio.settings.audio.volume = Math.min(1, Math.max(0, volume));
    radio.applySettings(false);
    this.error = null;
    if (retune && this.role) {
      this.openTable(this.role);
      this.failed = 0;
      this.report('system', 'Carrier changed. Checking this channel starts a new roster.');
      if (this.role === 'crew') void this.table!.checkLink();
    }
    this.notify();
  }

  /** A memory-only PCM loopback. No microphone, speaker or pretend peer. */
  selfTest(): boolean {
    const fs = radio.sampleRate;
    const params = radio.settings.modem;
    try {
      const payload = encoder.encode('Sonar Link');
      const wave = modulate(payload, fs, params);
      const rx = new Demodulator(fs, params);
      let matched = false;
      rx.onFrame = f => {
        this.frame = { result: f, source: 'self-test', time: Date.now(), carrierHz: params.carrierHz };
        if (f.ok && f.payload?.length === payload.length && f.payload.every((v, i) => v === payload[i])) matched = true;
      };
      const pad = new Float32Array(Math.ceil(fs / 5));
      rx.push(pad);
      rx.push(wave);
      rx.push(pad);
      this.report(matched ? 'system' : 'error', matched ? 'Local self-test passed. Encoded and decoded in memory.' : 'Local self-test failed.');
      return matched;
    } catch (e) { this.report('error', micError(e)); return false; }
  }

  level(): number { return this.table ? Math.min(1, radio.level) : 0; }

  receiver() {
    const demod = this.table && radio.demodFor(radio.settings.modem.carrierHz);
    if (!demod || radio.transmitting) return null;
    return {
      state: demod.receiveState, busy: demod.busy, peak: demod.corrPeak,
      aboveFloorDb: demod.bandPower > 1e-12 ? 10 * Math.log10(demod.bandPower / demod.noiseFloor) : null,
    };
  }

  clearLog() {
    this.entries = [];
    this.error = null;
    this.notify();
  }
}

export const station = new Station();
