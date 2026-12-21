import type { Player, SessionGame } from '../games/contract';
import { defaultPlayerName, newPlayerId } from '../player';
import { controlFor, profileId, profileFromId, type WireMode } from '../modem/params';
import { TurnInbox, sameBytes } from '../play/turn-batch';
import type { Link } from './link';
import type { HostCheckpoint } from './host-checkpoint';
import { encodeName, type LogEntry, logPacketSize, NO_INDEX, type Packet, SLOT_SYSTEM, SRC_HOST, SRC_NONE, T } from './packet';
import { commonMode, PeerRate } from './rate-control';
import { channelForSlot, encodeStart, SessionBase, SYS_NAME, SYS_REVEAL, type SessionOptions } from './session-base';

interface ClientInfo {
  lobbyChoice?:number;
  rate: PeerRate | null;
  slot: number;
  name: string;
  playerId: number;
  /** Highest contiguous log index this client has confirmed (-1 = none). */
  acked: number;
  /** Highest index we assume they have (>= acked; includes their own just-committed proposal). */
  assumed: number;
  lastPseq: number;
  receipt?: { through: number; profile: number };
  misses: number;
  lost: boolean;
}

export class HostSession extends SessionBase {
  readonly maxPlayers: number;
  readonly hostId: number;
  clients = new Map<number, ClientInfo>();
  lobbyOpen = false;
  private hashes: number[] = [];
  /** Highest log index broadcast at least once. */
  private sentUpTo = -1;
  private control: { p: Packet; channel: number; mode: WireMode; earliest?: number }[] = [];
  private pumping = false;
  private pseq = 0;
  private inbox = new TurnInbox();
  private receipts = new Map<number, { pseq: number; turn: number; data: Uint8Array }>();
  get locked() { return this.players.filter(p => this.inbox.mask & (1 << p.slot)).map(p => p.slot); }

  private sealed(target: number, pseq: number, turn: number, mask: number, profile = 0, channel = 0) {
    const heard = profileFromId(profile) ??
      commonMode([...this.clients.values()].filter(c => !c.lost).map(c => c.rate?.next ?? 'bpsk'));
    this.control.push({
      channel: 0,
      mode: controlFor(heard),
      // If the host tapped Seal alongside its guests, give their preambles time
      // to reach the receiver before announcing the host's own order.
      earliest: target === SRC_NONE ? this.clock.now() + 700 : 0,
      p: { type: T.Sealed, session: this.sessionId, src: SRC_HOST, target, pseq, turn, mask, profile, channel },
    });
    this.kick();
  }

  private stage(slot: number, data: Uint8Array, pseq: number, profile: number, channel = 0) {
    const turn = this.game.simultaneous?.turn;
    if (!this.started || !turn || !this.inbox.stage(this.game, this.players.length, slot, data)) return false;
    const mask = this.inbox.mask;
    if (slot !== SRC_HOST) this.receipts.set(slot, { pseq, turn, data:data.slice() });
    const batch = this.inbox.take(this.game, this.players.length);
    if (profile) this.sealed(slot, pseq, turn, mask, profile, channel);
    else if (!batch) this.sealed(SRC_NONE, 0, turn, mask);
    if (batch) this.append(SLOT_SYSTEM, 0, Uint8Array.of(SYS_REVEAL, ...batch));
    else this.changed();
    return true;
  }

  standIn(slot: number, data: Uint8Array) {
    if (slot === SRC_HOST || this.locked.includes(slot)) return false;
    return this.stage(slot, data, 0, 0);
  }

  constructor(link: Link, game: SessionGame, o: SessionOptions & { maxPlayers: number; playerId?: number }) {
    super(link, game, o);
    this.maxPlayers = game.requiredPlayers ?? o.maxPlayers;
    this.hostId = o.playerId ?? newPlayerId();
  }

