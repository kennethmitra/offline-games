import type { Player, SessionGame } from '../games/contract';
import type { GameRoom, SaveStore } from './room';
import { applyBatch, TurnInbox } from './turn-batch';

interface Save { players: Player[]; config: number[]; reveals: number[][]; sealed: [number, number[]][] }
const isBytes = (v: unknown): v is number[] => Array.isArray(v) && v.every(n => Number.isInteger(n) && n >= 0 && n <= 255);

export class LocalRoom implements GameRoom {
  readonly seat = null;
  readonly status = '';
  started = false;
  private config: number[] = [];
  private reveals: number[][] = [];
  private inbox = new TurnInbox();
  get locked() { return this.players.filter(p => this.inbox.mask & (1 << p.slot)).map(p => p.slot); }

  constructor(readonly players: Player[], private game: SessionGame, private store: SaveStore | undefined, private key: string) {}
  static restore(game: SessionGame, store: SaveStore | undefined, key: string): LocalRoom | null {
    try {
      const raw = store?.getItem(key);
      if (!raw) return null;
      const save: Save = JSON.parse(raw);
      if (!Array.isArray(save.players) || !save.players.every((p, i) => p?.slot === i && typeof p.name === 'string')
        || !isBytes(save.config) || !Array.isArray(save.reveals) || !save.reveals.every(isBytes) || !Array.isArray(save.sealed)) return null;
      const room = new LocalRoom(save.players, game, store, key);
      game.start(room.players, Uint8Array.from(save.config));
      for (const reveal of save.reveals) applyBatch(game, Uint8Array.from(reveal), room.players.length);
      for (const [slot, data] of save.sealed)
        if (!isBytes(data) || !room.inbox.stage(game, room.players.length, slot, Uint8Array.from(data))) throw new Error('Invalid saved input.');
      room.config = save.config; room.reveals = save.reveals; room.started = true;
      return room;
    } catch { game.reset(); return null; }
  }
  private save() {
    const save: Save = { players:this.players, config:this.config, reveals:this.reveals, sealed:this.inbox.snapshot() };
    try { this.store?.setItem(this.key, JSON.stringify(save)); } catch { /* The table can finish without persistent storage. */ }
  }
  start(config: Uint8Array) {
    if (this.started) return;
    this.game.start(this.players, config);
    this.config = [...config]; this.started = true; this.save();
  }
  async submit(slot: number, data: Uint8Array): Promise<boolean> {
    if (!this.started || !this.inbox.stage(this.game, this.players.length, slot, data)) return false;
    const batch = this.inbox.take(this.game, this.players.length);
    if (batch) { applyBatch(this.game, batch, this.players.length); this.reveals.push([...batch]); }
    this.save();
    return true;
  }
  async close() { this.started = false; }
}
