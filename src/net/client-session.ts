import { controlFor, profileFromId, profileId, type WireMode } from '../modem/params';
import { newPlayerId } from '../player';
import { readBatch, sameBytes } from '../play/turn-batch';
import { type LogEntry, logPacketSize, NO_INDEX, type Packet, SLOT_SYSTEM, SRC_HOST, SRC_NONE, T } from './packet';
import { PeerRate, transferWithFeedback } from './rate-control';
import { channelForSlot, SessionBase, SYS_REVEAL } from './session-base';

export type SubmitResult = { ok: true } | { ok: false; reason: 'rejected'; code: number } | { ok: false; reason: 'timeout' };

interface PendingProposal {
  pseq: number;
  turn: number;
  after: number;
  data: Uint8Array;
  heard: { channel: number; mode: WireMode } | null;
  result: SubmitResult | null;
}

export class ClientSession extends SessionBase {
  playerId = 0;
  joinState: 'idle' | 'joining' | 'joined' | 'full' | 'failed' = 'idle';
  /** Highest contiguous index applied. */
  have = -1;
  private seals = { turn:0, mask:0 };
  get locked() {
    if (this.seals.turn !== this.game.simultaneous?.turn) return [];
    return this.players.filter(p => this.seals.mask & (1 << p.slot)).map(p => p.slot);
  }
  private pending = new Map<number, LogEntry>();
  private pseq = 0;
  private outstanding: PendingProposal | null = null;
  private hostLogLen = 0;
  private slotsOpenAt = 0;
  private ackSequence = 0;
  private lastAckThrough = -1;
  private preferredChannel: number | null = null;
  private readonly rates = new Map<number, PeerRate>();
  private get guestCount() { return Math.max(1, this.players.length - 1); }
  private ackMode: WireMode = 'bpsk';
  private get receiptSlotMs() { return this.airtime(6, this.ackMode) + 800; }

  private seatsOn(channel: number) {
    return this.players.filter(p => p.slot > 0 && (channel === 0 || channelForSlot(p.slot, this.link.numChannels) === channel));
  }

  /** A dedicated uplink can transmit as soon as the host is quiet. Seats sharing
   * a carrier take turns measured from a host broadcast, including on fallback. */
  private async sendProposal(packet: Packet, channel: number, mode: WireMode, retry: boolean, complete: () => boolean): Promise<boolean> {
    const seats = this.seatsOn(channel);
    if (seats.length <= 1) return this.send(packet, channel, [0], mode, 0, () => !complete());
    const slotMs = this.airtime(12, 'bpsk-150') + this.airtime(7, 'bpsk-150') + 1350;
    // A peer can miss the timing anchor that its neighbor heard. Vary a retry's
    // phase so two unsynchronized seats cannot collide at the same point forever.
    const phase = retry ? Math.random() * slotMs : 0;
    const start = seats.findIndex(p => p.slot === this.slot) * slotMs;
    const cycle = seats.length * slotMs;
    while (!this.closed && !complete()) {
      const anchor = this.slotsOpenAt;
      const elapsed = this.clock.now() - anchor - phase;
      const offset = elapsed < 0 ? elapsed : elapsed % cycle;
      const wait = offset < start ? start - offset : offset > start + 280 ? cycle + start - offset : 0;
      if (wait > 0) { await this.notifier.wait(wait); continue; }
      const latest = this.clock.now() - offset + start + 650;
      if (await this.send(packet, channel, [0], mode, 0, () => anchor === this.slotsOpenAt && this.clock.now() <= latest && !complete())) return true;
    }
    return complete();
  }
  private proposalChannel(attempt: number) {
    const assigned = this.myChannel;
    const preferShared = this.preferredChannel === 0 && this.pseq % 3 !== 0;
    const first = preferShared ? 0 : assigned;
    return (attempt - 1) % 4 < 2 ? first : (first === 0 ? assigned : 0);
  }

  private modeFor(channel: number): WireMode {
    const limit = this.link.uplinkBaudLimit?.(channel, this.guestCount) ?? 600;
    return this.rates.get(channel)?.nextWithin(limit) ?? 'legacy';
  }

  get myChannel(): number {
    const channel = channelForSlot(this.slot, this.link.numChannels);
    return this.link.supportsChannel?.(channel) === false ? 0 : channel;
  }

