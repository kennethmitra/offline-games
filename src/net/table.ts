/** Small diagnostic frames on one shared carrier. Game sessions can use the same Link with FDMA. */
import { controlFor, profileFromId, profileId, type WireMode } from '../modem/params';
import { defaultPlayerName } from '../player';
import { commonMode, PeerRate } from './rate-control';
import { TextReceipts } from './text-receipt';
import { LinkSpeedTest } from './speed-test';
import { encodeTableFrame, MAX_TEXT_BYTES, parseTableFrame, Signal, TABLE_HEADER_BYTES, type TableFrame } from './table-frame';
export { encodeTableFrame, MAX_NAME_BYTES, MAX_TEXT_BYTES, Signal, type TableFrame } from './table-frame';
import type { Link } from './link';

export type Role = 'host' | 'crew';
export type Check = 'idle' | 'waiting' | 'confirmed' | 'timeout';
export type EntryKind = 'system' | 'sent' | 'received' | 'error';
const encoder = new TextEncoder();

type Changed = (kind?: EntryKind, text?: string) => void;
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export type WaitStage = 'queued' | 'turnaround' | 'busy' | 'backoff' | 'audio';
export interface TransmissionTiming {
  signal: Signal;
  attempt: number;
  mode: WireMode;
  stage: WaitStage | 'playing' | 'sent' | 'failed' | 'cancelled';
  requestedAt: number;
  stageSince: number;
  startedAt: number | null;
  airtimeMs: number;
  waits: Record<WaitStage, number>;
}

// Reserve time for the other station's 200 ms echo blanking, or its pending protocol reply.
function dataGuardMs(type: Signal): number {
  if (type === Signal.RollCall) return 3450; // A fresh crew call can wait up to 3250 ms.
  if (type === Signal.Join || type === Signal.Welcome || type === Signal.SpeedRequest) return 750;
  if (type === Signal.Text) return 700; // Allow the sender's output tail and microphone turnaround.
  return 380;
}

/**
 * A crew call contains a fresh token. Only its addressed welcome confirms the
 * host to that crew. The host lists the crew after receiving the token back.
 * This also lets the host retry a lost final receipt without duplicating a peer.
 */
export class Table {
  readonly peers = new Map<number, string>();
  private names = new Map<number, string>();
  hostId: number | null;
  lastPeer: number | null = null;
  check: Check = 'idle';
  sent = 0;
  received = 0;
  readonly speed: LinkSpeedTest;
  readonly receipts: TextReceipts;
  private rates = new Map<number, PeerRate>();
  private feedbackIndex = 0;
  messageTiming: TransmissionTiming | null = null;
  controlTiming: TransmissionTiming | null = null;
  private closed = false;
  private sequence = 1 + Math.floor(Math.random() * 65535);
  private checkToken = 0;
  private calledHost = 0;
  private controlQueue = Promise.resolve();
  private dataQueue = Promise.resolve();
  private pendingControl = 0;
  private playing = false;
  private listenUntil = 0;
  private dataGuardUntil = 0;
  private upgradeTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private offers = new Map<number, { token: number; name: string; mode: WireMode; timer?: ReturnType<typeof setTimeout> }>();

  constructor(private link: Link, readonly role: Role, readonly id: number, readonly name: string, private changed: Changed) {
    const timeout = 1800 + link.airtimeMs(TABLE_HEADER_BYTES + 1, 'bpsk-150');
    this.receipts = new TextReceipts(() => this.changed(), timeout);
    this.speed = new LinkSpeedTest((type, to, token, body, current, mode) =>
      this.send(type, to, token, body, current, 1, mode ?? this.controlMode(to)),
      () => this.changed(), timeout, peer => this.modeFor(peer),
      (peer, mode, count, total) => this.rates.get(peer)?.observe(mode, count, total));
    this.hostId = role === 'host' ? id : null;
    link.listen([0]);
    link.onFrame = (bytes, _channel, mode = 'legacy') => {
      const frame = parseTableFrame(bytes);
      if (frame && frame.from !== id && !this.closed) {
        if (frame.type === Signal.Join || frame.type === Signal.Welcome) this.names.set(frame.from, frame.body);
        this.reserveReplyWindow(frame.type);
        this.receive(frame, mode);
      }
    };
  }

