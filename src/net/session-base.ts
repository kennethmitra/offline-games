import type { Player, SessionGame } from '../games/contract';
import { applyBatch } from '../play/turn-batch';
import type { WireMode } from '../modem/params';
import { type Clock, type Link, Notifier, realClock } from './link';
import { decodePacket, encodeName, encodePacket, type LogEntry, type Packet, SLOT_SYSTEM, T } from './packet';

export interface SessionOptions {
  gameId: number;
  name: string;
  clock?: Clock;
  lobbyChoice?:number;
  /** Logs protocol events (for the debug drawer). */
  debug?: (msg: string) => void;
}

export const SYS_REVEAL = 2;
export const SYS_NAME = 3;
const SYS_START = 1;
const dec = new TextDecoder();

export function encodeStart(players: Player[], config: Uint8Array): Uint8Array {
  const parts: number[] = [SYS_START, players.length];
  for (const p of players) {
    const n = encodeName(p.name);
    parts.push(p.slot, n.length, ...n);
  }
  parts.push(config.length, ...config);
  return Uint8Array.from(parts);
}

function decodeStart(d: Uint8Array): { players: Player[]; config: Uint8Array } {
  let i = 1;
  const n = d[i++];
  const players: Player[] = [];
  for (let k = 0; k < n; k++) {
    const slot = d[i++];
    const len = d[i++];
    players.push({ slot, name: dec.decode(d.subarray(i, i + len)) });
    i += len;
  }
  const clen = d[i++];
  return { players, config: d.slice(i, i + clen) };
}

/** Channel a client transmits on. */
export function channelForSlot(slot: number, numChannels: number): number {
  return numChannels === 1 ? 0 : 1 + ((slot - 1) % (numChannels - 1));
}

export abstract class SessionBase {
  readonly link: Link;
  readonly game: SessionGame;
  readonly gameId: number;
  readonly clock: Clock;
  readonly name: string;
  readonly lobbyChoice?:number;
  sessionId = 0;
  slot = -1;
  players: Player[] = [];
  log: LogEntry[] = [];
  /** Human-readable status for the UI. */
  status = '';
  transmitting = false;
  onChange: (() => void) | null = null;
  protected notifier: Notifier;
  protected debug: (m: string) => void;
  protected closed = false;
  private turnaroundUntil = 0;
  private txChain: Promise<unknown> = Promise.resolve();

  constructor(link: Link, game: SessionGame, o: SessionOptions) {
    this.link = link;
    this.game = game;
    this.gameId = o.gameId;
    this.name = o.name;
    this.lobbyChoice=o.lobbyChoice;
    this.clock = o.clock ?? realClock;
    this.debug = o.debug ?? (() => undefined);
    this.notifier = new Notifier(this.clock);
    link.onFrame = (f, ch, mode = 'legacy') => {
      const p = decodePacket(f);
      if (p && !this.closed) {
        this.turnaroundUntil = this.clock.now() + 380;
        this.onPacket(p, ch, mode);
      }
    };
  }

  close() {
    this.closed = true;
    this.link.onFrame = null;
    this.onChange = null;
    this.notifier.notify();
  }

  get started(): boolean {
    return this.log.length > 0;
  }

  protected setStatus(s: string) {
    if (s !== this.status) {
      this.status = s;
      this.changed();
    }
  }

  protected changed() {
    this.onChange?.();
  }

  protected abstract onPacket(p: Packet, channel: number, mode: WireMode): void;

  protected applyEntry(e: LogEntry) {
    if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_START) {
      const s = decodeStart(e.data);
      this.players = s.players;
      this.game.start(s.players, s.config);
    } else if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_REVEAL) {
      applyBatch(this.game, e.data.subarray(1), this.players.length);
    } else if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_NAME) {
      const slot = e.data[1], name = dec.decode(e.data.subarray(2));
      if (!this.players[slot] || !name) throw new Error('Invalid player name update.');
      this.players[slot].name = name;
      this.game.renamePlayer?.(slot, name);
    } else if (this.game.apply) {
      this.game.apply(e.slot, e.data);
    } else {
      throw new Error('Unexpected individual input in a simultaneous match.');
    }
    this.log.push(e);
  }

  /** Wait until none of the channels are busy, then a short random backoff. */
  protected async carrierSense(channels: number[]) {
    const t0 = this.clock.now();
    while (!this.closed) {
      if (this.clock.now() < this.turnaroundUntil) await this.clock.sleep(this.turnaroundUntil - this.clock.now());
      while (!this.closed && channels.some(c => this.link.isBusy(c))) {
        if (this.clock.now() - t0 > 30_000) throw new Error('Channel busy. Try again when the other phones finish.');
        await this.clock.sleep(80);
      }
      await this.clock.sleep(40 + Math.random() * 160);
      if (!channels.some(c => this.link.isBusy(c)) && this.clock.now() >= this.turnaroundUntil) return;
    }
  }

  /** Serialised transmit with carrier sense. */
  protected send(p: Packet, channel: number, sense: number[], mode: WireMode = 'legacy', earliest = 0, permitted = () => true): Promise<boolean> {
    const job = this.txChain.then(async () => {
      if (this.closed) return false;
      const delay = earliest - this.clock.now();
      if (delay > 0) await this.clock.sleep(delay);
      await this.carrierSense(sense);
      if (this.closed || !permitted()) return false;
      const bytes = encodePacket(p);
      this.transmitting = true;
      this.changed();
      this.debug(`TX ch${channel} ${T[p.type]} ${bytes.length}B ${mode}`);
      try {
        await this.link.send(bytes, channel, undefined, mode);
        return true;
      } catch (error) {
        if (!this.closed) throw error;
        return false;
      } finally {
        this.transmitting = false;
        this.changed();
      }
    });
    this.txChain = job.catch(() => undefined);
    return job;
  }

  protected airtime(bytes: number, mode?: WireMode) {
    return this.link.airtimeMs(bytes, mode);
  }
}