  checkpoint(): HostCheckpoint {
    return { session:this.sessionId, hostId:this.hostId, gameId:this.gameId,
      clients:[...this.clients.values()].map(({ slot, name, playerId }) => ({ slot, name, playerId })),
      log:this.log.map(e => ({ ...e, data:[...e.data] })), sealed:this.inbox.snapshot(),
      receipts:[...this.receipts].map(([slot, r]) => ({ slot, ...r, data:[...r.data] })) };
  }

  restore(saved: HostCheckpoint) {
    if (this.started || saved.hostId !== this.hostId || saved.gameId !== this.gameId || !saved.session || !saved.log.length
      || saved.clients.length + 1 > this.maxPlayers) throw new Error('This saved table cannot be resumed.');
    this.sessionId = saved.session;
    this.slot = SRC_HOST;
    this.game.reset();
    for (const entry of saved.log) {
      if (entry.index !== this.log.length) throw new Error('The saved table has a missing reveal.');
      this.applyEntry({ ...entry, data:Uint8Array.from(entry.data) });
      this.hashes.push(this.game.hash());
    }
    for (const client of saved.clients) this.clients.set(client.slot, { ...client, rate:new PeerRate(),
      assumed:-1, acked:-1, lastPseq:-1, misses:0, lost:false });
    for (const [slot, data] of saved.sealed) {
      if (!this.inbox.stage(this.game, this.players.length, slot, Uint8Array.from(data))) throw new Error('Invalid saved order.');
    }
    for (const r of saved.receipts) this.receipts.set(r.slot, { ...r, data:Uint8Array.from(r.data) });
    this.sentUpTo = this.log.length - 1;
    this.link.listen(this.clientChannels);
    this.publishName(SRC_HOST, this.name);
    this.setStatus('Hosted match resumed. Crew can request an update.');
    this.kick();
  }

  private get clientChannels(): number[] {
    if (this.lobbyOpen) return Array.from({ length: this.link.numChannels }, (_, i) => i);
    return [...new Set([0, ...[...this.clients.keys()].map(slot => channelForSlot(slot, this.link.numChannels))])];
  }

  openLobby() {
    this.sessionId = 1 + Math.floor(Math.random() * 4094);
    this.slot = SRC_HOST;
    this.players = [{ slot: 0, name: this.name }];
    this.lobbyOpen = true;
    this.link.listen(this.clientChannels);
    this.setStatus('Waiting for players to join…');
  }

  get lobbyPlayers(): Player[] {
    if (this.started) return this.players;
    return [{ slot:0, name:this.name, lobbyChoice:this.lobbyChoice }, ...[...this.clients.values()].map(c=>({slot:c.slot,name:c.name,lobbyChoice:c.lobbyChoice}))];
  }

  private publishName(slot: number, name: string) {
    if (this.started && this.players[slot].name !== name) {
      this.append(SLOT_SYSTEM, 0, Uint8Array.of(SYS_NAME, slot, ...encodeName(name)));
    }
  }

  /** Close the lobby and commit the START entry (roster + config). */
  startGame(config: Uint8Array = new Uint8Array(0)) {
    if (!this.lobbyOpen || this.started) return;
    const players = this.lobbyPlayers.sort((a, b) => a.slot - b.slot);
    if (this.game.requiredPlayers !== undefined && players.length !== this.game.requiredPlayers) return;
    const data = encodeStart(players, config);
    if (logPacketSize([{ data }]) > this.link.mtu) throw new Error('Roster and game configuration exceed the frame size.');
    this.lobbyOpen = false;
    this.link.listen(this.clientChannels);
    this.status = '';
    this.append(SLOT_SYSTEM, 0, data);
  }

  /** Host's own move. Returns 0 if accepted, else the reject code. */
  submit(data: Uint8Array): number {
    if (!this.started || logPacketSize([{ data }]) > this.link.mtu) return 255;
    if (this.game.simultaneous) return this.stage(SRC_HOST, data, 0, 0) ? 0 : 1;
    const code = this.game.validate(SRC_HOST, data);
    if (code) return code;
    this.pseq = (this.pseq + 1) & 0xff;
    this.append(SRC_HOST, this.pseq, data);
    return 0;
  }

