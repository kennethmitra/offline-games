import type { Player } from '../contract';
import { LocalRoom } from '../../play/local-room';
import type { GameRoom, OpenRoom, SaveStore } from '../../play/room';
import { CAPTAINS, HULLS, type Hull, type MatchOptions, type Order } from './model';
import { NavalGame } from './game';
import { encodeConfig, encodeOrder, NAVAL_GAME_ID, NavalAdapter } from './orders';

const SAVE = 'last-light.local.5';
type Kind = 'setup' | 'local' | 'host' | 'crew';
export interface GameState {
  kind: Kind; seat: number | null; handoff: boolean; busy: boolean;
  restored: boolean; status: string; players: Player[]; locked: number[]; resumeHost: boolean;
}

export class GameController {
  readonly game = new NavalGame();
  private readonly adapter = new NavalAdapter(this.game);
  private room: GameRoom | null = null;
  private kind: Kind = 'setup';
  private handoff = false;
  private busy = false;
  private message = '';
  private restored = false;
  private generation = 0;
  onChange: (() => void) | null = null;

  constructor(private open: OpenRoom, private store?: SaveStore) {
    this.room = LocalRoom.restore(this.adapter, store, SAVE);
    if (this.room) {
      this.kind = 'local';
      this.handoff = !this.game.done;
      this.restored = true;
    }
  }

  get state(): GameState {
    const locked = this.room?.locked ?? [];
    const next = this.game.ships.findIndex(ship => !locked.includes(ship.slot));
    const seat = this.kind === 'local' ? (next < 0 ? null : next) : this.room?.seat ?? null;
    return { kind: this.kind, seat, locked, resumeHost:this.savedHost(), handoff: this.handoff, busy: this.busy, restored: this.restored,
      status: this.message || this.room?.status || '', players: this.room?.players ?? [] };
  }

  private savedHost(): boolean {
    try { return this.store?.getItem('last-light.hosted.5') === '1'; } catch { return false; }
  }
  local(options: MatchOptions = {}, names: readonly string[] = []) {
    if (this.kind !== 'setup') return;
    const players = CAPTAINS.map((fallback, slot) => ({ slot, name: names[slot]?.trim() || fallback }));
    this.room = new LocalRoom(players, this.adapter, this.store, SAVE);
    this.kind = 'local'; this.handoff = true; this.message = '';
    this.room.start(encodeConfig(options));
    this.onChange?.();
  }

  host(name:string,hull:Hull='gunboat') { return this.connect('host',name,false,hull); }
  resumeHost(name: string) { return this.connect('host', name, true); }
  join(name:string,hull:Hull='gunboat') { return this.connect('crew',name,false,hull); }

  private async connect(role: 'host' | 'crew', name: string, resume = false, hull:Hull='gunboat') {
    if (this.kind !== 'setup' || this.busy) return;
    const generation = ++this.generation;
    this.kind = role; this.busy = true; this.message = 'Opening microphone…';
    this.onChange?.();
    try {
      const room = await this.open(role, name.trim(),
        this.adapter, { gameId:NAVAL_GAME_ID, maxPlayers:CAPTAINS.length, lobbyChoice:HULLS.indexOf(hull), resume, store:this.store }, () => this.onChange?.());
      if (generation !== this.generation) { await room.close(); return; }
      this.room = room;
      this.message = '';
    } catch (error) {
      if (generation !== this.generation) return;
      this.kind = 'setup';
      this.message = error instanceof Error ? error.message : 'Could not open the microphone.';
    } finally {
      if (generation === this.generation) { this.busy = false; this.onChange?.(); }
    }
  }

  start(options: MatchOptions = {}) {
    if (this.kind !== 'host' || !this.room || this.room.started || this.room.players.length !== CAPTAINS.length) return;
    const hulls=this.room.players.slice().sort((a,b)=>a.slot-b.slot).map(p=>HULLS[p.lobbyChoice??0]);
    this.room.start(encodeConfig({...options,hulls}));
    try { this.store?.setItem('last-light.hosted.5', '1'); } catch { /* Play without a save. */ }
  }
  standIn(slot: number) {
    if (this.kind !== 'host' || !this.room?.standIn || this.game.done || this.room.locked.includes(slot) || !this.game.ships[slot]) return;
    this.room.standIn(slot, encodeOrder(this.game.idle(slot)));
  }
  ready() { this.handoff = false; this.restored = false; this.onChange?.(); }

  async submit(order: Order) {
    const { seat } = this.state;
    if (!this.room || this.busy || this.handoff || seat === null || this.room.locked.includes(seat) || !this.game.preview(seat, order).legal) return;
    const generation = this.generation;
    this.busy = true; this.message = '';
    this.onChange?.();
    try {
      const accepted = await this.room.submit(seat, encodeOrder(order));
      if (generation !== this.generation) return;
      if (!accepted) this.message = this.room.status || 'Order unconfirmed. You can try again.';
      else if (this.kind === 'local') this.handoff = !this.game.done;
    } catch (error) {
      if (generation === this.generation) this.message = error instanceof Error ? error.message : 'The order could not be sent.';
    } finally {
      if (generation === this.generation) { this.busy = false; this.onChange?.(); }
    }
  }

  async requestUpdate() {
    if (this.kind !== 'crew' || this.busy || !this.room?.requestUpdate) return;
    const generation = this.generation;
    this.busy = true;
    this.onChange?.();
    try {
      await this.room.requestUpdate();
      if (generation === this.generation) this.message = '';
    } catch (error) {
      if (generation === this.generation) this.message = error instanceof Error ? error.message : 'Could not request a game update.';
    } finally {
      if (generation === this.generation) { this.busy = false; this.onChange?.(); }
    }
  }

  async close() {
    ++this.generation;
    const room = this.room;
    this.room = null;
    await room?.close();
  }

  async restart() {
    if (this.kind === 'host') {
      this.room?.discard?.();
      try { this.store?.removeItem('last-light.hosted.5'); } catch { /* Storage can be unavailable. */ }
    }
    await this.close();
    try { this.store?.removeItem(SAVE); } catch { /* Storage can be unavailable. */ }
    this.game.reset(); this.kind = 'setup'; this.handoff = false; this.busy = false;
    this.restored = false; this.message = '';
    this.onChange?.();
  }
}