  close() {
    this.closed = true;
    this.speed.close();
    this.receipts.close();
    clearTimeout(this.upgradeTimer);
    this.link.onFrame = null;
    clearTimeout(this.retryTimer);
    for (const offer of this.offers.values()) clearTimeout(offer.timer);
    this.offers.clear();
  }

  modeFor(peer: number): WireMode { return this.rates.get(peer)?.next ?? 'legacy'; }
  private controlMode(peer: number): WireMode { return controlFor(this.modeFor(peer)); }

  private nextToken() {
    this.sequence = this.sequence % 65535 + 1;
    return this.sequence;
  }

  private reserveReplyWindow(type: Signal) {
    this.dataGuardUntil = Math.max(this.dataGuardUntil, Date.now() + dataGuardMs(type));
  }

  private mark(timing: TransmissionTiming, stage: TransmissionTiming['stage']) {
    if (timing.stage === stage) return;
    const now = performance.now();
    const previous = timing.stage;
    if (previous !== 'playing' && previous !== 'sent' && previous !== 'failed' && previous !== 'cancelled')
      timing.waits[previous] += now - timing.stageSince;
    timing.stage = stage;
    timing.stageSince = now;
    if (stage === 'playing') timing.startedAt = now;
    if (!this.closed && (this.messageTiming === timing || this.controlTiming === timing)) this.changed();
  }

  /** Listen before transmitting. Responses get shorter backoffs than fresh calls. */
  private send(type: Signal, to: number, token: number, body: string | Uint8Array = '', current = () => true, attempt = 1, mode: WireMode = 'legacy', from = this.id): Promise<boolean> {
    const text = type === Signal.Text && from === this.id;
    const usesDataQueue = type === Signal.Text || type === Signal.SpeedBlock || type === Signal.SpeedRequest;
    const frame = encodeTableFrame({ type, from, to, token, body });
    const requestedAt = performance.now();
    const timing: TransmissionTiming = {
      signal: type, attempt, mode, stage: 'queued', requestedAt, stageSince: requestedAt, startedAt: null,
      airtimeMs: this.link.airtimeMs(frame.length, mode),
      waits: { queued: 0, turnaround: 0, busy: 0, backoff: 0, audio: 0 },
    };
    if (text) this.messageTiming = timing;
    else if (!usesDataQueue) {
      if (type !== Signal.SpeedReport && type !== Signal.TextReceipt) this.controlTiming = timing;
      this.pendingControl++;
    }
    this.changed();

    const sendWhenClear = async () => {
      if (this.closed || !current()) return false;
      const response = type === Signal.Welcome || type === Signal.Receipt || type === Signal.SpeedReport || type === Signal.TextReceipt;
      const backoff = (afterBusy = false) => {
        if (usesDataQueue) return afterBusy ? 650 + Math.random() * 220 : 80 + Math.random() * 200;
        return response ? 380 + Math.random() * 80 : 950 + Math.random() * (2300 * attempt);
      };
      let delay = backoff();
      let clearSince = Date.now();
      const deadline = clearSince + 22_000;
      for (;;) {
        if (this.closed || !current()) return false;
        const now = Date.now();
        const guard = usesDataQueue ? Math.max(this.listenUntil, this.dataGuardUntil) : this.listenUntil;
        if (this.playing || (usesDataQueue && this.pendingControl > 0)) {
          if (usesDataQueue) clearSince = now;
          this.mark(timing, 'queued');
        } else if (this.link.isBusy(0)) {
          clearSince = now;
          delay = backoff(true);
          this.mark(timing, 'busy');
        } else if (now < guard) {
          // Phones hearing the same frame share a guard. Stagger their starts after it ends.
          if (usesDataQueue && timing.stage === 'busy') delay = backoff();
          if (usesDataQueue) clearSince = now;
          this.mark(timing, 'turnaround');
        } else if (now - clearSince < delay) {
          this.mark(timing, 'backoff');
        } else {
          break;
        }
        if (now >= deadline) throw new Error('Channel busy. Wait a moment and try again.');
        await sleep(usesDataQueue ? 20 : 70);
      }
      this.playing = true;
      try {
        this.mark(timing, 'audio');
        await this.link.send(frame, 0, durationMs => {
          timing.airtimeMs = durationMs;
          this.mark(timing, 'playing');
        }, mode);
      } finally {
        this.playing = false;
      }
      if (this.closed) return false;
      if (!usesDataQueue) this.reserveReplyWindow(type);
      // A different crew may already be queued. Keep the half-duplex host in
      // receive mode long enough for this crew's receipt before welcoming it.
      if (type === Signal.Welcome) this.listenUntil = Date.now() + 750 + this.link.airtimeMs(TABLE_HEADER_BYTES, mode);
      this.sent++;
      this.mark(timing, 'sent');
      this.changed();
      return true;
    };
    // Local control replies may pass data still waiting for air. Actual playback is exclusive.
    const job = (usesDataQueue ? this.dataQueue : this.controlQueue).then(sendWhenClear).then(sent => {
      if (!sent) this.mark(timing, 'cancelled');
      return sent;
    }).catch((error: unknown) => {
      this.mark(timing, 'failed');
      if (!this.closed) this.changed('error', error instanceof Error ? error.message : 'Transmission failed.');
      return false;
    });
    if (usesDataQueue) this.dataQueue = job.then(() => {});
    else this.controlQueue = job.then(() => { this.pendingControl--; });
    return job;
  }

