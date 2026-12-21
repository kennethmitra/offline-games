import type { Player, SessionGame } from '../contract';
import { NavalGame } from './game';
import type { Action, Build, MatchOptions, Order } from './model';

export const NAVAL_GAME_ID = 35;
const RULES = 2, EMPTY = 31;
const ACTIONS: Action[] = ['none', 'lift', 'jam'];
const BUILDS: Build[] = ['none', 'bot', 'gate'];

/** One turn byte and 20 bits for two sites, action, rival, berths and build. */
export function encodeOrder(order: Order): Uint8Array {
  const fields = (order.path[0] ?? EMPTY) | ((order.path[1] ?? EMPTY) << 5) | (ACTIONS.indexOf(order.action) << 10)
    | ((order.target ?? 7) << 12) | ((order.shore ?? 4) << 15) | (BUILDS.indexOf(order.build) << 18);
  return Uint8Array.of(order.turn, fields, fields >>> 8, fields >>> 16);
}

export function decodeOrder(bytes: Uint8Array): Order | null {
  if (bytes.length !== 4 || bytes[0] < 1 || bytes[0] > 24 || (bytes[3] & 0xf0)) return null;
  const packed = bytes[1] | (bytes[2] << 8) | (bytes[3] << 16);
  const first = packed & 31, second = (packed >>> 5) & 31, action = ACTIONS[(packed >>> 10) & 3];
  const target = (packed >>> 12) & 7, shore = (packed >>> 15) & 7, build = BUILDS[(packed >>> 18) & 3];
  if (!action || !build || (first === EMPTY && second !== EMPTY) || shore > 4 || target === 6) return null;
  return { turn:bytes[0], path:[first,second].filter(id => id !== EMPTY), action,
    target:target === 7 ? null : target, shore:shore === 4 ? null : shore, build };
}

export function encodeConfig(opts: MatchOptions): Uint8Array {
  const seed = (opts.seed ?? Math.floor(Math.random() * 0x100000000)) >>> 0;
  const bonuses = (opts.bonusSeats ?? []).reduce((mask, slot) => mask | (1 << slot), 0);
  return Uint8Array.of(RULES, opts.campaign ? 3 : 1, bonuses, seed, seed >>> 8, seed >>> 16, seed >>> 24);
}
export function decodeConfig(bytes: Uint8Array): MatchOptions {
  if (bytes.length !== 7 || bytes[0] !== RULES || ![1,3].includes(bytes[1]) || bytes[2] > 63) throw new Error('Unrecognized match configuration.');
  return { campaign:bytes[1] === 3, bonusSeats:[0,1,2,3,4,5].filter(slot => bytes[2] & (1 << slot)),
    seed:(bytes[3] | bytes[4] << 8 | bytes[5] << 16 | bytes[6] << 24) >>> 0 };
}

export class NavalAdapter implements SessionGame {
  readonly simultaneous;
  constructor(readonly game: NavalGame) {
    this.simultaneous = {
      get turn() { return game.done ? 0 : game.turn; }, inputBytes:4,
      reveal(inputs: Uint8Array[]) {
        const orders = inputs.map(decodeOrder);
        if (orders.some(order => !order) || !game.reveal(orders as Order[])) throw new Error('Invalid orders in the reveal.');
      },
    };
  }
  start(players: Player[], config: Uint8Array) { this.game.start(players, decodeConfig(config)); }
  renamePlayer(slot: number, name: string) { this.game.renamePlayer(slot, name); }
  reset() { this.game.reset(); }
  hash() { return this.game.hash(); }
  validate(slot: number, data: Uint8Array) {
    const order = decodeOrder(data);
    return order && this.game.preview(slot, order).legal ? 0 : 1;
  }
}
