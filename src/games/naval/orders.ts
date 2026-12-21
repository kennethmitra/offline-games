import type { Player, SessionGame } from '../contract';
import { NavalGame } from './game';
import { campaignCourse } from './chart';
import {
  CAPTAINS,
  CHART_IDS,
  DEFAULT_CHART,
  HULLS,
  MODULE_IDS,
  ROOMS,
  SLOTS,
  type Build,
  type MatchOptions,
  type Order,
} from './model';
import { MODULES } from './systems';

export const NAVAL_GAME_ID = 37;
const RULES = 5;
/** Turn plus 24 bits. Put the first leg and Lift together so unused rooms and berths are zero runs. */
export function encodeOrder(o: Order): Uint8Array {
  const fire = o.fire ? 1 + 3 * o.fire.target + ROOMS.indexOf(o.fire.room) : 0;
  const build =
    o.build === 'none'
      ? 0
      : o.build === 'bot'
        ? 1
        : 2 + 8 * SLOTS.indexOf(o.build.slot) + MODULE_IDS.indexOf(o.build.module);
  const first = (o.path[0] ?? -1) + 1,
    second = (o.path[1] ?? -1) + 1,
    shore = o.shore === null ? 0 : o.shore + 1;
  const bits = first | (Number(o.lift) << 5) | (second << 6) | (fire << 11) | (shore << 16) | (build << 19);
  return Uint8Array.of(o.turn, bits, bits >>> 8, bits >>> 16);
}
export function decodeOrder(bytes: Uint8Array): Order | null {
  if (bytes.length !== 4 || bytes[0] < 1 || bytes[0] > 24) return null;
  const x = bytes[1] | (bytes[2] << 8) | (bytes[3] << 16),
    a = x & 31,
    b = (x >>> 6) & 31,
    f = (x >>> 11) & 31,
    shore = (x >>> 16) & 7,
    code = x >>> 19;
  // Leg fields hold 1–31. The selected chart validates the decoded route.
  if ((!a && b) || f > 12 || shore > 4 || code > 25) return null;
  const build: Build =
    code === 0
      ? 'none'
      : code === 1
        ? 'bot'
        : { slot: SLOTS[Math.floor((code - 2) / 8)], module: MODULE_IDS[(code - 2) % 8] };
  if (typeof build === 'object' && !MODULES[build.module].fits.includes(build.slot)) return null;
  return {
    turn: bytes[0],
    path: [a, b].filter(Boolean).map((i) => i - 1),
    lift: !!(x & 32),
    fire: f ? { target: Math.floor((f - 1) / 3), room: ROOMS[(f - 1) % 3] } : null,
    shore: shore ? shore - 1 : null,
    build,
  };
}
export function encodeConfig(opts: MatchOptions): Uint8Array {
  const seed = (opts.seed ?? Math.floor(Math.random() * 0x100000000)) >>> 0;
  const bonus = (opts.bonusSeats ?? []).reduce((m, s) => m | (1 << s), 0);
  const hulls = (opts.hulls ?? []).reduce((m, h, i) => m | (HULLS.indexOf(h) << (2 * i)), 0);
  const course = campaignCourse(seed, opts.course);
  const charts = opts.campaign
    ? CHART_IDS.indexOf(course[0]) | (CHART_IDS.indexOf(course[1]) << 3)
    : CHART_IDS.indexOf(opts.chartId ?? DEFAULT_CHART);
  return Uint8Array.of(
    RULES,
    opts.campaign ? 3 : 1,
    bonus,
    seed,
    seed >>> 8,
    seed >>> 16,
    seed >>> 24,
    hulls,
    charts,
  );
}
export function decodeConfig(b: Uint8Array): MatchOptions {
  if (b.length !== 9 || b[0] !== RULES || ![1, 3].includes(b[1]) || b[2] > 15 || b[8] > 63)
    throw new Error('Unrecognized match configuration.');
  const seed = (b[3] | (b[4] << 8) | (b[5] << 16) | (b[6] << 24)) >>> 0,
    bits = b[7],
    campaign = b[1] === 3;
  const chartId = campaign ? DEFAULT_CHART : CHART_IDS[b[8]];
  const course = [CHART_IDS[b[8] & 7], CHART_IDS[b[8] >> 3]];
  if (!chartId || (campaign && (course.some((id) => !id || id === DEFAULT_CHART) || course[0] === course[1])))
    throw new Error('Invalid chart selection.');
  return {
    seed,
    campaign,
    chartId,
    ...(campaign ? { course } : {}),
    bonusSeats: [0, 1, 2, 3].filter((s) => b[2] & (1 << s)),
    hulls: Array.from({ length: 4 }, (_, i) => HULLS[(bits >> (2 * i)) & 3]),
  };
}
export class NavalAdapter implements SessionGame {
  readonly requiredPlayers = CAPTAINS.length;
  readonly simultaneous;
  constructor(readonly game: NavalGame) {
    this.simultaneous = {
      get turn() {
        return game.done ? 0 : game.turn;
      },
      inputBytes: 4,
      reveal(inputs: Uint8Array[]) {
        const orders = inputs.map(decodeOrder);
        if (orders.some((o) => !o) || !game.reveal(orders as Order[]))
          throw new Error('Invalid orders in the reveal.');
      },
    };
  }
  start(players: Player[], config: Uint8Array) {
    this.game.start(players, decodeConfig(config));
  }
  renamePlayer(slot: number, name: string) {
    this.game.renamePlayer(slot, name);
  }
  reset() {
    this.game.reset();
  }
  hash() {
    return this.game.hash();
  }
  validate(slot: number, data: Uint8Array) {
    const o = decodeOrder(data);
    return o && this.game.preview(slot, o).legal ? 0 : 1;
  }
}