  private append(slot: number, pseq: number, data: Uint8Array) {
    const e: LogEntry = { index: this.log.length, slot, pseq, data };
    this.applyEntry(e);
    this.hashes.push(this.game.hash());
    const c = this.clients.get(slot);
    // the proposer will retry its PROPOSE if it misses the broadcast, so don't wait for its ACK
    if (c && c.assumed === e.index - 1) c.assumed = e.index;
    this.changed();
    this.kick();
  }

  protected onPacket(p: Packet, channel: number, mode: WireMode) {
    if (p.type === T.Join) {
      if (p.gameId !== this.gameId || p.playerId === this.hostId) return;
      let c = [...this.clients.values()].find((x) => x.playerId === p.playerId);
      if (!c && this.lobbyOpen && this.clients.size < this.maxPlayers - 1) {
        let slot = 1;
        while (this.clients.has(slot)) slot++;
        c = { rate: null, slot, name: p.name || defaultPlayerName(p.playerId), playerId: p.playerId, lobbyChoice:p.lobbyChoice, acked: -1, assumed: -1, lastPseq: -1, misses: 0, lost: false };
        this.clients.set(slot, c);
        this.debug(`${c.name} joined as slot ${slot}`);
        this.changed();
      }
      if (c) {
        if (this.lobbyOpen && c.lobbyChoice!==p.lobbyChoice) {
          c.lobbyChoice=p.lobbyChoice;
          this.changed();
        }
        c.lost = false;
        c.rate = p.adaptive || mode !== 'legacy' ? c.rate ?? new PeerRate(mode) : null;
      }
      this.control.push({
        p: { type: T.Welcome, session: this.sessionId, src: SRC_HOST, playerId: p.playerId, slot: c ? c.slot : SRC_NONE, gameId: this.gameId, logLen: this.log.length, adaptive: true,
          seals:c && this.started && this.game.simultaneous ? { turn:this.game.simultaneous.turn, mask:this.inbox.mask } : undefined },
        channel: 0, mode: controlFor(mode),
      });
      if (c && p.name && c.name !== p.name) {
        c.name = p.name;
        this.publishName(c.slot, p.name);
        this.changed();
      }
      this.kick();
      return;
    }
    if (p.session !== this.sessionId) return;
    const c = this.clients.get(p.src);
    if (!c) return;
    if (c.lost) {
      c.lost = false;
      this.setStatus(`${c.name} is back`);
    }
    c.misses = 0;
    switch (p.type) {
      case T.Propose: {
        // the client's own report of what it has is authoritative
        c.acked = c.assumed = Math.min(p.have === NO_INDEX ? -1 : p.have, this.log.length - 1);
        if (this.game.simultaneous) {
          const prev = this.receipts.get(c.slot);
          if (prev && prev.pseq === p.pseq && sameBytes(prev.data, p.data)) {
            const mask = prev.turn === this.game.simultaneous.turn ? this.inbox.mask : (1 << this.players.length) - 1;
            this.sealed(c.slot, p.pseq, prev.turn, mask, profileId(mode), channel);
          } else if (!this.stage(c.slot, p.data, p.pseq, profileId(mode), channel)) {
            this.control.push({ p:{ type:T.Reject, session:this.sessionId, src:SRC_HOST, target:c.slot, pseq:p.pseq, code:1 }, channel:0, mode:controlFor(mode) });
          }
          break;
        }
        if (p.pseq === c.lastPseq) {
          // duplicate: they missed our broadcast; the pump resends from c.acked+1
          this.debug(`dup propose from ${c.name}`);
        } else {
          const code = this.started && logPacketSize([p]) <= this.link.mtu ? this.game.validate(c.slot, p.data) : 255;
          if (code) {
            this.control.push({ p: { type: T.Reject, session: this.sessionId, src: SRC_HOST, pseq: p.pseq, code, target: c.slot }, channel: 0, mode: controlFor(mode) });
          } else {
            c.lastPseq = p.pseq;
            this.append(c.slot, p.pseq, p.data);
            return;
          }
        }
        break;
      }
      case T.Ack:
        c.receipt = { through: p.have, profile: p.profile };
        c.acked = Math.max(c.acked, Math.min(p.have === NO_INDEX ? -1 : p.have, this.log.length - 1));
        c.assumed = Math.max(c.assumed, c.acked);
        break;
      case T.SyncReq:
        if (this.game.simultaneous?.turn) this.sealed(SRC_NONE, 0, this.game.simultaneous.turn, this.inbox.mask);
        c.acked = c.assumed = p.have === NO_INDEX ? -1 : Math.min(p.have, this.log.length - 1);
        break;
      default:
        return;
    }
    this.notifier.notify();
    this.kick();
  }

