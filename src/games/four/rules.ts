/** Four Fathoms: gravity four-in-a-row. Pure, deterministic; plugs into the Session layer. */
import { fnv1a } from '../state-hash';
import type { Player, SessionGame } from '../contract';

export const GAME_ID_FOUR = 1;
export const COLS = 7;
export const ROWS = 6;

// 1-byte events: high nibble = op, low nibble = arg (FT8-style packing)
const OP_DROP = 0x1;
const OP_REMATCH = 0x2;
export const dropEvent = (col: number) => Uint8Array.of((OP_DROP << 4) | col);
export const rematchEvent = () => Uint8Array.of(OP_REMATCH << 4);

export const REJECT = { GAME_OVER: 1, NOT_YOUR_TURN: 2, BAD_COLUMN: 3, NOT_OVER: 4, NOT_A_PLAYER: 5, BAD_EVENT: 6 } as const;

export class FourGame implements SessionGame {
  /** board[row*COLS+col], row 0 = bottom. 0 empty, 1 = seat 0, 2 = seat 1 */
  board = new Uint8Array(COLS * ROWS);
  seats: Player[] = [];
  turn = 0;
  starter = 0;
  /** -1 in progress, 0/1 = seat that won, 2 = draw */
  winner = -1;
  winLine: number[] = [];
  scores = [0, 0];
  moves = 0;
  lastDrop = -1;
  round = 1;

  reset() {
    this.board.fill(0);
    this.seats = [];
    this.turn = 0;
    this.starter = 0;
    this.winner = -1;
    this.winLine = [];
    this.scores = [0, 0];
    this.moves = 0;
    this.lastDrop = -1;
    this.round = 1;
  }

  start(players: Player[]) {
    this.reset();
    this.seats = players.slice(0, 2);
  }

  seatOf(slot: number): number {
    return this.seats.findIndex((p) => p.slot === slot);
  }

  dropRow(col: number): number {
    for (let r = 0; r < ROWS; r++) if (!this.board[r * COLS + col]) return r;
    return -1;
  }

  validate(slot: number, data: Uint8Array): number {
    if (data.length !== 1) return REJECT.BAD_EVENT;
    const op = data[0] >> 4;
    const arg = data[0] & 15;
    const seat = this.seatOf(slot);
    if (seat < 0) return REJECT.NOT_A_PLAYER;
    if (op === OP_DROP) {
      if (this.winner !== -1) return REJECT.GAME_OVER;
      if (seat !== this.turn) return REJECT.NOT_YOUR_TURN;
      if (arg >= COLS || this.dropRow(arg) < 0) return REJECT.BAD_COLUMN;
      return 0;
    }
    if (op === OP_REMATCH) return this.winner === -1 ? REJECT.NOT_OVER : 0;
    return REJECT.BAD_EVENT;
  }

  apply(_slot: number, data: Uint8Array) {
    const op = data[0] >> 4;
    const arg = data[0] & 15;
    if (op === OP_DROP) {
      const r = this.dropRow(arg);
      const i = r * COLS + arg;
      this.board[i] = this.turn + 1;
      this.lastDrop = i;
      this.moves++;
      const line = this.findWin(i);
      if (line) {
        this.winner = this.turn;
        this.winLine = line;
        this.scores[this.turn]++;
      } else if (this.moves === COLS * ROWS) {
        this.winner = 2;
      } else {
        this.turn = 1 - this.turn;
      }
    } else if (op === OP_REMATCH) {
      this.board.fill(0);
      this.starter = 1 - this.starter;
      this.turn = this.starter;
      this.winner = -1;
      this.winLine = [];
      this.moves = 0;
      this.lastDrop = -1;
      this.round++;
    }
  }

  private findWin(i: number): number[] | null {
    const c0 = i % COLS;
    const r0 = Math.floor(i / COLS);
    const v = this.board[i];
    for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const line = [i];
      for (const s of [1, -1]) {
        let c = c0 + dc * s;
        let r = r0 + dr * s;
        while (c >= 0 && c < COLS && r >= 0 && r < ROWS && this.board[r * COLS + c] === v) {
          line.push(r * COLS + c);
          c += dc * s;
          r += dr * s;
        }
      }
      if (line.length >= 4) return line;
    }
    return null;
  }

  hash(): number {
    return fnv1a([...this.board, this.turn, this.winner + 1, this.scores[0], this.scores[1], this.round & 255]);
  }
}