  testSpeed(peer: number): Promise<boolean> {
    if (!this.peers.has(peer)) return Promise.resolve(false);
    return this.speed.start(peer, this.nextToken());
  }

  checkLink(): Promise<boolean> {
    if (this.closed || this.check === 'waiting') return Promise.resolve(false);
    return this.beginCheck(this.nextToken(), this.role === 'crew' ? this.hostId ?? 0 : 0);
  }

  private beginCheck(token: number, target: number, initial: WireMode = 'bpsk'): Promise<boolean> {
    clearTimeout(this.retryTimer);
    this.checkToken = token;
    this.calledHost = target;
    this.check = 'waiting';
    this.changed();
    const waiting = () => this.checkToken === token && this.check === 'waiting' && !this.closed;
    const attempt = async (number: number): Promise<boolean> => {
      const host = this.role === 'host';
      const mode = number % 2 ? controlFor(initial) : 'bpsk-150';
      const sent = await this.send(host ? Signal.RollCall : Signal.Join, target, token, host ? '' : this.name, waiting, number, mode);
      if (!waiting()) return sent;
      this.retryTimer = setTimeout(() => {
        if (!waiting()) return;
        if (number < (host ? 3 : 5)) void attempt(number + 1);
        else {
          this.check = 'timeout';
          this.changed('system', 'No reply. Check the other phones’ carrier and move them closer.');
        }
      }, (host ? 13_000 : 5500) + Math.random() * 2000);
      return sent;
    };
    return attempt(1);
  }

  async sendText(text: string): Promise<boolean> {
    const body = text.trim();
    if (!body || encoder.encode(body).length > MAX_TEXT_BYTES) {
      this.changed('error', `Use a message of 1–${MAX_TEXT_BYTES} UTF-8 bytes.`);
      return false;
    }
    if (!this.hostId || !this.peers.size) {
      this.changed('error', 'Complete a link check with another phone first.');
      return false;
    }
    const token = this.nextToken();
    const peers = [...this.peers.keys()];
    const choose = () => commonMode(peers.map(id => this.modeFor(id)));
    let sent: boolean;
    if (choose() === 'legacy') {
      this.receipts.last = null;
      sent = await this.send(Signal.Text, this.hostId, token, body);
    } else {
      // Everyone at the table can hear this text; only the selected member answers.
      const peer = peers[this.feedbackIndex++ % peers.length];
      sent = await this.receipts.transmit(peer, token, choose,
        (mode, attempt) => this.send(Signal.Text, peer, token, body, undefined, attempt, mode),
        (mode, delivered) => this.rates.get(peer)?.observe(mode, delivered));
    }
    if (sent) this.changed('sent', body);
    return sent;
  }