  /** Join a hosted game. Pass a saved player ID to rejoin the same slot after a reload. */
  async join(playerId = newPlayerId()): Promise<boolean> {
    this.playerId = playerId;
    this.joinState = 'joining';
    this.link.listen([0]);
    this.setStatus('Calling the host…');
    for (let attempt = 0; attempt < 8 && !this.closed && this.joinState === 'joining'; attempt++) {
      const mode = attempt % 2 === 0 ? 'bpsk' : 'bpsk-150';
      // Unseated phones may call at the same instant without hearing one another.
      // Spread discovery across the band and retry on the known table carrier.
      const lanes = this.link.numChannels - 1;
      let channel = 0;
      if (lanes && attempt % 2 === 0) {
        const candidate = 1 + (attempt === 0 ? playerId % lanes : Math.floor(Math.random() * lanes));
        if (this.link.supportsChannel?.(candidate) !== false) channel = candidate;
      }
      await this.send(
        { type: T.Join, session: 0, src: SRC_NONE, playerId: this.playerId, gameId: this.gameId, name: this.name, adaptive: true, lobbyChoice:this.lobbyChoice },
        channel, [0], mode, 0, () => this.joinState === 'joining',
      );
      const deadline = this.clock.now() + Math.max(1, lanes) * this.airtime(14, mode) + 1800;
      while (!this.closed && this.joinState === 'joining' && this.clock.now() < deadline) await this.notifier.wait(deadline - this.clock.now());
      if (this.closed) return false;
      if (this.joinState === 'joining') {
        this.setStatus(`No answer from host, retrying (${attempt + 1})…`);
        await this.notifier.wait(300 + Math.random() * Math.min(6, 2 + attempt) * this.airtime(16, mode));
      }
    }
    if (this.joinState === 'joining') {
      this.joinState = 'failed';
      this.setStatus('Could not reach a host. Is the host phone in "Host" mode and nearby?');
      return false;
    }
    if (this.joinState === 'full') {
      this.setStatus('That game is full or already started.');
      return false;
    }
    this.setStatus(this.have + 1 < this.hostLogLen ? 'Catching up…' : this.started ? '' : 'Joined! Waiting for host to start…');
    if (this.hostLogLen > this.have + 1) void this.requestSync();
    return true;
  }

  /** Ask the host to resend everything after what we have. */
  requestSync(fromScratch = false): Promise<void> {
    if (fromScratch) this.resetLocal();
    return this.send(
      { type: T.SyncReq, session: this.sessionId, src: this.slot, have: this.have < 0 ? NO_INDEX : this.have },
      0, [0], controlFor(this.modeFor(0)),
    ).then(() => {});
  }

  /** Propose an event; resolves once the host commits it (or rejects / we give up). */
  async submit(data: Uint8Array): Promise<SubmitResult> {
    if (this.outstanding || !this.started || this.have + 1 < this.hostLogLen || logPacketSize([{ data }]) > this.link.mtu)
      return { ok: false, reason: 'rejected', code: 254 };
    this.pseq = (this.pseq + 1) & 0xff;
    const o: PendingProposal = { pseq: this.pseq, turn:this.game.simultaneous?.turn ?? 0,
      heard:null, after:this.have, data:data.slice(), result:null };
    this.outstanding = o;
    const tried = new Map<number, Set<WireMode>>();
    let channel = this.myChannel;
    try {
      await transferWithFeedback<SubmitResult>({
        mode: attempt => {
          channel = this.proposalChannel(attempt);
          return this.modeFor(channel);
        },
        attempts: 8, active: () => !this.closed,
        observe: (mode, delivered) => this.rates.get(delivered && o.heard ? o.heard.channel : channel)?.observe(mode, delivered),
        send: async (mode, attempt) => {
          if (o.result) return true;
          const retry = tried.has(channel);
          if (!retry) tried.set(channel, new Set());
          tried.get(channel)!.add(mode);
          if (attempt > 1) this.setStatus(`Host didn't confirm, resending (${attempt})…`);
          return this.sendProposal({ type: T.Propose, session: this.sessionId, src: this.slot, pseq: o.pseq,
            have: this.have < 0 ? NO_INDEX : this.have, data: o.data }, channel, mode, retry, () => !!o.result);
        },
        receipt: async mode => {
          // Several orders may arrive together. The half-duplex host sends its
          // individual receipts in sequence on the table carrier.
          const queuedReceipts = (this.guestCount - 1) * (this.airtime(7, 'bpsk-150') + 600);
          const deadline = this.clock.now() + queuedReceipts + this.airtime(20 + data.length, controlFor(mode)) + 2000;
          while (!this.closed && !o.result && this.clock.now() < deadline) await this.notifier.wait(deadline - this.clock.now());
          if (!this.closed && !o.result) await this.clock.sleep(200 + Math.random() * 800);
          // A targeted receipt names the channel and profile it decoded. A
          // matching reveal alone identifies a rate only on an unambiguous attempt.
          const heard = o.heard;
          let confirmed: WireMode | null = null;
          if (heard && tried.get(heard.channel)?.has(heard.mode)) {
            this.preferredChannel = heard.channel;
            confirmed = heard.mode;
          } else if (!heard && tried.size === 1 && tried.get(channel)?.size === 1) confirmed = mode;
          return o.result ? { value: o.result, mode: confirmed } : null;
        },
      });
      if (!o.result) {
        this.setStatus('Lost contact with host. Move closer and try again.');
        return { ok: false, reason: 'timeout' };
      }
      this.setStatus('');
      return o.result;
    } finally {
      this.outstanding = null;
    }
  }