  private kick() {
    if (this.closed) return;
    this.notifier.notify();
    if (!this.pumping) void this.pump().catch(e => this.setStatus(e instanceof Error ? e.message : 'Could not send the game update.'));
  }

  private lagging(): ClientInfo[] {
    const last = this.log.length - 1;
    return [...this.clients.values()].filter((c) => !c.lost && c.assumed < last);
  }

  private async pump() {
    this.pumping = true;
    try {
      while (!this.closed) {
        const ctl = this.control.shift();
        if (ctl) {
          await this.send(ctl.p, ctl.channel, this.clientChannels, ctl.mode, ctl.earliest);
          continue;
        }
        const lag = this.lagging();
        const unsent = this.sentUpTo < this.log.length - 1;
        if (!lag.length && !unsent) break;
        const from = Math.min(this.sentUpTo, ...lag.map((c) => c.assumed)) + 1;
        const entries: LogEntry[] = [];
        let size = 3 + 4 + 1 + 2;
        for (let i = from; i < this.log.length; i++) {
          const add = 3 + this.log[i].data.length;
          if (size + add > this.link.mtu || entries.length >= 255) break;
          entries.push(this.log[i]);
          size += add;
        }
        const end = entries[entries.length - 1].index;
        const hash = this.hashes[end];
        const members = [...this.clients.values()].filter(c => !c.lost);
        const mode = commonMode(members.map(c => c.rate?.next ?? 'legacy'));
        const awaiting = lag.filter(c => c.assumed < end && c.assumed >= from - 1);
        for (const peer of awaiting) peer.receipt = undefined;
        await this.send({ type: T.Log, session: this.sessionId, src: SRC_HOST, hash, entries }, 0, this.clientChannels, mode);
        this.sentUpTo = Math.max(this.sentUpTo, end);
        // wait for ACKs from everyone still behind `end`
        // Healthy seats acknowledge in parallel. Leave time for even the last
        // assigned seat to use its shared-carrier slot on a weak audio route.
        const lastSlot = Math.max(1, ...awaiting.map(c => c.slot));
        const window = 1000 + lastSlot * (this.airtime(6, controlFor(mode)) + 800);
        const deadline = this.clock.now() + window;
        const waitingFor = () => this.lagging().filter((c) => c.assumed < end && c.assumed >= from - 1);
        while (!this.closed && waitingFor().length && this.clock.now() < deadline && !this.control.length)
          await this.notifier.wait(deadline - this.clock.now());
        if (this.closed) return;
        if (this.control.length) continue;
        for (const peer of awaiting) {
          if (peer.acked < end) peer.rate?.observe(mode, 0);
          else if (peer.receipt?.through === end && peer.receipt.profile === profileId(mode)) peer.rate?.observe(mode, 1);
        }
        for (const c of waitingFor()) {
          c.misses++;
          this.debug(`no ack from ${c.name} (${c.misses})`);
          if (c.misses >= 5) {
            c.lost = true;
            this.setStatus(`Lost contact with ${c.name}. Move phones closer. Their phone can request an update.`);
          } else {
            this.setStatus(`Resending to ${c.name}…`);
          }
        }
        if (!this.lagging().length) this.setStatus('');
      }
    } finally {
      this.pumping = false;
    }
  }
}