  private confirmed(id: number, name: string, token: number, mode: WireMode) {
    if (mode === 'legacy') this.rates.delete(id);
    else if (!this.rates.has(id)) this.rates.set(id, new PeerRate(mode));
    const fresh = !this.peers.has(id);
    const rechecked = this.role === 'host' || this.check === 'waiting';
    this.peers.set(id, name);
    // A busy table can pair two updated phones on a compatibility retry.
    // One quiet, optional modern call recovers their adaptive modes automatically.
    if (fresh && this.role === 'crew' && mode === 'legacy') {
      this.upgradeTimer = setTimeout(() => {
        if (!this.closed && this.check === 'confirmed' && this.checkToken === token && !this.rates.has(id))
          void this.send(Signal.Join, id, token, this.name, undefined, 1, 'bpsk');
      }, 8000 + Math.random() * 3000);
    }
    this.lastPeer = id;
    if (this.check !== 'waiting' || this.checkToken === token) {
      this.check = 'confirmed';
      clearTimeout(this.retryTimer);
    }
    if (fresh) this.changed('received', `Two-way link with ${name}.`);
    else if (rechecked) this.changed('received', `Link rechecked with ${name}.`);
    else this.changed();
  }

  private receive(f: TableFrame, mode: WireMode) {
    const { type, from, to, token, body } = f;
    if (type === Signal.TextReceipt) {
      const used = profileFromId(body[0]);
      if (to === this.id && used && this.receipts.acknowledge(from, token, used)) {
        this.received++;
        this.changed();
      }
      return;
    }
    if (type === Signal.SpeedBlock || type === Signal.SpeedRequest || type === Signal.SpeedReport) {
      if (to !== this.id || !this.peers.has(from)) return;
      this.received++;
      this.speed.receive(type, from, token, body, mode);
      this.changed();
      return;
    }
    if (type === Signal.Text) {
      const fromOurHost = this.role === 'crew' && from === this.hostId;
      if (to !== this.hostId && !(mode !== 'legacy' && fromOurHost)) return;
      if (this.role === 'host' && !this.peers.has(from)) return;
      const fresh = this.receipts.firstReception(from, token);
      if (fresh) {
        this.received++;
        this.changed('received', `${this.peers.get(from) ?? this.names.get(from) ?? defaultPlayerName(from)} · ${body}`);
      }
      if (mode !== 'legacy' && to === this.id) {
        void this.send(Signal.TextReceipt, from, token, Uint8Array.of(profileId(mode)), undefined, 1, controlFor(mode));
        // Older crew listen on the original table waveform. Relay an uplink once for them.
        if (fresh && this.role === 'host' && [...this.peers.keys()].some(p => !this.rates.has(p)))
          void this.send(Signal.Text, this.id, token, body, undefined, 1, 'legacy', from);
      }
      return;
    }
    if (this.role === 'host') {
      if (type === Signal.Join && (to === 0 || to === this.id)) {
        this.received++;
        this.offer(from, body, token, mode);
      } else if (type === Signal.Receipt && to === this.id) {
        const offer = this.offers.get(from);
        if (!offer || offer.token !== token) return;
        this.received++;
        clearTimeout(offer.timer);
        this.offers.delete(from);
        this.confirmed(from, offer.name, token, mode);
      }
    } else if (type === Signal.RollCall && to === 0 && (!this.hostId || from === this.hostId)) {
      this.received++;
      if (this.checkToken !== token || this.calledHost !== from || this.check === 'timeout') void this.beginCheck(token, from, mode);
    } else if (type === Signal.Welcome && to === this.id && token === this.checkToken &&
        (!this.calledHost || this.calledHost === from) && (!this.hostId || this.hostId === from) &&
        (this.check === 'waiting' || this.check === 'confirmed')) {
      this.received++;
      this.hostId = from;
      this.confirmed(from, body, token, mode);
      void this.send(Signal.Receipt, from, token, '', undefined, 1, controlFor(mode));
    } else return;
    this.changed();
  }

  private offer(to: number, name: string, token: number, mode: WireMode) {
    const previous = this.offers.get(to);
    if (previous?.token === token && previous.mode === mode) return;
    clearTimeout(previous?.timer);
    const offer = { token, name, mode, timer: undefined as ReturnType<typeof setTimeout> | undefined };
    this.offers.set(to, offer);
    const pending = () => this.offers.get(to) === offer;
    const welcome = async (attempt: number) => {
      await this.send(Signal.Welcome, to, token, this.name, pending, attempt, controlFor(mode));
      if (this.closed || !pending()) return;
      offer.timer = setTimeout(() => {
        if (!pending()) return;
        if (attempt < 3) void welcome(attempt + 1);
        else this.offers.delete(to);
      }, 3600 + Math.random() * 1200);
    };
    void welcome(1);
  }
}