  private resetLocal() {
    this.game.reset();
    this.log = [];
    this.have = -1;
    this.lastAckThrough = -1;
    this.ackSequence++;
    this.pending.clear();
    this.changed();
  }

  protected onPacket(p: Packet, _channel: number, mode: WireMode) {
    if (p.type === T.Welcome) {
      if (this.joinState !== 'joining' || p.playerId !== this.playerId || p.gameId !== this.gameId) return;
      if (p.slot === SRC_NONE) {
        this.joinState = 'full';
      } else {
        if (this.sessionId !== p.session) this.resetLocal();
        this.slot = p.slot;
        this.rates.clear();
        this.preferredChannel = null;
        if (p.adaptive || mode !== 'legacy') {
          for (const ch of new Set([0, this.myChannel])) this.rates.set(ch, new PeerRate(mode));
        }
        this.seals = p.seals ?? { turn:0, mask:0 };
        this.sessionId = p.session;
        this.hostLogLen = p.logLen;
        this.joinState = 'joined';
        this.debug(`welcomed as slot ${p.slot}, session ${p.session}`);
      }
      this.notifier.notify();
      this.changed();
      return;
    }
    if (this.joinState !== 'joined' || p.session !== this.sessionId || p.src !== SRC_HOST) return;
    if (p.type === T.Sealed && this.game.simultaneous) {
      if (p.turn === this.game.simultaneous.turn) this.slotsOpenAt = this.clock.now() + 500;
      if (p.turn > this.seals.turn) this.seals = { turn:p.turn, mask:p.mask };
      else if (p.turn === this.seals.turn) this.seals.mask |= p.mask;
      const order = this.outstanding;
      if (p.target === this.slot && order && order.pseq === p.pseq && order.turn === p.turn && (p.mask & (1 << this.slot))) {
        const heardMode = profileFromId(p.profile);
        if (heardMode) order.heard = { channel:p.channel, mode:heardMode };
        order.result = { ok:true };
      }
      this.changed();
      this.notifier.notify();
      return;
    }
    if (p.type === T.Reject) {
      if (p.target !== undefined && p.target !== this.slot) return;
      if (this.outstanding && this.outstanding.pseq === p.pseq) this.outstanding.result = { ok: false, reason: 'rejected', code: p.code };
      this.notifier.notify();
      return;
    }
    if (p.type !== T.Log || !p.entries.length) return;
    let needAck = false;
    for (const e of p.entries) {
      if (e.slot !== this.slot) needAck = true;
      if (e.index > this.have) this.pending.set(e.index, e);

    }
    while (this.pending.has(this.have + 1)) {
      const e = this.pending.get(this.have + 1)!;
      this.pending.delete(e.index);
      if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_REVEAL && this.game.simultaneous && this.outstanding?.turn === e.data[1]) {
        const inputs = readBatch(e.data.subarray(1), this.players.length, this.game.simultaneous.inputBytes);
        if (sameBytes(inputs[this.slot], this.outstanding.data)) this.outstanding.result = { ok:true };
      }
      this.applyEntry(e);
      this.have = e.index;
      if (e.slot === this.slot) {
        const proposal = this.outstanding;
        if (!proposal) this.pseq = e.pseq; // Recover the proposal sequence on rejoin.
        else if (e.index > proposal.after && e.pseq === proposal.pseq && proposal.data.length === e.data.length
          && e.data.every((byte, index) => byte === proposal.data[index])) proposal.result = { ok: true };
      }
    }
    if (this.pending.size) needAck = true; // gap: tell host what we have
    const last = p.entries[p.entries.length - 1].index;
    if (this.have === last && this.game.hash() !== p.hash) {
      this.debug(`DESYNC at ${last}: ${this.game.hash().toString(16)} vs ${p.hash.toString(16)}`);
      this.setStatus('Out of sync. Re-downloading the game…');
      void this.requestSync(true);
      return;
    }
    this.ackMode = controlFor(mode);
    this.slotsOpenAt = this.clock.now() + this.guestCount * this.receiptSlotMs + 500;
    if (this.started && (this.status === 'Catching up…' || this.status.startsWith('Joined!')) && this.have + 1 >= this.hostLogLen) this.status = '';
    this.changed();
    this.notifier.notify();
    if (needAck) {
      const channel = last <= this.lastAckThrough ? 0 : (this.preferredChannel ?? this.myChannel);
      this.lastAckThrough = last;
      const earlier = this.seatsOn(channel).filter(p => p.slot < this.slot).length;
      const earliest = this.clock.now() + earlier * this.receiptSlotMs;
      const seq = ++this.ackSequence;
      void this.send({ type: T.Ack, session: this.sessionId, src: this.slot, have: this.have, profile: last === this.have ? profileId(mode) : 0 }, channel,
        [0], this.ackMode, earliest, () => seq === this.ackSequence).catch(e => this.setStatus(e instanceof Error ? e.message : 'Receipt failed.'));
    }
  }
}
